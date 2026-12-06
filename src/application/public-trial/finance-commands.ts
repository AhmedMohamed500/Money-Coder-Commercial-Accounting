import { addAsset, changeAssetEstimate, draftAssetDisposal, draftAssetValueChange, draftDepreciation, transferAsset } from "./fixed-assets";
import { addAllocationTemplate, createBranch, createCostCenter, draftBranchTransfer, setDimensionActive, setLineAnalysis } from "./finance-dimensions";
import { confirmBankSettlement, createBankAccount, draftBankAdjustment, finalizeBank, saveBankStatement } from "./bank-reconciliation";
import { recordFinanceReview } from "./finance-controls";
import { saveAccount, type Trial } from "./ledger";
import { assertFinance } from "./v6-math";

type Input<F> = F extends (state:Trial,input:infer I)=>unknown ? I : never;
export type FinanceCommand =
  | {type:"asset-accounts"}
  | {type:"asset-add";input:Input<typeof addAsset>}
  | {type:"asset-estimate";assetId:string;effective:string;residual:number;months:number}
  | {type:"asset-transfer";assetId:string;date:string;branchId:string;centerId:string;location:string}
  | {type:"asset-dispose";assetId:string;date:string;proceeds:number;receiptId:string;gainId:string;lossId:string}
  | {type:"asset-depreciation";month:string;cutoff?:string;assetId?:string}
  | {type:"asset-value";input:Input<typeof draftAssetValueChange>}
  | {type:"branch-add";input:Input<typeof createBranch>}
  | {type:"center-add";input:Input<typeof createCostCenter>}
  | {type:"dimension-status";kind:"branch"|"center";id:string;active:boolean}
  | {type:"line-analysis";input:Input<typeof setLineAnalysis>}
  | {type:"allocation-template";input:Input<typeof addAllocationTemplate>}
  | {type:"branch-transfer";input:Input<typeof draftBranchTransfer>}
  | {type:"bank-add";input:Input<typeof createBankAccount>}
  | {type:"statement-add";input:Input<typeof saveBankStatement>}
  | {type:"bank-match";statementId:string;selection:Parameters<typeof confirmBankSettlement>[2]}
  | {type:"bank-adjustment";statementId:string;rowId:string;kind:Parameters<typeof draftBankAdjustment>[3];accountId:string;counterparty:string}
  | {type:"bank-finalize";statementId:string;timing:string[]}
  | {type:"finding-review";from:string;through:string;id:string;reviewer:string;action:Parameters<typeof recordFinanceReview>[5];evidence:string};
export type FinanceAction = (command:FinanceCommand, done?:(id:string)=>void)=>void;
export function runFinanceCommand(state:Trial,command:FinanceCommand):string {
  switch(command.type) {
    case "asset-accounts": {
      for(const [code,name,role] of [
        ["150","الأصول الثابتة / Fixed assets","fixed"],["155","مجمع الإهلاك / Accumulated depreciation","accumulated"],
        ["540","مصروف الإهلاك / Depreciation expense","depreciation"],
      ] as const) {
        const accounts=state.accounts.filter(row=>row.organizationId===state.companyId);
        if(accounts.some(row=>row.trialRole===role&&row.active&&row.postingAllowed))continue;
        const selected=accounts.some(row=>row.code===code)?"V6-"+code:code;
        assertFinance(!accounts.some(row=>row.code===selected),"ACCOUNT");
        saveAccount(state,{code:selected,name,type:role==="depreciation"?"EXPENSE":"ASSET",
          normalBalance:role==="accumulated"?"CREDIT":"DEBIT",postable:true,active:true,trialRole:role});
      }
      return "";
    }
    case "asset-add": return addAsset(state,command.input).asset.id;
    case "asset-estimate": changeAssetEstimate(state,command.assetId,command.effective,command.residual,command.months);return "";
    case "asset-transfer": transferAsset(state,command.assetId,command.date,command.branchId,command.centerId,command.location);return "";
    case "asset-dispose": return draftAssetDisposal(state,command.assetId,command.date,command.proceeds,command.receiptId,command.gainId,command.lossId).entry.id;
    case "asset-depreciation": return draftDepreciation(state,command.month,command.cutoff,command.assetId).id;
    case "asset-value": return draftAssetValueChange(state,command.input).id;
    case "branch-add": return createBranch(state,command.input).id;
    case "center-add": return createCostCenter(state,command.input).id;
    case "dimension-status": setDimensionActive(state,command.kind,command.id,command.active);return "";
    case "line-analysis": setLineAnalysis(state,command.input);return "";
    case "allocation-template": return addAllocationTemplate(state,command.input).id;
    case "branch-transfer": return draftBranchTransfer(state,command.input).id;
    case "bank-add": return createBankAccount(state,command.input).id;
    case "statement-add": return saveBankStatement(state,command.input).id;
    case "bank-match": return confirmBankSettlement(state,command.statementId,command.selection).id;
    case "bank-adjustment": return draftBankAdjustment(state,command.statementId,command.rowId,command.kind,command.accountId,command.counterparty).id;
    case "bank-finalize": finalizeBank(state,command.statementId,command.timing);return "";
    case "finding-review": recordFinanceReview(state,command.from,command.through,command.id,command.reviewer,command.action,command.evidence);return "";
  }
}
