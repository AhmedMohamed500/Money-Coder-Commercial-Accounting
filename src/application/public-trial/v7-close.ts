import { assertValidJournalLines, isClosingTransfer, isPostedJournal } from "@/application/accounting/rules";
import { buildReportCenter } from "@/application/demo/report-center";
import { commercialBook, commercialReport } from "./commercial";
import { financeBook } from "./finance-book";
import { financeFindings } from "./finance-controls";
import { depreciationPreview, reconcileAssets } from "./fixed-assets";
import { inventoryReport } from "./inventory-reports";
import { activeCompany, closePeriod, type Trial } from "./ledger";
import { tradeControls } from "./trade-controls";
import { intelligence, labeled, latestFinancialYear, reportPeriod, required, writeIntelligence, type CloseRecord } from "./v7-book";
import { adjustmentRows } from "./v7-planning";
import { cashFlowStatement, equityStatement } from "./v7-reporting";
import { provisionControls, reversalSchedule } from "./annual-adjustments";

export const manualCloseItems = ["cash", "bank", "customers", "suppliers", "inventory", "fixed-assets", "depreciation",
  "accrued-expenses", "prepaid-expenses", "accrued-revenue", "deferred-revenue", "tax", "clearing", "suspense",
  "unposted", "trial-balance", "statements", "guardian"] as const;
export type CloseCycle = "month" | "quarter" | "year";
export type CloseIssue = { id: string; code: string; severity: "blocking" | "warning"; evidence: string; journalId?: string; minor?: number };

export function closePeriods(state: Trial, cycle: CloseCycle, ending: string) {
  const company = activeCompany(state);
  const months = state.financialPeriods.filter(row => row.organizationId === state.companyId && row.endsAt >= (company?.openingDate ?? "9999"))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const count = { month: 1, quarter: 3, year: 12 }[cycle];
  const index = months.findIndex(row => row.endsAt === ending);
  const calendarMonth = Number(ending.slice(5, 7));
  required(company && ending <= `${latestFinancialYear(state)}-12-31` && count && index >= count - 1 && calendarMonth % count === 0);
  const periods = months.slice(index - count + 1, index + 1);
  required(periods.every((row, offset) => Number(row.startsAt.slice(5, 7)) === calendarMonth - count + 1 + offset));
  return periods;
}

export function closeReadiness(state: Trial, cycle: CloseCycle, ending: string) {
  const periods = closePeriods(state, cycle, ending), periodIds = periods.map(row => row.id);
  const company = activeCompany(state)!;
  const span = { from: periods[0].startsAt < company.openingDate ? company.openingDate : periods[0].startsAt, through: ending };
  const report = buildReportCenter(state, state.companyId, reportPeriod(state, span));
  const issues: CloseIssue[] = [];
  const issue = (code: string, evidence: string, severity: CloseIssue["severity"] = "blocking", journalId?: string, minor?: number) =>
    issues.push({ id: `${code}/${journalId ?? evidence}`, code, evidence, severity, journalId, minor });
  const pending = state.journals.filter(entry => entry.organizationId === state.companyId && periodIds.includes(entry.periodId) &&
    !isPostedJournal(entry) && !isClosingTransfer(entry) && entry.lifecycle !== "opening-carry");
  for (const entry of pending) issue("unposted", entry.reference, "blocking", entry.id);
  for (const entry of report.periodEntries) {
    try { assertValidJournalLines(entry.lines); } catch { issue("unbalanced", entry.reference, "blocking", entry.id); }
    if (!periods.some(period => period.id === entry.periodId && entry.date >= period.startsAt && entry.date <= period.endsAt)) issue("period", entry.reference, "blocking", entry.id);
  }
  if ([0, 2, 4].some(index => report.trialTotals[index] !== report.trialTotals[index + 1])) issue("trial-balance", ending);
  if (report.statements.assetsMinor !== report.statements.liabilitiesMinor + report.statements.equityMinor || equityStatement(state, span).difference) issue("equity", ending);
  const cash = cashFlowStatement(state, span);
  if (cash.difference || cash.indirect?.difference) issue("cash-flow", ending);
  for (const row of cash.unclassified) issue("cash-classification", row.entry.reference, "warning", row.entry.id);
  if (!intelligence(state).cashAccounts.length) issue("cash-accounts", ending, "warning");
  for (const row of reconcileAssets(state, ending).filter(row => row.difference)) issue("asset-difference", row.accountId, "blocking", undefined, row.difference);
  const finance = financeBook(state);
  for (const bank of finance.banks) if (!finance.statements.some(statement => statement.bankId === bank.id && statement.through === ending && statement.finalized)) issue("bank", bank.label);
  for (const period of periods) for (const row of depreciationPreview(state, period.endsAt.slice(0, 7)).filter(row => row.amount > 0)) issue("depreciation", `${row.asset.code} · ${period.name}`, "blocking", undefined, row.amount);
  for (const row of inventoryReport(state, { from: "", through: ending, warehouse: "", item: "" })?.reconciliation ?? [])
    if (row.difference) issue("inventory-difference", row.id, "blocking", undefined, row.difference);
  if (commercialBook(state)) {
    const commercial = commercialReport(state, ending);
    if (commercial.receivableDifference) issue("customers", ending, "blocking", undefined, commercial.receivableDifference);
    if (commercial.payableDifference) issue("suppliers", ending, "blocking", undefined, commercial.payableDifference);
    for (const row of [...commercial.taxChecks, ...commercial.advanceChecks, ...commercial.refundChecks].filter(row => row.difference)) issue("trade-reconciliation", row.account, "blocking", undefined, row.difference);
    const trade = tradeControls(state, ending);
    if (trade?.grni.difference || trade?.delivered.difference) issue("clearing", ending);
    else if (trade?.grni.expected || trade?.delivered.expected) issue("clearing-open", ending, "warning");
  }
  for (const plan of intelligence(state).adjustments.filter(row => !row.canceled)) {
    for (const item of adjustmentRows(state, plan, ending).rows) {
      const scheduled = item.entry?.reversedById && reversalSchedule(state).some(row =>
        !row.canceled && row.sourceId === item.entry?.id && row.journalId === item.entry?.reversedById);
      if (item.minor > 0 && item.date <= ending && !item.recognized && !scheduled)
        issue("recognition", `${plan.reference} · ${item.date}`, "blocking", item.entry?.id, item.minor);
    }
  }
  for (const row of provisionControls(state, ending)) if (row.difference) issue("provision-difference", row.accountId, "blocking", undefined, row.difference);
  for (const row of reversalSchedule(state).filter(row => !row.canceled && row.date <= ending)) {
    const entry = state.journals.find(entry => entry.organizationId === state.companyId && entry.id === row.journalId);
    if (!entry || !isPostedJournal(entry)) issue("scheduled-reversal", row.date, "blocking", row.sourceId);
  }
  for (const row of financeFindings(state, span.from, ending).filter(row => ["unallocated-expense", "unassigned-branch", "over-budget", "possible-duplicate-bank-charge"].includes(row.rule)))
    issue(row.rule, row.subject, "warning", row.journalId, row.impact);
  const unique = [...new Map(issues.map(row => [row.id, row])).values()];
  return { span, periods, periodIds, pending, issues: unique, blockers: unique.filter(row => row.severity === "blocking"),
    warnings: unique.filter(row => row.severity === "warning"), trialDebit: report.trialTotals[4], trialCredit: report.trialTotals[5] };
}

export function approveClose(state: Trial, cycle: CloseCycle, ending: string, input: { preparer: string; reviewer: string; evidence: string; checklist: string[] }) {
  const summary = closeReadiness(state, cycle, ending);
  const preparer = labeled(input.preparer), reviewer = labeled(input.reviewer);
  const evidence = labeled(input.evidence, 8, 240);
  required(preparer.toLocaleLowerCase() !== reviewer.toLocaleLowerCase(), "V7_REVIEWER");
  required(manualCloseItems.every(item => input.checklist.includes(item)) && !summary.blockers.length, "V7_CLOSE");
  const book = intelligence(state);
  required(!book.closes.some(record => !record.reopened && record.periodIds.join() === summary.periodIds.join()), "V7_DUPLICATE");
  const locked = summary.periods.filter(row => row.status === "OPEN");
  for (const period of locked) closePeriod(state, period.id);
  const record: CloseRecord = { id: crypto.randomUUID(), periodIds: summary.periodIds, lockedIds: locked.map(row => row.id),
    preparer, reviewer, evidence, checklist: [...manualCloseItems], closedAt: new Date().toISOString(), debit: summary.trialDebit, credit: summary.trialCredit };
  writeIntelligence(state).closes.push(record);
  return record;
}

export function reopenClose(state: Trial, id: string, who: string, why: string) {
  const book = intelligence(state), index = book.closes.findIndex(row => row.id === id);
  const record = book.closes[index];
  const reviewer = labeled(who), reason = labeled(why, 8, 240);
  required(record && !record.reopened && reviewer.toLocaleLowerCase() !== record.preparer.toLocaleLowerCase(), "V7_REVIEWER");
  required(!(book.annual ?? []).some(cycle => cycle.closing.postedAt && !cycle.voidedAt &&
    state.financialPeriods.some(period => record.periodIds.includes(period.id) && period.startsAt.startsWith(`${cycle.year}-`))), "V71_LOCKED");
  required(!book.closes.slice(index + 1).some(row => !row.reopened && row.periodIds.some(id => record.periodIds.includes(id))), "V7_CLOSE");
  for (const period of state.financialPeriods.filter(row => row.organizationId === state.companyId && record.lockedIds.includes(row.id))) {
    period.status = "OPEN";
    delete period.lockedAt;
  }
  record.reopened = { reviewer, reason, at: new Date().toISOString() };
}
