import { isLedgerEntry } from "@/application/accounting/rules";
import { financeBook, financeJournal, scopedAccount, writeFinance } from "./finance-book";
import { journal, type Trial } from "./ledger";
import { assertMinor, monthEnd, offsetMonth, roundRatio } from "./v6-math";
import { checkedSpan, intelligence, labeled, latestFinancialYear, netLine, postedEntries, required, sumMinor, writeIntelligence, type AdjustmentPlan, type BudgetLine, type Span } from "./v7-book";

const rules = {
  prepaid: ["EXPENSE", "ASSET"], deferred: ["LIABILITY", "REVENUE"],
  "accrued-expense": ["EXPENSE", "LIABILITY"], "accrued-revenue": ["ASSET", "REVENUE"],
} as const;
const scheduled = (plan: Pick<AdjustmentPlan, "kind">) => plan.kind === "prepaid" || plan.kind === "deferred";
function validateDimensions(state: Trial, branchId: string, centerId: string) {
  const book = financeBook(state);
  const center = book.centers.find(row => row.id === centerId && row.active);
  required((!branchId || book.branches.some(row => row.id === branchId && row.active)) &&
    (!centerId || center && (!branchId || !center.branchId || center.branchId === branchId)));
}

export function addAdjustment(state: Trial, input: Omit<AdjustmentPlan, "id" | "journals" | "canceled">) {
  checkedSpan(state, input, scheduled(input) ? Math.min(2099, latestFinancialYear(state) + 1) : latestFinancialYear(state));
  assertMinor(input.total, 1);
  const book = intelligence(state);
  required(Object.hasOwn(rules, input.kind) && book.adjustments.length < 120);
  const [debitType, creditType] = rules[input.kind];
  scopedAccount(state, input.debitId, debitType);
  scopedAccount(state, input.creditId, creditType);
  const reference = labeled(input.reference);
  validateDimensions(state, input.branchId, input.centerId);
  required(!book.adjustments.some(plan => plan.reference.toLowerCase() === reference.toLowerCase()), "V7_DUPLICATE");
  if (scheduled(input)) {
    required(input.from.endsWith("-01") && input.through === monthEnd(input.through.slice(0, 7)));
    const source = journal(state, input.sourceJournalId);
    required(source.status === "POSTED" && source.date <= input.from && source.source !== "REVERSAL", "V7_SOURCE");
    const control = input.kind === "prepaid" ? input.creditId : input.debitId;
    const factor = input.kind === "prepaid" ? 1 : -1;
    const original = factor * sumMinor(source.lines.filter(line => line.accountId === control).map(netLine));
    const prior = book.adjustments.filter(plan => !plan.canceled && plan.sourceJournalId === source.id && (plan.kind === "prepaid" ? plan.creditId : plan.debitId) === control);
    required(!prior.some(plan => plan.through >= input.from && plan.from <= input.through) &&
      sumMinor(prior.map(plan => plan.total)) + input.total <= original, "V7_DUPLICATE");
  } else required(!input.sourceJournalId && input.from.slice(0, 7) === input.through.slice(0, 7));
  const plan = { ...input, reference, id: crypto.randomUUID(), journals: [] };
  writeIntelligence(state).adjustments.push(plan);
  return plan;
}

export function adjustmentRows(state: Trial, plan: AdjustmentPlan, through = plan.through) {
  const months: string[] = [];
  for (let current = `${plan.from.slice(0, 7)}-01`; current <= plan.through; current = offsetMonth(current, 1)) months.push(current.slice(0, 7));
  const generated = new Map(plan.journals.map(id => { const entry = journal(state, id); return [entry.date, entry] as const; }));
  const rows = months.map((month, index) => {
    const date = scheduled(plan) ? monthEnd(month) : plan.through;
    const minor = roundRatio(plan.total, index + 1, months.length) - roundRatio(plan.total, index, months.length);
    const entry = generated.get(date);
    const reversal = entry?.reversedById ? journal(state, entry.reversedById) : undefined;
    const recognized = entry && isLedgerEntry(entry) && entry.date <= through && (!reversal || reversal.date > through) ? minor : 0;
    return { date, minor, entry, recognized };
  });
  const realized = sumMinor(rows.map(row => row.recognized));
  return { rows, realized, remaining: plan.total - realized };
}

export function draftAdjustment(state: Trial, id: string, date: string) {
  const plan = intelligence(state).adjustments.find(row => row.id === id);
  required(plan && !plan.canceled);
  const row = adjustmentRows(state, plan).rows.find(item => item.date === date);
  required(row && row.minor > 0 && !row.entry, "V7_DUPLICATE");
  if (plan.sourceJournalId) required(journal(state, plan.sourceJournalId).status === "POSTED", "V7_SOURCE");
  const accounts = [{ accountId: plan.debitId, signed: row.minor }, { accountId: plan.creditId, signed: -row.minor }];
  const draft = financeJournal(state, date, "ADJ", plan.reference, accounts);
  plan.journals.push(draft.id);
  if (plan.branchId || plan.centerId) {
    const expenseOrRevenue = plan.kind === "deferred" || plan.kind === "accrued-revenue" ? plan.creditId : plan.debitId;
    writeFinance(state).analysis.push(...draft.lines.map(line => ({ journalId: draft.id, lineId: line.id, branchId: plan.branchId, asOf: date,
      breakdown: plan.centerId && line.accountId === expenseOrRevenue ? [{ centerId: plan.centerId, minor: row.minor }] : [] })));
  }
  return draft;
}

export function cancelAdjustment(state: Trial, id: string, reason: string) {
  const plan = intelligence(state).adjustments.find(row => row.id === id);
  required(plan && !plan.canceled && plan.journals.length === 0);
  plan.canceled = labeled(reason, 5);
}

export function createBudget(state: Trial, title: string, replaces?: string) {
  const book = intelligence(state);
  required(book.budgets.length < 60);
  const original = replaces ? book.budgets.find(row => row.id === replaces && row.approvedAt) : undefined;
  required(!replaces || original && !book.budgets.some(row => row.replaces === replaces), "V7_DUPLICATE");
  const budget = { id: crypto.randomUUID(), title: labeled(title), lines: original ? original.lines.map(line => ({ ...line })) : [], replaces };
  writeIntelligence(state).budgets.push(budget);
  return budget;
}

export function setBudgetLine(state: Trial, id: string, line: BudgetLine) {
  const version = intelligence(state).budgets.find(row => row.id === id);
  const account = scopedAccount(state, line.accountId);
  required(version && !version.approvedAt && version.lines.length < 500 && /^\d{4}-(0[1-9]|1[0-2])$/.test(line.month));
  const month = state.financialPeriods.find(row => row.organizationId === state.companyId && row.startsAt.slice(0, 7) === line.month);
  required(month && (["REVENUE", "EXPENSE"].includes(account.type) || account.statementGroup === "NON_CURRENT_ASSET" && account.normalBalance === "DEBIT"));
  assertMinor(line.minor);
  validateDimensions(state, line.branchId, line.centerId);
  required(!line.centerId || account.type !== "ASSET");
  const index = version.lines.findIndex(row => row.accountId === line.accountId && row.month === line.month &&
    row.branchId === line.branchId && row.centerId === line.centerId);
  if (index < 0) version.lines.push({ ...line });
  else version.lines[index] = { ...line };
}

export function approveBudget(state: Trial, id: string, reviewer: string) {
  const version = intelligence(state).budgets.find(row => row.id === id);
  required(version && !version.approvedAt && version.lines.length);
  version.approvedBy = labeled(reviewer);
  version.approvedAt = new Date().toISOString();
}

export function budgetActuals(state: Trial, id: string, span: Span) {
  checkedSpan(state, span);
  const version = intelligence(state).budgets.find(row => row.id === id);
  required(version);
  const tags = new Map(financeBook(state).analysis.filter(row => row.asOf <= span.through).map(row => [row.lineId, row]));
  const entries = postedEntries(state, span.through, span.from).filter(row => row.source !== "OPENING");
  const allEntries = new Map(state.journals.filter(row => row.organizationId === state.companyId).map(row => [row.id, row]));
  return version.lines.filter(row => row.month >= span.from.slice(0, 7) && row.month <= span.through.slice(0, 7)).map(plan => {
    const account = state.accounts.find(row => row.organizationId === state.companyId && row.id === plan.accountId)!;
    const actual = sumMinor(entries.filter(entry => entry.date.startsWith(plan.month)).flatMap(entry => entry.lines.map((line, index) => {
      if (line.accountId !== plan.accountId) return 0;
      const prior = entry.reversalOfId ? allEntries.get(entry.reversalOfId) : undefined;
      const assignment = tags.get(line.id) ?? (prior?.lines[index] && tags.get(prior.lines[index].id));
      if (plan.branchId && assignment?.branchId !== plan.branchId) return 0;
      const signed = netLine(line) * (account.type === "REVENUE" ? -1 : 1);
      if (account.type === "ASSET" && (signed < 0 ? !entry.reversalOfId : prior && netLine(prior.lines[index]) < 0)) return 0;
      if (plan.centerId) return Math.sign(signed) * (assignment?.breakdown.find(row => row.centerId === plan.centerId)?.minor ?? 0);
      return signed;
    })));
    const variance = actual - plan.minor;
    return { ...plan, account, actual, variance, favorable: variance === 0 ? null : account.type === "REVENUE" ? variance > 0 : variance < 0 };
  });
}
