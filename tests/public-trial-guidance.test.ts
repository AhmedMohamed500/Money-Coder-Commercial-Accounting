import { describe, expect, it } from "vitest";
import { projection, roleOf } from "@/application/public-trial/guidance";
import { closePeriod, emptyTrial, saveAccount, saveDraft, transition } from "@/application/public-trial/ledger";
import { createGuidedCompany, eligibleFor, mappedLines, operations } from "@/application/public-trial/operations";
import { sandboxReports } from "@/application/public-trial/reports";

const M=1234;
// Expected changes for assets, liabilities, equity, sales, expenses and profit, in minor units.
const outcomes: Record<string, number[]> = {
  "cash-sale":[M,0,M,M,0,M], "bank-sale":[M,0,M,M,0,M], "credit-sale":[M,0,M,M,0,M], receipt:[0,0,0,0,0,0],
  "cash-purchase":[-M,0,-M,0,M,-M], "credit-purchase":[0,M,-M,0,M,-M], expense:[-M,0,-M,0,M,-M],
  rent:[-M,0,-M,0,M,-M], salaries:[-M,0,-M,0,M,-M], utilities:[-M,0,-M,0,M,-M], supplier:[-M,-M,0,0,0,0],
  deposit:[0,0,0,0,0,0], withdraw:[0,0,0,0,0,0], transfer:[0,0,0,0,0,0], cash:[-M,0,-M,0,M,-M], bank:[-M,0,-M,0,M,-M],
  capital:[M,0,M,0,0,0], fixed:[0,0,0,0,0,0], loan:[M,M,0,0,0,0], principal:[-M,-M,0,0,0,0],
  accrual:[0,M,-M,0,M,-M], prepaid:[-M,0,-M,0,M,-M], depreciation:[-M,0,-M,0,M,-M],
};
function company(){
  const state=emptyTrial();
  createGuidedCompany(state,{name:"Example",activity:"Fictional services",year:2026,openingDate:"2026-01-01",preset:true},"services");
  return state;
}
function balances(state:ReturnType<typeof company>){
  const data=sandboxReports(state,"","","position",true);
  const amounts=Object.fromEntries(data.metrics);
  return { values:[amounts.Assets,amounts.Liabilities,amounts.Equity,amounts.Revenue,amounts.Expenses,amounts["Net profit"]],checks:data.checks };
}
describe("guided financial operations",()=>{
  it("keeps the expected outcome inventory in agreement with every offered template",()=>{
    expect(Object.keys(outcomes).sort()).toEqual(operations.map(operation=>operation.id).sort());
  });
  it.each(operations)("reconciles $id from suggested draft to posted journal",operation=>{
    const state=company();
    const debit=eligibleFor(state.accounts,operation.debit)[0];
    const credit=eligibleFor(state.accounts,operation.credit).find(item=>item.id!==debit.id)!;
    expect(operation.debit).toContain(roleOf(debit));
    expect(operation.credit).toContain(roleOf(credit));
    const lines=mappedLines(operation,state.accounts,debit.id,credit.id,"١٢٫٣٤");
    const preview=projection(state.accounts,lines);
    const {ASSET,LIABILITY,EQUITY,REVENUE,EXPENSE}=preview.totals;
    expect(preview.valid).toBe(true);
    expect([ASSET,LIABILITY,EQUITY,REVENUE,EXPENSE,preview.profit]).toEqual(outcomes[operation.id]);
    const entry=saveDraft(state,{source:"MANUAL",date:"2026-01-01",reference:operation.id,memo:"Synthetic template",lines});
    expect(balances(state).values).toEqual([0,0,0,0,0,0]);
    for(const action of ["submit","approve","post"] as const) transition(state,entry.id,action);
    const after=balances(state);
    expect(after.values).toEqual(outcomes[operation.id]);
    expect(after.checks).toEqual({trial:true,position:true,debit:M,credit:M});
    const ledger=sandboxReports(state,"",debit.id,"ledger",true).report;
    expect(ledger.rows.at(-1)?.cells.at(-1)).toBe(M);
    expect(()=>transition(state,entry.id,"post")).toThrow("STATUS");
  });
  it("rejects an inactive account, invalid amount, misleading role, closed period and same-bank transfer",()=>{
    const state=company();
    const transfer=operations.find(item=>item.id==="transfer")!;
    const [a,b]=eligibleFor(state.accounts,["bank"]);
    expect(()=>mappedLines(transfer,state.accounts,a.id,a.id,"10")).toThrow("ACCOUNT");
    expect(()=>mappedLines(transfer,state.accounts,a.id,b.id,"1.999")).toThrow("AMOUNT");
    const wrong=saveAccount(state,{code:"299",name:"Example mismatch",type:"LIABILITY",normalBalance:"CREDIT",active:true,postable:true,trialRole:"bank"});
    expect(eligibleFor(state.accounts,["bank"])).not.toContainEqual(wrong);
    const lines=mappedLines(transfer,state.accounts,a.id,b.id,"10");
    const period=state.financialPeriods[0];
    closePeriod(state,period.id);
    expect(()=>saveDraft(state,{source:"MANUAL",date:period.startsAt,reference:"closed",memo:"Closed",lines})).toThrow("CLOSED");
    b.active=false;
    expect(()=>mappedLines(transfer,state.accounts,a.id,b.id,"10")).toThrow("ACCOUNT");
  });
});
