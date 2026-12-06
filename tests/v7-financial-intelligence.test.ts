import { describe, expect, it } from "vitest";
import { financeJournal } from "@/application/public-trial/finance-book";
import { createCompany, decimal, draftReversal, emptyTrial, saveAccount, saveDraft, selectCompany, transition } from "@/application/public-trial/ledger";
import { sandboxReports } from "@/application/public-trial/reports";
import { intelligence } from "@/application/public-trial/v7-book";
import { approveClose, closeReadiness, manualCloseItems, reopenClose } from "@/application/public-trial/v7-close";
import { loadIntelligenceExample } from "@/application/public-trial/v7-example";
import { applyPlanningImport, reviewPlanningImport } from "@/application/public-trial/v7-import";
import { addAdjustment, adjustmentRows, approveBudget, budgetActuals, cancelAdjustment, createBudget, draftAdjustment, setBudgetLine } from "@/application/public-trial/v7-planning";
import { cashFlowStatement, equityStatement, financialIndicators, setCashAccounts, setFlowClassification } from "@/application/public-trial/v7-reporting";
import type { JournalEntry } from "@/domain/demo/types";

const jan = { from: "2026-01-01", through: "2026-01-31" };
const year = { from: jan.from, through: "2026-12-31" };
const approval = { preparer: "Example preparer", reviewer: "Example reviewer", evidence: "Synthetic trial and control evidence", checklist: [...manualCloseItems] };
function fixture() {
  const state = emptyTrial();
  createCompany(state, { name: "Fictional client", activity: "Synthetic test", year: 2026, openingDate: jan.from, preset: true });
  const acct = (code: string) => state.accounts.find(row => row.organizationId === state.companyId && row.code === code)!.id;
  const post = (entry: JournalEntry) => { for (const action of ["submit", "approve", "post"] as const) transition(state, entry.id, action); return entry; };
  const journal = (date: string, debitId: string, creditId: string, minor: number) => financeJournal(state, date, "V7", "Fictional transaction",
    [{ accountId: debitId, signed: minor }, { accountId: creditId, signed: -minor }]);
  return { state, acct, post, journal };
}

describe("Financial Intelligence V7", () => {
  it("reconciles direct and indirect cash flow to GL and excludes noncash and internal transfers", () => {
    const { state, acct, post, journal } = fixture();
    const [cash, bank, capital, revenue, expense, payable] = ["100", "110", "300", "400", "500", "200"].map(acct);
    setCashAccounts(state, [cash, bank]);
    const asset = saveAccount(state, { code: "150", name: "Fictional equipment", type: "ASSET", trialRole: "fixed", normalBalance: "DEBIT", active: true, postable: true });
    post(saveDraft(state, { source: "OPENING", date: jan.from, reference: "OPEN", memo: "Synthetic opening cash", lines: [
      { accountId: cash, debit: decimal(5_000_000), credit: "" }, { accountId: capital, debit: "", credit: decimal(5_000_000) },
    ] }));
    setFlowClassification(state, "account", revenue, "operating");
    setFlowClassification(state, "account", asset.id, "investing");
    setFlowClassification(state, "account", capital, "financing");
    post(journal("2026-01-05", cash, revenue, 3_000_000));
    post(journal("2026-01-06", asset.id, cash, 2_000_000));
    post(journal("2026-01-07", bank, capital, 1_000_000));
    post(journal("2026-01-08", bank, cash, 2_000_000));
    post(journal("2026-01-09", asset.id, payable, 400_000));
    post(journal("2026-01-10", expense, payable, 183_000));
    const data = cashFlowStatement(state, jan);
    expect(data).toMatchObject({ opening: 5_000_000, closing: 7_000_000, net: 2_000_000, difference: 0, ready: true,
      categories: [{ minor: 3_000_000 }, { minor: -2_000_000 }, { minor: 1_000_000 }], indirect: { operating: 3_000_000, difference: 0 } });
    expect(data.entries).toHaveLength(3);
    expect(equityStatement(state, jan)).toMatchObject({ opening: 5_000_000, profit: 2_817_000, difference: 0, closing: 8_817_000 });
    expect(equityStatement(state, { from: "2026-01-09", through: jan.through }).difference).toBe(0);
    expect(sandboxReports(state, "", "", "position", true).checks).toMatchObject({ trial: true, position: true });
    const unusual = post(journal("2026-01-11", cash, payable, 100));
    expect(cashFlowStatement(state, jan)).toMatchObject({ ready: false, unclassified: [{ entry: { id: unusual.id } }], indirect: undefined });
    setFlowClassification(state, "journal", unusual.id, "financing");
    expect(cashFlowStatement(state, jan).indirect?.difference).toBe(0);
    const mixed = saveDraft(state,{ source:"MANUAL", reference:"MIXED", date:"2026-01-12", memo:"Synthetic mixed movement",lines:[
      {accountId:cash,debit:"10",credit:""},{accountId:bank,debit:"",credit:"7"},{accountId:revenue,debit:"",credit:"3"},
    ] });
    post(mixed);
    setFlowClassification(state,"journal",mixed.id,"operating");
    expect(cashFlowStatement(state,jan).unclassified.find(row=>row.entry.id===mixed.id)?.mixed).toBe(true);
  });

  it.each(["ar", "en"] as const)("preserves the integrated %s company and reconciles all three adjustment examples", locale => {
    const state = emptyTrial();
    state.locale = locale;
    loadIntelligenceExample(state);
    expect(state.companies).toHaveLength(1);
    const demoId = state.companyId;
    const receipt = state.documents.find(row => row.kind === "receipt");
    expect(receipt?.organizationId).toBe(demoId);
    expect(state.journals.find(row => row.sourceDocumentId === receipt?.id)).toMatchObject({
      status: "APPROVED", lines: [{ debitMinor: 4_000, creditMinor: 0 }, { debitMinor: 0, creditMinor: 4_000 }],
    });
    const [rent, advance, salary] = intelligence(state).adjustments;
    expect(adjustmentRows(state, rent)).toMatchObject({ realized: 1_600_000, remaining: 3_200_000 });
    expect(adjustmentRows(state, advance)).toMatchObject({ realized: 1_200_000, remaining: 1_200_000 });
    expect(adjustmentRows(state, salary)).toMatchObject({ realized: 1_800_000, remaining: 0 });
    expect(() => draftAdjustment(state, rent.id, "2026-01-31")).toThrow("V7_DUPLICATE");
    expect(() => draftReversal(state, rent.sourceJournalId, "2026-05-01", "Do not reverse a linked original")).toThrow("V7_SOURCE");
    const payment = financeJournal(state,"2026-05-01","PAY","Synthetic salary settlement",[{accountId:salary.creditId,signed:1_800_000},
      {accountId:intelligence(state).cashAccounts[0],signed:-1_800_000}]);
    for(const action of ["submit","approve","post"] as const)transition(state,payment.id,action);
    expect(payment.lines.some(row=>row.accountId===salary.debitId)).toBe(false);
    expect(sandboxReports(state,"","","position",locale==="en").checks).toMatchObject({ trial:true,position:true });
    expect(closeReadiness(state, "month", jan.through).blockers).toEqual([]);
    createCompany(state, { name: "Separate training book", activity: "Synthetic test", year: 2026, openingDate: jan.from, preset: true });
    expect(intelligence(state).adjustments).toHaveLength(0);
    selectCompany(state, demoId);
    expect(intelligence(state).adjustments).toHaveLength(3);
  });

  it("rejects overlapping prepaid schedules and preserves every cent across their recognized installments", () => {
    const { state, acct, post, journal } = fixture();
    const prepaid = saveAccount(state,{code:"179",name:"Prepaid",type:"ASSET",normalBalance:"DEBIT",postable:true,active:true});
    const paid = post(journal(jan.from,prepaid.id,acct("100"),100));
    const input = { kind: "prepaid" as const, reference: "First schedule", sourceJournalId: paid.id, debitId: acct("500"), creditId: prepaid.id,
      from: jan.from, through: "2026-03-31", total: 100, branchId: "", centerId: "" };
    const plan = addAdjustment(state, input);
    expect(adjustmentRows(state, plan).rows.map(row => row.minor)).toEqual([33,34,33]);
    expect(() => addAdjustment(state, { ...input, reference: "Overlapping schedule" })).toThrow("V7_DUPLICATE");
    cancelAdjustment(state,plan.id,"Synthetic correction");
    expect(() => draftAdjustment(state,plan.id,jan.through)).toThrow("V7_FIELDS");
    expect(addAdjustment(state,{...input,reference:"Replacement schedule"}).total).toBe(100);
  });

  it("requires evidence, separate approval and blockers resolved before close, and keeps the reopening trail", () => {
    const { state, acct, post, journal } = fixture();
    const draft = journal("2026-01-10", acct("100"), acct("400"), 100_000);
    expect(() => approveClose(state, "month", jan.through, approval)).toThrow("V7_CLOSE");
    post(draft);
    expect(() => approveClose(state, "month", jan.through, { ...approval, reviewer: approval.preparer })).toThrow("V7_REVIEWER");
    expect(() => approveClose(state, "month", jan.through, { ...approval, checklist: [] })).toThrow("V7_CLOSE");
    const janClose = approveClose(state, "month", jan.through, approval);
    expect(janClose.debit).toBe(janClose.credit);
    expect(() => journal("2026-01-11", acct("100"), acct("400"), 100)).toThrow("CLOSED");
    const q1 = approveClose(state,"quarter","2026-03-31",approval);
    expect(q1.lockedIds).toHaveLength(2);
    expect(() => reopenClose(state,janClose.id,approval.reviewer,"Local approved correction")).toThrow("V7_CLOSE");
    reopenClose(state,q1.id,approval.reviewer,"Local approved correction");
    expect(state.financialPeriods[0].status).toBe("CLOSED");
    reopenClose(state,janClose.id,approval.reviewer,"Local approved correction");
    expect(intelligence(state).closes.every(row => row.reopened)).toBe(true);
    const annual = approveClose(state,"year",year.through,approval);
    expect(annual.periodIds).toHaveLength(12);
    expect(state.journals.map(row=>row.id)).toEqual([draft.id]);
  });

  it("keeps approved budgets immutable, calculates directions and handles missing ratio inputs", () => {
    const { state, acct, post, journal } = fixture();
    const budget = createBudget(state,"Fictional budget");
    const input={month:"2026-01", accountId:acct("400"), minor:75_000, centerId:"",branchId:""};
    setBudgetLine(state,budget.id,input);
    setBudgetLine(state,budget.id,{...input,accountId:acct("500"),minor:15_000});
    post(journal("2026-01-10",acct("100"),acct("400"),90_000));
    post(journal("2026-01-11",acct("500"),acct("100"),10_000));
    approveBudget(state,budget.id,approval.reviewer);
    expect(budgetActuals(state,budget.id,jan)).toMatchObject([{actual:90_000,variance:15_000,favorable:true},{actual:10_000,variance:-5_000,favorable:true}]);
    expect(() => setBudgetLine(state,budget.id,{...input,minor:1})).toThrow("V7_FIELDS");
    const revised=createBudget(state,"Fictional budget revised",budget.id);
    setBudgetLine(state,revised.id,{...input,minor:100_000});
    expect(intelligence(state).budgets[0].lines[0].minor).toBe(75_000);
    expect(budgetActuals(state,revised.id,jan)[0]).toMatchObject({actual:90_000,favorable:false});
    expect(financialIndicators(state,jan)).toMatchObject({current:null,quick:null,roa:null,roe:null,gross:null,net:80_000/90_000});
  });

  it("previews mapped Excel records without changes and commits all or none including duplicate fingerprints", () => {
    const { state } = fixture();
    const records = [{ Version:"موازنة افتراضية", Month:"2026-01", Account:"400", Amount:"١٢٣٤٫٥٦", Branch:"", CostCenter:"" }];
    const batch = { template:"v7-budget" as const, fingerprint:"a".repeat(64), records };
    const invalid = { ...batch, records:[...records, {...records[0],Account:"NONEXISTENT"}] };
    expect(reviewPlanningImport(state, invalid).errors[0].row).toBe(3);
    expect(() => applyPlanningImport(state, invalid)).toThrow("V7_FIELDS");
    expect(intelligence(state).budgets).toHaveLength(0);
    expect(reviewPlanningImport(state, batch).errors).toEqual([]);
    applyPlanningImport(state,batch);
    expect(intelligence(state).budgets[0].lines[0].minor).toBe(123456);
    expect(intelligence(state).imports).toHaveLength(1);
    expect(() => applyPlanningImport(state,batch)).toThrow("V7_DUPLICATE");
    expect(state.journals).toHaveLength(0);
  });
});
