import { isPostedJournal } from "@/application/accounting/rules";
import { buildAccountBalances } from "@/application/demo/reporting";
import { buildReportCenter } from "@/application/demo/report-center";
import { activeCompany, calendarPeriods, createLifecycleDraft, journal, recordTrialEvent, transition, type Trial } from "./ledger";
import { intelligence, labeled, latestFinancialYear, reportPeriod, required, sumMinor, writeIntelligence } from "./v7-book";
import { closeReadiness, manualCloseItems } from "./v7-close";
import { cashFlowStatement } from "./v7-reporting";
import type { AnnualBalance, AnnualCycle, AnnualStep } from "./annual-types";

export const annualCycles = (state: Trial) => intelligence(state).annual ?? [];
export const yearEnd = (year: number) => `${year}-12-31`;
export const yearStart = (year: number) => `${year}-01-01`;
const permanent = (type: string) => type !== "REVENUE" && type !== "EXPENSE";
const now = () => new Date().toISOString();
const normalize = (rows: AnnualBalance[]) => rows.filter(row => row.signed).sort((a, b) => a.accountId.localeCompare(b.accountId));
const same = (first: AnnualBalance[], second: AnnualBalance[]) => JSON.stringify(normalize(first)) === JSON.stringify(normalize(second));
const digest = (state: Trial, through: string) => buildAccountBalances(state, state.companyId, { to: through }).filter(row => row.account.postingAllowed);
const snapshot = (state: Trial, year: number) => normalize(digest(state, yearEnd(year)).filter(row => permanent(row.account.type))
  .map(row => ({ accountId: row.account.id, signed: row.rawBalanceMinor })));
const linesOf = (state: Trial, id?: string) => id ? journal(state, id).lines.map(line => ({ accountId: line.accountId, signed: line.debitMinor - line.creditMinor })) : [];

function closingPlan(state: Trial, year: number, retainedId: string) {
  const entries = digest(state, yearEnd(year));
  const temporary = entries.filter(row => !permanent(row.account.type) && row.rawBalanceMinor)
    .map(row => ({ accountId: row.account.id, signed: -row.rawBalanceMinor }));
  const result = sumMinor(temporary.map(row => row.signed));
  const balances = entries.filter(row => permanent(row.account.type)).map(row => ({ accountId: row.account.id,
    signed: sumMinor([row.rawBalanceMinor, row.account.id === retainedId ? -result : 0]) }));
  required(sumMinor(balances.map(row => row.signed)) === 0, "V71_RECONCILE");
  return { result, balances: normalize(balances), transfer: normalize([...temporary, { accountId: retainedId, signed: -result }]) };
}

type ClosingInput = { year: number; retainedId: string; preparer: string; evidence: string; checklist: string[] };
type Phase = "closing" | "opening" | "correction";
function newStep(state: Trial, cycle: Pick<AnnualCycle, "id" | "year">, phase: Phase, balances: AnnualBalance[], preparer: string, evidence: string): AnnualStep {
  const step = { preparer: labeled(preparer), evidence: labeled(evidence, 8, 200) };
  if (!balances.length) return step;
  const lifecycle = { closing: "annual-close", opening: "opening-carry", correction: "annual-correction" } as const;
  const title = { closing: "نقل نتيجة السنة / Annual closing transfer", opening: "أرصدة مرحلة / Balance brought forward", correction: "تصحيح الإقفال / Closing correction" };
  const entry = createLifecycleDraft(state, { lifecycle: lifecycle[phase], reference: `${phase.toUpperCase()}-${cycle.year}-${cycle.id.slice(0, 8)}`,
    date: phase === "opening" ? yearStart(cycle.year + 1) : yearEnd(cycle.year), memo: `${title[phase]} · ${cycle.year}`, balances });
  return { ...step, journalId: entry.id };
}

export function prepareAnnualClose(state: Trial, input: ClosingInput) {
  const { year, retainedId } = input;
  required(Number.isInteger(year) && year === latestFinancialYear(state) && year < 2099, "V71_YEAR");
  const retained = state.accounts.find(row => row.id === retainedId && row.organizationId === state.companyId);
  required(retained?.active && retained.postingAllowed && retained.type === "EQUITY" && retained.normalBalance === "CREDIT", "V71_EQUITY");
  const records = annualCycles(state);
  required(!records.some(row => row.year === year && !row.voidedAt && !row.canceledAt), "V7_DUPLICATE");
  required(manualCloseItems.every(key => input.checklist.includes(key)) && !closeReadiness(state, "year", yearEnd(year)).blockers.length, "V7_CLOSE");
  const { balances, result, transfer } = closingPlan(state, year, retainedId);
  const id = crypto.randomUUID();
  const closing = newStep(state, { id, year }, "closing", transfer, input.preparer, input.evidence);
  const record: AnnualCycle = { id, year, retainedId, result, balances, closing, lockedIds: [], nextPeriodIds: [] };
  (writeIntelligence(state).annual ??= []).push(record);
  recordTrialEvent(state, state.companyId, "ANNUAL_DRAFT", closing.journalId);
  return record;
}

function activeCycle(state: Trial, id: string) {
  const cycle = annualCycles(state).find(row => row.id === id && !row.voidedAt && !row.canceledAt);
  required(cycle, "V71_YEAR");
  return cycle;
}

export function prepareAnnualOpening(state: Trial, id: string, preparer: string, evidence: string) {
  const cycle = activeCycle(state, id);
  required(cycle.closing.postedAt && !cycle.opening && !cycle.correction, "V7_DUPLICATE");
  required(same(snapshot(state, cycle.year), cycle.balances), "V71_RECONCILE");
  cycle.opening = newStep(state, cycle, "opening", cycle.balances, preparer, evidence);
  recordTrialEvent(state, state.companyId, "ANNUAL_OPENING_DRAFT", cycle.opening.journalId);
}

function assertCorrectable(state: Trial, cycle: AnnualCycle) {
  required(cycle.closing.postedAt && !annualCycles(state).some(row => row.year > cycle.year && !row.voidedAt && !row.canceledAt), "V71_LOCKED");
  required(!state.journals.some(entry => entry.organizationId === state.companyId && entry.date >= yearStart(cycle.year + 1) && entry.lifecycle !== "opening-carry"), "V71_DEPENDENCY");
  required(!intelligence(state).closes.some(close => !close.reopened && close.periodIds.some(period => cycle.nextPeriodIds.includes(period))), "V71_DEPENDENCY");
}

export function prepareAnnualCorrection(state: Trial, id: string, preparer: string, reason: string) {
  const cycle = activeCycle(state, id);
  assertCorrectable(state, cycle);
  required(!cycle.correction, "V7_DUPLICATE");
  cycle.correction = newStep(state, cycle, "correction", linesOf(state, cycle.closing.journalId).map(row => ({ ...row, signed: -row.signed })), preparer, reason);
  recordTrialEvent(state, state.companyId, "ANNUAL_CORRECTION_DRAFT", cycle.correction.journalId);
}

export function cancelAnnualDraft(state: Trial, id: string, reason: string) {
  const cycle = activeCycle(state, id);
  const phase = cycle.correction ? "correction" : cycle.opening ? "opening" : "closing";
  const step = cycle[phase]!;
  const evidence = labeled(reason, 8, 200);
  required(!step.postedAt, "V71_LOCKED");
  if (step.journalId) state.journals = state.journals.filter(row => row.id !== step.journalId || row.organizationId !== state.companyId);
  if (phase === "closing") cycle.canceledAt = now();
  else delete cycle[phase];
  recordTrialEvent(state, state.companyId, `ANNUAL_CANCEL · ${evidence}`, step.journalId);
}

export function advanceAnnual(state: Trial, id: string, phase: Phase, action: "submit" | "approve" | "post", reviewer = "") {
  const cycle = activeCycle(state, id);
  const step = cycle[phase];
  required(step && !step.postedAt && (phase === "correction" || !cycle.correction), "V71_LOCKED");
  if (action === "submit") {
    required(!step.submittedAt, "STATUS");
    if (step.journalId) transition(state, step.journalId, action, "annual");
    step.submittedAt = now();
    return;
  }
  if (action === "approve") {
    const name = labeled(reviewer);
    required(step.submittedAt && !step.approvedAt, "STATUS");
    required(name.toLowerCase() !== step.preparer.toLowerCase(), "V7_REVIEWER");
    if (step.journalId) transition(state, step.journalId, action, "annual");
    step.reviewer = name;
    step.approvedAt = now();
    return;
  }
  required(step.approvedAt, "STATUS");
  if (phase === "closing") {
    const readiness = closeReadiness(state, "year", yearEnd(cycle.year));
    const expected = closingPlan(state, cycle.year, cycle.retainedId);
    required(!readiness.blockers.length, "V7_CLOSE");
    required(state.accounts.some(account => account.organizationId === state.companyId && account.id === cycle.retainedId &&
      account.active && account.postingAllowed && account.type === "EQUITY" && account.normalBalance === "CREDIT"), "V71_EQUITY");
    required(expected.result === cycle.result && same(expected.transfer, linesOf(state, step.journalId)) && same(expected.balances, cycle.balances), "V71_RECONCILE");
    const next = state.financialPeriods.filter(period => period.organizationId === state.companyId && period.startsAt.startsWith(`${cycle.year + 1}-`));
    required(next.length === 0 || next.length === 12, "V71_YEAR");
    const periods = next.length ? next : calendarPeriods(state.companyId, cycle.year + 1);
    const { revenueMinor, expenseMinor, assetsMinor, liabilitiesMinor, equityMinor } = buildReportCenter(state, state.companyId, reportPeriod(state, readiness.span)).statements;
    const { cashAccounts, flowMappings, flowOverrides } = intelligence(state);
    const archive = { revenue: revenueMinor, expense: expenseMinor, assets: assetsMinor, liabilities: liabilitiesMinor,
      equity: equityMinor, cash: cashFlowStatement(state, readiness.span).closing, settings: structuredClone({ cashAccounts, flowMappings, flowOverrides }) };
    if (step.journalId) transition(state, step.journalId, action, "annual");
    cycle.archive = archive;
    cycle.lockedIds = readiness.periods.filter(row => row.status === "OPEN").map(row => row.id);
    for (const period of readiness.periods.filter(row => cycle.lockedIds.includes(row.id))) {
      period.status = "CLOSED";
      period.lockedAt = now();
    }
    if (!next.length) state.financialPeriods.push(...periods);
    for (const period of periods) { period.status = "CLOSED"; period.lockedAt = now(); }
    cycle.nextPeriodIds = periods.map(row => row.id);
  } else if (phase === "opening") {
    required(same(snapshot(state, cycle.year), cycle.balances) && same(cycle.balances, linesOf(state, step.journalId)), "V71_RECONCILE");
    if (step.journalId) transition(state, step.journalId, action, "annual");
    for (const period of state.financialPeriods.filter(row => row.organizationId === state.companyId && cycle.nextPeriodIds.includes(row.id))) {
      period.status = "OPEN";
      delete period.lockedAt;
    }
  } else {
    assertCorrectable(state, cycle);
    if (step.journalId) transition(state, step.journalId, action, "annual");
    for (const period of state.financialPeriods.filter(row => row.organizationId === state.companyId && cycle.lockedIds.includes(row.id))) {
      period.status = "OPEN";
      delete period.lockedAt;
    }
    for (const period of state.financialPeriods.filter(row => row.organizationId === state.companyId && cycle.nextPeriodIds.includes(row.id))) {
      period.status = "CLOSED";
      period.lockedAt = now();
    }
    if (cycle.opening?.journalId) {
      const entry = journal(state, cycle.opening.journalId);
      if (isPostedJournal(entry)) {
        entry.status = "REVERSED";
        entry.reversedAt = now();
        entry.revision++;
      } else state.journals = state.journals.filter(row => row.id !== entry.id);
    }
    cycle.voidedAt = now();
  }
  step.postedAt = now();
  recordTrialEvent(state, state.companyId, `ANNUAL_${phase.toUpperCase()}_POSTED`, step.journalId);
}

export function annualControls(state: Trial) {
  return annualCycles(state).filter(cycle => cycle.closing.postedAt && !cycle.voidedAt).map(cycle => {
    const matched = same(snapshot(state, cycle.year), cycle.balances);
    const accountsClosed = digest(state, yearEnd(cycle.year)).every(row => permanent(row.account.type) || row.rawBalanceMinor === 0);
    const locked = state.financialPeriods.filter(period => period.organizationId === state.companyId && period.startsAt.startsWith(`${cycle.year}-`));
    const open = cycle.opening?.journalId ? state.journals.find(row => row.organizationId === state.companyId && row.id === cycle.opening?.journalId) : undefined;
    const openingMatched = Boolean(cycle.opening?.postedAt && (cycle.balances.length ? open?.status === "POSTED" &&
      same(linesOf(state, open.id), cycle.balances) : !open));
    return { cycle, matched, accountsClosed, allLocked: locked.length === 12 && locked.every(period => period.status === "CLOSED"), openingMatched };
  });
}

export function annualSpan(state: Trial, year: number) {
  const date = activeCompany(state)!.openingDate;
  return { from: date > yearStart(year) ? date : yearStart(year), through: yearEnd(year) };
}
