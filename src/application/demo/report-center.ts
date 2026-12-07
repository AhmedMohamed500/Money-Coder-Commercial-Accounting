import { isLedgerEntry } from "@/application/accounting/rules";
import { buildAccountBalances, buildDemoReport, buildPeriodTrialBalance, statementBalance } from "@/application/demo/reporting";
import type { FinancialPeriod } from "@/domain/accounting/types";
import { sumJournalSide, type Account, type JournalEntry, type LedgerState } from "@/domain/demo/types";

export const trialColumns = [
  "openingDebitMinor", "openingCreditMinor",
  "movementDebitMinor", "movementCreditMinor",
  "closingDebitMinor", "closingCreditMinor",
] as const;

export function buildReportCenter(state: LedgerState, organizationId: string, period?: FinancialPeriod) {
  const selected = period?.organizationId === organizationId ? period : undefined;
  const range = selected ? { from: selected.startsAt, to: selected.endsAt } : undefined;
  const ledgerEntries = state.journals
    .filter(entry => entry.organizationId === organizationId && isLedgerEntry(entry) && (!range || entry.date <= range.to))
    .sort((a, b) => a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference));
  const periodEntries = range ? ledgerEntries.filter(entry => entry.date >= range.from) : ledgerEntries;
  const span = range ?? (ledgerEntries.length ? { from: ledgerEntries[0].date, to: ledgerEntries[ledgerEntries.length - 1].date } : undefined);
  const trial = span ? buildPeriodTrialBalance(state, organizationId, span.from, span.to) : [];
  const total = (column: typeof trialColumns[number]) => trial.reduce((sum, row) => sum + row[column], 0);
  const activity = buildAccountBalances(state, organizationId, range, true).filter(({ account }) => account.postingAllowed);
  const position = range
    ? buildAccountBalances(state, organizationId, { to: range.to }).filter(({ account }) => account.postingAllowed)
    : buildAccountBalances(state, organizationId, range).filter(({ account }) => account.postingAllowed);
  const statements = buildDemoReport(state, organizationId, range);
  const equityCapital = position.filter(({ account }) => account.type === "EQUITY").reduce((sum, balance) => sum + statementBalance(balance), 0);
  return {
    statements, activity, position, trial, trialTotals: trialColumns.map(total), ledgerEntries, periodEntries,
    currentProfitInEquityMinor: statements.equityMinor - equityCapital,
  };
}

export type ReportCenterData = ReturnType<typeof buildReportCenter>;

export function reportJournalTotals(entries: readonly JournalEntry[]) {
  return entries.reduce(
    (totals, entry) => ({
      debitMinor: totals.debitMinor + sumJournalSide(entry.lines, "DEBIT"),
      creditMinor: totals.creditMinor + sumJournalSide(entry.lines, "CREDIT"),
    }),
    { debitMinor: 0, creditMinor: 0 },
  );
}

export function buildReportLedger(data: ReportCenterData, account: Account, cumulative = false) {
  const trial = data.trial.find(row => row.account.id === account.id);
  const summary = (cumulative ? data.position : data.activity).find(row => row.account.id === account.id);
  const openingMinor = cumulative || !trial ? 0 : trial.openingDebitMinor - trial.openingCreditMinor;
  const entries = cumulative ? data.ledgerEntries : data.periodEntries;
  let runningMinor = openingMinor;
  const rows = entries.flatMap(entry => entry.lines.filter(line => line.accountId === account.id).map(line => {
    runningMinor += line.debitMinor - line.creditMinor;
    return { entry, line, runningMinor };
  }));
  return {
    rows, openingMinor, closingMinor: runningMinor,
    debitMinor: cumulative ? summary?.debitTurnoverMinor ?? 0 : trial?.movementDebitMinor ?? 0,
    creditMinor: cumulative ? summary?.creditTurnoverMinor ?? 0 : trial?.movementCreditMinor ?? 0,
  };
}
