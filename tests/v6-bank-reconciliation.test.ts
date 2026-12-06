import { expect, it } from "vitest";
import { confirmBankSettlement, createBankAccount, detectBankColumns, draftBankAdjustment, finalizeBank, parseBankTable, reconcileBank, saveBankStatement, suggestBankMatches, unmatchedRows } from "@/application/public-trial/bank-reconciliation";
import { financeJournal } from "@/application/public-trial/finance-book";
import { createCompany, emptyTrial, transition, type Trial } from "@/application/public-trial/ledger";

const post=(state:Trial,id:string)=>{for(const action of ["submit","approve","post"] as const)transition(state,id,action);};
function fixture() {
  const state=emptyTrial();
  createCompany(state,{name:"Synthetic Banking",activity:"Retail",year:2024,openingDate:"2024-01-01",preset:true});
  const account=(code:string)=>state.accounts.find(row=>row.code===code)!.id;
  const bank=createBankAccount(state,{label:"Example",bankName:"Example Bank",last4:"1122",accountId:account("110"),tolerance:3});
  const add=(date:string,amount:number,counter=account("100"))=>{
    const entry=financeJournal(state,date,"TEST","Synthetic test",[ {accountId:account("110"),signed:amount},{accountId:counter,signed:-amount}]);
    post(state,entry.id);
    return entry.lines[0].id;
  };
  return {state,account,bank,add};
}
it("imports and validates bank rows, reconciles both sides to EGP 49,000, and posts only real adjustments",()=>{
  const {state,account,bank,add}=fixture();
  const openingLine=add("2024-01-01",4_900_000);
  const transit=add("2024-01-22",300_000);
  const check=add("2024-01-25",-400_000);
  const table=[["Date","Reference","Description","Withdrawals","Deposits"],["2024-01-18","F-1","Fee","500",""],["2024-01-19","D-1","Customer","","1500"]];
  const rows=parseBankTable(table,detectBankColumns(table[0])).flatMap(row=>row.date?[row]:[]);
  const source={label:"synthetic.csv",detectedBank:"Other Bank",confirmedBankMismatch:false,table};
  const input={bankId:bank.id,from:"2024-01-02",through:"2024-01-31",opening:4_900_000,closing:5_000_000,rows,source};
  expect(()=>saveBankStatement(state,input)).toThrow("V6_BANK_MISMATCH");
  const statement=saveBankStatement(state,{...input,source:{...source,confirmedBankMismatch:true}});
  expect(()=>saveBankStatement(state,input)).toThrow();
  const fee=draftBankAdjustment(state,statement.id,statement.rows[0].id,"charge",account("500"),"");
  expect(()=>draftBankAdjustment(state,statement.id,statement.rows[1].id,"deposit",account("120"),"")).toThrow("V6_BANK_COUNTERPARTY");
  const deposit=draftBankAdjustment(state,statement.id,statement.rows[1].id,"deposit",account("120"),"Synthetic customer");
  expect(reconcileBank(state,statement.id,[transit,check],[fee.id,deposit.id])).toMatchObject({
    ledger:4_800_000,adjustedLedger:4_900_000,adjustedBank:4_900_000,difference:0,
  });
  expect(state.journals).toHaveLength(5);
  expect(unmatchedRows(state,statement.id).ledger.some(row=>row.id===openingLine)).toBe(false);
  expect(()=>finalizeBank(state,statement.id,[transit,check])).toThrow("V6_BANK_BALANCE");
  post(state,fee.id);post(state,deposit.id);
  expect(reconcileBank(state,statement.id,[transit,check],[])).toMatchObject({adjustedLedger:4_900_000,unresolvedBank:0});
  finalizeBank(state,statement.id,[transit,check]);
  expect(statement.finalized).toMatchObject({adjustedBank:4_900_000,adjustedLedger:4_900_000,difference:0,timingIds:[transit,check]});
});
it("suggests matching by direction and reference and rejects repeated partial allocations",()=>{
  const {state,bank,add}=fixture();
  const ledger1=add("2024-01-09",3000), ledger2=add("2024-01-10",2000);
  add("2024-01-09",-5000);
  const statement=saveBankStatement(state,{bankId:bank.id,from:"2024-01-01",through:"2024-01-31",opening:0,closing:5000,
    rows:[{date:"2024-01-09",reference:"BANK",description:"Synthetic",minor:5000}],source:{label:"synthetic.csv",detectedBank:"",confirmedBankMismatch:false,table:[]}});
  const matching=unmatchedRows(state,statement.id);
  expect(suggestBankMatches(matching.bank[0],matching.ledger,3)[0].ids).toEqual([ledger1,ledger2]);
  const partial={bank:[{id:statement.rows[0].id,amount:3000}],ledger:[{id:ledger1,amount:3000}]};
  confirmBankSettlement(state,statement.id,partial);
  expect(()=>confirmBankSettlement(state,statement.id,partial)).toThrow("V6_BANK_MATCH");
  confirmBankSettlement(state,statement.id,{bank:[{id:statement.rows[0].id,amount:2000}],ledger:[{id:ledger2,amount:2000}]});
  expect(unmatchedRows(state,statement.id).bank).toEqual([]);
});
