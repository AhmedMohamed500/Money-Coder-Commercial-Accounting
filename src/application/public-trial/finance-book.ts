import { isLedgerEntry } from "@/application/accounting/rules";
import type { AccountClass } from "@/domain/accounting/types";
import type { JournalEntry } from "@/domain/demo/types";
import type { Asset, AssetEvent } from "./fixed-assets";
import type { Branch, CostCenter, LineAnalysis, AllocationTemplate } from "./finance-dimensions";
import type { BankAccount, BankStatement, Settlement, BankAdjustment } from "./bank-reconciliation";
import { activeCompany, journal, saveDraft, decimal, type Trial } from "./ledger";
import { assertFinance } from "./v6-math";

export type FinanceReview = { findingId: string; reviewer: string; action: "assigned" | "note" | "resolved"; evidence: string; at: string };
export type FinanceBook = {
  assets: Asset[]; assetEvents: AssetEvent[]; branches: Branch[]; centers: CostCenter[]; analysis: LineAnalysis[];
  allocationTemplates: AllocationTemplate[]; banks: BankAccount[]; statements: BankStatement[];
  settlements: Settlement[]; bankAdjustments: BankAdjustment[]; reviews: FinanceReview[];
  branchScopes?:Record<string,string[]>;
};
const blank = (): FinanceBook => ({
  assets: [], assetEvents: [], branches: [], centers: [], analysis: [], allocationTemplates: [],
  banks: [], statements: [], settlements: [], bankAdjustments: [], reviews: [],
});
export function financeBook(state: Trial): FinanceBook {
  return state.finance?.[state.companyId] ?? blank();
}
export function writeFinance(state: Trial): FinanceBook {
  assertFinance(activeCompany(state), "COMPANY");
  return ((state.finance ??= {})[state.companyId] ??= blank());
}
export const financeText = (value: string, max = 120) => value.trim().slice(0, max);
export function scopedAccount(state: Trial, id: string, type?: AccountClass, normal?: "DEBIT" | "CREDIT") {
  const account = state.accounts.find(item => item.id === id && item.organizationId === state.companyId);
  assertFinance(account?.active && account.postingAllowed && (!type || type === account.type) && (!normal || normal === account.normalBalance), "ACCOUNT");
  return account;
}
export function financeJournal(state: Trial, date: string, prefix: string, memo: string, rows: { accountId: string; signed: number }[], sourceDocumentId?: string) {
  const amounts = new Map<string, number>();
  for (const {accountId, signed} of rows) {
    scopedAccount(state, accountId);
    amounts.set(accountId, (amounts.get(accountId) ?? 0) + signed);
  }
  const lines = [...amounts].filter(([, value]) => value !== 0).map(([accountId, signed]) => ({
    accountId, debit: signed > 0 ? decimal(signed) : "", credit: signed < 0 ? decimal(-signed) : "",
  }));
  assertFinance(lines.length >= 2 && [...amounts.values()].reduce((a, b) => a + b, 0) === 0, "BALANCE");
  return saveDraft(state, {date, source: "MANUAL", memo, reference: prefix + "-" + crypto.randomUUID(), lines, sourceDocumentId});
}
export function postedAt(state: Trial, entry: JournalEntry, through: string) {
  if (!isLedgerEntry(entry) || entry.date > through) return false;
  return !(entry.reversedById && journal(state, entry.reversedById).date <= through);
}
export function ledgerBalance(state: Trial, accountId: string, through: string) {
  return state.journals.filter(entry => entry.organizationId === state.companyId && isLedgerEntry(entry) && entry.date <= through)
    .reduce((sum, entry) => sum + entry.lines.reduce((amount, line) => amount + (line.accountId === accountId ? line.debitMinor - line.creditMinor : 0), 0), 0);
}
