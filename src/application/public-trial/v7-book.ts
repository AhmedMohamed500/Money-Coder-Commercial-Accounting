import { isClosingTransfer, isLedgerEntry } from "@/application/accounting/rules";
import type { FinancialPeriod } from "@/domain/accounting/types";
import type { JournalEntry } from "@/domain/demo/types";
import { activeCompany, TrialError, type Trial } from "./ledger";
import { validFinanceDate } from "./v6-math";
import type { PlanningTemplate } from "./v7-import";
import type { AnnualCycle, Provision, ScheduledReversal } from "./annual-types";

export type FlowGroup = "operating" | "investing" | "financing";
export type Span = { from: string; through: string };
export type AdjustmentKind = "prepaid" | "deferred" | "accrued-expense" | "accrued-revenue";
export type AdjustmentPlan = {
  id: string; kind: AdjustmentKind; reference: string; sourceJournalId: string; debitId: string; creditId: string;
  from: string; through: string; total: number; journals: string[]; branchId: string; centerId: string; canceled?: string;
};
export type BudgetLine = { month: string; accountId: string; minor: number; branchId: string; centerId: string };
export type BudgetVersion = { id: string; title: string; lines: BudgetLine[]; approvedBy?: string; approvedAt?: string; replaces?: string };
export type CloseRecord = { id: string; periodIds: string[]; lockedIds: string[]; preparer: string; reviewer: string; evidence: string; checklist: string[];
  closedAt: string; debit: number; credit: number; reopened?: { reviewer: string; reason: string; at: string } };
export type IntelligenceBook = {
  cashAccounts: string[]; flowOverrides: Record<string, FlowGroup>; flowMappings: Record<string, FlowGroup>;
  adjustments: AdjustmentPlan[]; budgets: BudgetVersion[]; closes: CloseRecord[];
  imports?: { fingerprint: string; template: PlanningTemplate; count: number; at: string }[];
  annual?: AnnualCycle[];
  provisions?: Provision[];
  reversals?: ScheduledReversal[];
};

const empty = (): IntelligenceBook => ({ cashAccounts: [], flowOverrides: {}, flowMappings: {}, adjustments: [], budgets: [], closes: [] });
export const intelligence = (state: Trial) => state.intelligence?.[state.companyId] ?? empty();
export function writeIntelligence(state: Trial) {
  required(activeCompany(state), "COMPANY");
  return ((state.intelligence ??= {})[state.companyId] ??= empty());
}
export function required(value: unknown, code = "V7_FIELDS"): asserts value {
  if (!value) throw new TrialError(code);
}
export function checkedSpan(state: Trial, span: Span, lastYear = latestFinancialYear(state)) {
  const company = activeCompany(state);
  required(company && validFinanceDate(span.from) && validFinanceDate(span.through) &&
    span.from >= company.openingDate && span.through >= span.from && span.through <= `${lastYear}-12-31`);
  return span;
}
export function latestFinancialYear(state: Trial) {
  const first = activeCompany(state)?.year ?? 0;
  return (intelligence(state).annual ?? []).reduce((year, cycle) =>
    cycle.opening?.postedAt && !cycle.voidedAt ? Math.max(year, cycle.year + 1) : year, first);
}
export function reportPeriod(state: Trial, span: Span): FinancialPeriod {
  checkedSpan(state, span);
  return { id: "", organizationId: state.companyId, name: `${span.from} / ${span.through}`, startsAt: span.from, endsAt: span.through,
    status: "OPEN", reopeningRequiresApproval: true };
}
export function postedEntries(state: Trial, through: string, from?: string) {
  return state.journals.filter(row => row.organizationId === state.companyId && isLedgerEntry(row) && !isClosingTransfer(row) && row.date <= through && (!from || row.date >= from));
}
export function scopedAccounts(state: Trial) {
  return state.accounts.filter(row => row.organizationId === state.companyId && row.postingAllowed);
}
export function sumMinor(numbers: Iterable<number>) {
  let total = 0;
  for (const value of numbers) {
    required(Number.isSafeInteger(value) && Number.isSafeInteger(total + value), "V7_AMOUNT");
    total += value;
  }
  return total;
}
export const netLine = (line: JournalEntry["lines"][number]) => line.debitMinor - line.creditMinor;
export function labeled(text: string, min = 3, max = 120) {
  const value = text.trim();
  required(value.length >= min && value.length <= max);
  return value;
}
