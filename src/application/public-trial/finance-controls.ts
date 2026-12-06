import { isLedgerEntry } from "@/application/accounting/rules";
import { financeBook, financeText, writeFinance } from "./finance-book";
import { assetPosition, depreciationPreview, reconcileAssets } from "./fixed-assets";
import { dimensionalReport } from "./finance-dimensions";
import { unmatchedRows } from "./bank-reconciliation";
import { journal, type Trial } from "./ledger";
import { assertFinance, dayOffset, validFinanceDate } from "./v6-math";

export type FinanceFinding = {
  id:string; companyId:string; branchId:string; subject:string; rule:string; severity:"high"|"review"|"info";
  impact?:number; evidence:string; journalId?:string;
};
export function financeFindings(state:Trial,from:string,through:string):FinanceFinding[] {
  const book=financeBook(state), findings:FinanceFinding[]=[];
  const add=(data:Omit<FinanceFinding,"companyId">)=>findings.push({...data,companyId:state.companyId});
  const month=through.slice(0,7);
  if(validFinanceDate(through)) {
    const lastComplete=dayOffset(month+"-01",-1);
    if(lastComplete>=from) {
      for(const row of depreciationPreview(state,lastComplete.slice(0,7))) {
        add({id:"dep-"+row.asset.id+"-"+lastComplete,branchId:row.branchId,subject:row.asset.code,rule:"missing-depreciation",
          severity:"review",impact:row.priorPosted?row.amount:undefined,evidence:lastComplete});
      }
    }
    for(const row of reconcileAssets(state,through).filter(row=>row.difference)) {
      add({id:"asset-gl-"+row.accountId,branchId:"",subject:row.accountId,rule:"asset-ledger-difference",severity:"high",
        impact:Math.abs(row.difference),evidence:"GL "+row.actual+" / register "+row.expected});
    }
    for(const asset of book.assets) {
      const row=assetPosition(state,asset,through);
      if(row.net<0 || row.accumulated>row.cost) add({id:"asset-net-"+asset.id,branchId:row.branchId,subject:asset.code,
        rule:"invalid-asset-balance",severity:"high",evidence:"Cost "+row.cost+" / accumulated "+row.accumulated});
    }
  }
  const analysis=dimensionalReport(state,from,through);
  if(analysis.unallocated.expense!==0) add({id:"unallocated-"+from+"-"+through,branchId:"",subject:from+" / "+through,
    rule:"unallocated-expense",severity:"info",impact:Math.abs(analysis.unallocated.expense),evidence:"Posted expense lines without a complete allocation"});
  if(analysis.unattributed.revenue||analysis.unattributed.expense||analysis.unattributed.cogs) add({id:"unassigned-"+from+"-"+through,branchId:"",
    subject:from+" / "+through,rule:"unassigned-branch",severity:"info",evidence:"Branch is unassigned on posted operating lines"});
  for(const center of book.centers) {
    const row=analysis.centers.get(center.id);
    const expenses=(row?.expense??0)+(row?.cogs??0);
    if(center.budget!==undefined&&expenses>center.budget) add({id:"budget-"+center.id+"-"+from+"-"+through,branchId:center.branchId,
      subject:center.code,rule:"over-budget",severity:"review",impact:expenses-center.budget,evidence:"Actual "+expenses+" / budget "+center.budget});
  }
  for(const statement of book.statements.filter(row=>!row.finalized && row.from<=through && row.through>=from)) {
    const rows=unmatchedRows(state,statement.id);
    if(rows.bank.length) add({id:"bank-unmatched-"+statement.id,branchId:"",subject:statement.through,rule:"bank-unmatched",
      severity:"review",evidence:String(rows.bank.length)+" unmatched statement rows"});
  }
  const adjustments=new Map<string,number>();
  for(const item of book.bankAdjustments.filter(row=>row.kind==="charge")) {
    const entry=journal(state,item.journalId);
    if(!isLedgerEntry(entry)||entry.date<from||entry.date>through||entry.status==="REVERSED")continue;
    const statement=book.statements.find(row=>row.id===item.statementId);
    const row=statement?.rows.find(row=>row.id===item.rowId);
    if(!row)continue;
    const key=statement!.bankId+"/"+row.date+"/"+row.minor;
    adjustments.set(key,(adjustments.get(key)??0)+1);
    if(adjustments.get(key)===2) add({id:"bank-charge-"+key,branchId:"",subject:entry.reference,rule:"possible-duplicate-bank-charge",
      severity:"review",journalId:entry.id,evidence:"Same bank, amount and posting date"});
  }
  return findings;
}
export function recordFinanceReview(state:Trial,from:string,through:string,findingId:string,reviewer:string,
  action:"assigned"|"note"|"resolved", evidence:string) {
  const book=writeFinance(state);
  assertFinance(financeFindings(state,from,through).some(row=>row.id===findingId) &&
    financeText(reviewer) && financeText(evidence,240) && ["assigned","note","resolved"].includes(action));
  if (action==="resolved") {
    // A live finding retains its measured exposure until the underlying records change.
    assertFinance(evidence.trim().length>=8);
  }
  book.reviews.push({findingId,reviewer:financeText(reviewer),action,evidence:financeText(evidence,240),at:new Date().toISOString()});
}
