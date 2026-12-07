import { describe, expect, it } from "vitest";
import { buildReportCenter } from "@/application/demo/report-center";
import { isLedgerEntry } from "@/application/accounting/rules";
import { advanceAnnual, annualCycles, annualControls, annualSpan, cancelAnnualDraft, prepareAnnualClose, prepareAnnualCorrection, prepareAnnualOpening } from "@/application/public-trial/annual-close";
import { changeProvision, draftScheduledReversal, provisionBalance, provisionControls, provisions, recognizeProvision, reversalSchedule, scheduleReversal } from "@/application/public-trial/annual-adjustments";
import { loadAnnualExample } from "@/application/public-trial/annual-example";
import { commercialReport } from "@/application/public-trial/commercial";
import { assetPosition, reconcileAssets } from "@/application/public-trial/fixed-assets";
import { financeBook } from "@/application/public-trial/finance-book";
import { inventoryReport } from "@/application/public-trial/inventory-reports";
import { activeCompany, createCompany, emptyTrial, journal, saveAccount, saveDraft, transition, type Trial } from "@/application/public-trial/ledger";
import { reportPeriod } from "@/application/public-trial/v7-book";
import { approveClose, closeReadiness, manualCloseItems, reopenClose } from "@/application/public-trial/v7-close";
import { applyPlanningImport, reviewPlanningImport, type PlanningBatch } from "@/application/public-trial/v7-import";
import { addAdjustment, draftAdjustment } from "@/application/public-trial/v7-planning";
import { cashFlowStatement, compareFinancialYears, equityStatement, setCashAccounts, setFlowClassification } from "@/application/public-trial/v7-reporting";

const audit = { preparer: "Sample preparer", evidence: "Synthetic review completed", checklist: [...manualCloseItems] };
const reviewer = "Independent reviewer";
function fixture() {
  const state = emptyTrial();
  createCompany(state, { name: "Annual fixture", activity: "Synthetic", year: 2024, openingDate: "2024-01-01", preset: true });
  const account = (code: string) => state.accounts.find(row => row.organizationId === state.companyId && row.code === code)!.id;
  const retained = saveAccount(state, { code: "310", name: "Retained earnings", postable: true, active: true, type: "EQUITY", normalBalance: "CREDIT" }).id;
  setCashAccounts(state, [account("100")]);
  for (const id of [account("400"), account("500"), account("200")]) setFlowClassification(state, "account", id, "operating");
  setFlowClassification(state, "account", account("300"), "financing");
  return { state, account, retained };
}
function post(state: Trial, id: string) { for (const action of ["submit", "approve", "post"] as const) transition(state, id, action); }
function entry(state: Trial, date: string, debit: string, credit: string, amount: string, reference: string) {
  return saveDraft(state, { date, source: "MANUAL", reference, memo: "Synthetic journal", lines: [{ accountId: debit, debit: amount, credit: "" }, { accountId: credit, debit: "", credit: amount }] });
}
function process(state: Trial, id: string, phase: "closing" | "opening" | "correction") {
  for (const action of ["submit", "approve", "post"] as const) advanceAnnual(state, id, phase, action, reviewer);
}
function statements(state: Trial, year: number) {
  const span = annualSpan(state, year);
  return buildReportCenter(state, state.companyId, reportPeriod(state, span));
}

describe("V7.1 annual accounting lifecycle", () => {
  it.each([["500", 70_000], ["1400", -20_000]])("closes nominal accounts with expense %s and preserves statements", (cost, result) => {
    const { state, account, retained } = fixture();
    post(state, entry(state, "2024-01-01", account("100"), account("300"), "3000", "CAP").id);
    post(state, entry(state, "2024-12-01", account("100"), account("400"), "1200", "SALE").id);
    post(state, entry(state, "2024-12-02", account("500"), account("100"), cost, "EXP").id);
    const original = statements(state, 2024).statements;
    const cash = cashFlowStatement(state, annualSpan(state, 2024));
    const cycle = prepareAnnualClose(state, { ...audit, year: 2024, retainedId: retained });
    expect(cycle.result).toBe(result);
    expect(() => prepareAnnualClose(state, { ...audit, year: 2024, retainedId: retained })).toThrow("V7_DUPLICATE");
    expect(() => transition(state, cycle.closing.journalId!, "submit")).toThrow("V71_LINK");
    expect(() => advanceAnnual(state, cycle.id, "closing", "post")).toThrow("STATUS");
    advanceAnnual(state, cycle.id, "closing", "submit");
    expect(() => advanceAnnual(state, cycle.id, "closing", "approve", audit.preparer)).toThrow("V7_REVIEWER");
    advanceAnnual(state, cycle.id, "closing", "approve", reviewer);
    advanceAnnual(state, cycle.id, "closing", "post");
    expect(() => advanceAnnual(state, cycle.id, "closing", "post")).toThrow("V71_LOCKED");
    expect(() => entry(state, "2024-12-31", account("100"), account("400"), "1", "LOCKED")).toThrow("CLOSED");
    expect(() => entry(state, "2025-01-02", account("100"), account("400"), "1", "WAIT")).toThrow("V71_OPENING_REQUIRED");
    expect(statements(state, 2024).position.find(row => row.account.id === retained)?.rawBalanceMinor).toBe(-result);
    expect(statements(state, 2024).position.filter(row => ["REVENUE", "EXPENSE"].includes(row.account.type)).every(row => !row.rawBalanceMinor)).toBe(true);
    const after = statements(state, 2024).statements;
    expect([after.revenueMinor, after.expenseMinor, after.profitMinor, after.equityMinor]).toEqual([original.revenueMinor, original.expenseMinor, original.profitMinor, original.equityMinor]);
    expect(cashFlowStatement(state, annualSpan(state, 2024))).toEqual(cash);
    setFlowClassification(state, "account", account("400"), "financing");
    expect(cashFlowStatement(state, annualSpan(state, 2024))).toEqual(cash);
    expect(equityStatement(state, annualSpan(state, 2024)).difference).toBe(0);
    prepareAnnualOpening(state, cycle.id, audit.preparer, audit.evidence);
    expect(() => prepareAnnualOpening(state, cycle.id, audit.preparer, audit.evidence)).toThrow("V7_DUPLICATE");
    process(state, cycle.id, "opening");
    const carry = journal(state, cycle.opening!.journalId!);
    expect(carry.status).toBe("POSTED");
    expect(isLedgerEntry(carry)).toBe(false);
    expect(annualControls(state)[0]).toMatchObject({ matched: true, accountsClosed: true, allLocked: true, openingMatched: true });
    expect(statements(state, 2025).statements).toMatchObject({ assetsMinor: original.assetsMinor, profitMinor: 0, equityMinor: original.equityMinor });
    const yearTrial = statements(state, 2025).trialTotals;
    expect(yearTrial[0]).toBe(yearTrial[1]);
    expect(yearTrial[2]).toBe(0);
    expect(yearTrial[3]).toBe(0);
  });

  it("blocks stale approved data and recreates a canceled draft", () => {
    const { state, account, retained } = fixture();
    post(state, entry(state, "2024-12-02", account("100"), account("400"), "100", "FIRST").id);
    const cycle = prepareAnnualClose(state, { ...audit, year: 2024, retainedId: retained });
    advanceAnnual(state, cycle.id, "closing", "submit");
    advanceAnnual(state, cycle.id, "closing", "approve", reviewer);
    post(state, entry(state, "2024-12-03", account("100"), account("400"), "10", "LATE").id);
    expect(() => advanceAnnual(state, cycle.id, "closing", "post")).toThrow("V71_RECONCILE");
    expect(state.financialPeriods.every(period => period.status === "OPEN")).toBe(true);
    cancelAnnualDraft(state, cycle.id, "Close evidence must be regenerated");
    expect(prepareAnnualClose(state, { ...audit, year: 2024, retainedId: retained }).result).toBe(11_000);
  });

  it("requires documented and approved reopening, retains the old audit record and respects earlier locks", () => {
    const { state, account, retained } = fixture();
    post(state, entry(state, "2024-12-02", account("100"), account("400"), "100", "SALE").id);
    const monthly = approveClose(state, "month", "2024-12-31", { ...audit, reviewer });
    const cycle = prepareAnnualClose(state, { ...audit, year: 2024, retainedId: retained });
    process(state, cycle.id, "closing");
    expect(() => reopenClose(state, monthly.id, reviewer, "Correction evidence")).toThrow("V71_LOCKED");
    prepareAnnualOpening(state, cycle.id, audit.preparer, audit.evidence);
    process(state, cycle.id, "opening");
    prepareAnnualCorrection(state, cycle.id, audit.preparer, "Correct a synthetic closing mistake");
    process(state, cycle.id, "correction");
    expect(journal(state, cycle.opening!.journalId!).status).toBe("REVERSED");
    expect(journal(state, cycle.closing.journalId!).status).toBe("POSTED");
    expect(statements(state, 2024).statements.profitMinor).toBe(10_000);
    expect(annualControls(state)).toHaveLength(0);
    expect(() => entry(state, "2024-12-31", account("100"), account("400"), "1", "STILL-LOCKED")).toThrow("CLOSED");
    reopenClose(state, monthly.id, reviewer, "Authorized historical adjustment");
    post(state, entry(state, "2024-12-31", account("500"), account("100"), "20", "CORRECTED").id);
    const rerun = prepareAnnualClose(state, { ...audit, year: 2024, retainedId: retained });
    expect(rerun.result).toBe(8000);
    process(state, rerun.id, "closing");
    prepareAnnualOpening(state, rerun.id, audit.preparer, audit.evidence);
    process(state, rerun.id, "opening");
    post(state, entry(state, "2025-01-02", account("100"), account("400"), "1", "NEW-YEAR").id);
    expect(() => prepareAnnualCorrection(state, rerun.id, audit.preparer, "Cannot change this closed year")).toThrow("V71_DEPENDENCY");
  });

  it("keeps a zero-activity close and carry auditable without fabricating a zero-value journal", () => {
    const { state, retained } = fixture();
    const cycle = prepareAnnualClose(state, { ...audit, year: 2024, retainedId: retained });
    process(state, cycle.id, "closing");
    prepareAnnualOpening(state, cycle.id, audit.preparer, audit.evidence);
    process(state, cycle.id, "opening");
    expect(state.journals).toHaveLength(0);
    expect(annualControls(state)[0].openingMatched).toBe(true);
  });

  it("requires evidence for recognition, then remeasures, uses and releases within the posted liability", () => {
    const { state, account } = fixture();
    const input = { reference: "Warranty matter", date: "2024-01-12", liabilityId: account("200"), expenseId: account("500"),
      obligation: "legal" as const, pastEvent: true, probable: false, estimable: true, minor: 12_000, evidence: "Documented legal warranty obligation" };
    expect(() => recognizeProvision(state, input)).toThrow("V71_RECOGNITION");
    const draft = recognizeProvision(state, { ...input, probable: true });
    const record = provisions(state)[0];
    expect(provisionBalance(state, record)).toBe(0);
    expect(() => changeProvision(state, record.id, { kind: "release", date: "2024-01-20", minor: 100, evidence: audit.evidence })).toThrow("V71_PROVISION");
    post(state, draft.id);
    post(state, changeProvision(state, record.id, { kind: "estimate", date: "2024-02-01", minor: 15_000, evidence: audit.evidence, retainRecognition: true }).id);
    post(state, changeProvision(state, record.id, { kind: "release", date: "2024-02-02", minor: 5000, evidence: audit.evidence }).id);
    expect(provisionControls(state, "2024-12-31")[0]).toMatchObject({ expected: 10_000, actual: 10_000, difference: 0 });
    expect(() => changeProvision(state, record.id, { kind: "release", date: "2024-02-02", minor: 10_001, evidence: audit.evidence })).toThrow("V71_PROVISION");
  });

  it("generates a due accrual reversal as a draft, enforces the opening and requires normal approval", () => {
    const { state, account, retained } = fixture();
    const accrual = addAdjustment(state, { kind: "accrued-expense", from: "2024-12-01", through: "2024-12-31", sourceJournalId: "", reference: "Expense cutoff",
      debitId: account("500"), creditId: account("200"), total: 7200, branchId: "", centerId: "" });
    const source = draftAdjustment(state, accrual.id, "2024-12-31");
    expect(() => scheduleReversal(state, source.id, "2025-01-01", audit.evidence)).toThrow("V71_REVERSAL");
    post(state, source.id);
    scheduleReversal(state, source.id, "2025-01-01", audit.evidence);
    expect(() => scheduleReversal(state, source.id, "2025-01-02", audit.evidence)).toThrow("V7_DUPLICATE");
    const cycle = prepareAnnualClose(state, { ...audit, year: 2024, retainedId: retained });
    process(state, cycle.id, "closing");
    expect(() => draftScheduledReversal(state, source.id, "2025-01-01")).toThrow("V71_OPENING_REQUIRED");
    prepareAnnualOpening(state, cycle.id, audit.preparer, audit.evidence);
    process(state, cycle.id, "opening");
    const reversal = draftScheduledReversal(state, source.id, "2025-01-01");
    expect(reversal.status).toBe("DRAFT");
    expect(statements(state, 2025).statements.profitMinor).toBe(0);
    expect(closeReadiness(state, "month", "2025-01-31").blockers.some(row => row.code === "scheduled-reversal")).toBe(true);
    post(state, reversal.id);
    expect(statements(state, 2024).statements.profitMinor).toBe(-7200);
    expect(statements(state, 2025).statements.profitMinor).toBe(7200);
    expect(closeReadiness(state, "month", "2025-01-31").blockers).toHaveLength(0);
  });

  it("stages Excel provision drafts atomically and rejects invalid or repeated batches", () => {
    const { state } = fixture();
    const row = { Reference: "Legal warranty", Date: "2024-12-02", Liability: "200", Expense: "500", Amount: "45.24", Obligation: "legal",
      PastEvent: "YES", Probable: "YES", Reliable: "YES", Evidence: "Fictional recognition evidence" };
    const batch: PlanningBatch = { template: "v71-provisions", fingerprint: "f".repeat(64), records: [row] };
    const invalid = { ...batch, records: [row, { ...row, Reference: "Other warranty", Probable: "NO" }] };
    expect(() => applyPlanningImport(state, invalid)).toThrow();
    expect(state.journals).toHaveLength(0);
    expect(reviewPlanningImport(state, batch)).toMatchObject({ count: 1, drafts: 1, debit: 4524, credit: 4524, errors: [] });
    applyPlanningImport(state, batch);
    expect(state.journals[0].status).toBe("DRAFT");
    expect(() => applyPlanningImport(state, batch)).toThrow("V7_DUPLICATE");
  });

  it("carries an unfinished prepaid adjustment without copying its source or recognized installments", () => {
    const { state, account, retained } = fixture();
    const prepaid = saveAccount(state, { code: "151", name: "Prepaid service", type: "ASSET", normalBalance: "DEBIT", postable: true, active: true }).id;
    const source = entry(state, "2024-12-01", prepaid, account("100"), "200", "PREPAID");
    post(state, source.id);
    const plan = addAdjustment(state, { kind: "prepaid", from: "2024-12-01", through: "2025-01-31", sourceJournalId: source.id,
      reference: "Prepaid December and January", debitId: account("500"), creditId: prepaid, total: 20_000, branchId: "", centerId: "" });
    post(state, draftAdjustment(state, plan.id, "2024-12-31").id);
    const cycle = prepareAnnualClose(state, { ...audit, year: 2024, retainedId: retained });
    process(state, cycle.id, "closing");
    expect(cycle.balances.find(row => row.accountId === prepaid)?.signed).toBe(10_000);
    prepareAnnualOpening(state, cycle.id, audit.preparer, audit.evidence);
    process(state, cycle.id, "opening");
    post(state, draftAdjustment(state, plan.id, "2025-01-31").id);
    expect(plan.journals).toHaveLength(2);
    expect(statements(state, 2025).position.find(row => row.account.id === prepaid)?.rawBalanceMinor).toBe(0);
    expect(statements(state, 2024).statements.expenseMinor).toBe(10_000);
    expect(statements(state, 2025).statements.expenseMinor).toBe(10_000);
  });

  it("reconciles the complete three-year example and preserves detailed ledgers in the same company", () => {
    const state = emptyTrial();
    loadAnnualExample(state);
    const years = compareFinancialYears(state, [2024, 2025, 2026]);
    expect(years.map(row => row.profitMinor)).toEqual([150_000, -340_000, 480_000]);
    expect(years.map(row => row.assetsMinor)).toEqual([5_640_000, 4_970_000, 5_450_000]);
    expect(years.every(row => row.assetsMinor === row.liabilitiesMinor + row.equityMinor)).toBe(true);
    expect(annualControls(state).map(row => row.openingMatched)).toEqual([true, true]);
    expect(years[0].customer).toBe(2);
    expect(years[1].supplier).toBeCloseTo(0.037383);
    expect(commercialReport(state, "2026-01-01").invoices.length).toBeGreaterThan(2);
    expect(inventoryReport(state, { warehouse: "", item: "", from: "", through: "2026-01-01" })?.value).toBe(480_000);
    expect(reconcileAssets(state, "2026-01-01").every(row => row.difference === 0)).toBe(true);
    expect(assetPosition(state, financeBook(state).assets[0], "2026-01-01").net).toBe(720_000);
    expect(reversalSchedule(state)[0].journalId).toBeTruthy();
    const serialized = JSON.stringify(state);
    loadAnnualExample(state);
    expect(JSON.stringify(state)).toBe(serialized);
    expect(annualCycles(JSON.parse(serialized) as Trial)).toHaveLength(2);
    expect(activeCompany(state)?.year).toBe(2024);
  });
});
