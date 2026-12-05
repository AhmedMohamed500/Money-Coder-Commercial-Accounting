import { isLedgerEntry } from "@/application/accounting/rules";
import { postedCommercial } from "./commercial";
import { inventoryBook, ratio } from "./inventory";
import type { Trial } from "./ledger";
import { isFulfillment, matchProgress } from "./trade-operations";

export type TradeFinding = {
  rule: "unmatched-receipt" | "uninvoiced-delivery" | "price-variance" | "clearing-difference";
  companyId: string; reference: string; sourceId?: string; exposure: number; severity: "review" | "high"; evidence: string; action: string;
};

export function tradeControls(state: Trial, through: string) {
  const accounts = inventoryBook(state)?.tradeAccounts;
  if (!accounts) return null;
  const docs = postedCommercial(state, through);
  const findings: TradeFinding[] = [];
  const flags = (item: Omit<TradeFinding, "companyId">) => findings.push({ ...item, companyId: state.companyId });
  const positions = (kind: "receipt" | "delivery") => docs.filter(row => row.operation?.input.kind === kind).flatMap(doc => {
    const rows = doc.operation!.rows, taken = matchProgress(doc, docs);
    const units = rows.reduce((total, row, index) => total + row.quantity - taken[index], 0);
    const carrying = rows.reduce((total, row, index) => total + row.carrying - ratio(row.carrying, taken[index], row.quantity), 0);
    if (!units) return [];
    flags({ rule: kind === "receipt" ? "unmatched-receipt" : "uninvoiced-delivery", reference: doc.reference, sourceId: doc.id, exposure: carrying, severity: "review",
      evidence: doc.date + " · " + units / 1000, action: kind === "receipt" ? "matchSupplierInvoice" : "reviewRevenueRecognition" });
    return [{ id: doc.id, date: doc.date, reference: doc.reference, units, carrying }];
  });
  const receipts = positions("receipt"), deliveries = positions("delivery");
  for (const doc of docs) {
    if (!doc.operation || isFulfillment(doc.operation.input) || doc.operation.input.kind !== "supplier-invoice") continue;
    const difference = doc.operation.rows.reduce((total, row) => total + row.difference, 0);
    if (difference || doc.operation.rows.some(row => row.difference)) flags({ rule: "price-variance", reference: doc.reference, sourceId: doc.id, exposure: 0,
      severity: "review", evidence: String(difference), action: "reviewPostedPriceVariance" });
  }
  function reconcile(accountId: string, expected: number, normal: number) {
    const ledger = state.journals.filter(row => row.date <= through && row.organizationId === state.companyId && isLedgerEntry(row))
      .flatMap(row => row.lines).reduce((total, row) => total + (row.accountId === accountId ? normal * (row.debitMinor - row.creditMinor) : 0), 0);
    const difference = expected - ledger;
    if (difference) flags({ rule: "clearing-difference", reference: accountId, evidence: String(difference), exposure: 0, severity: "high", action: "traceClearingDifference" });
    return { expected, ledger, difference };
  }
  const grni = reconcile(accounts.grni, receipts.reduce((total, row) => total + row.carrying, 0), -1);
  const delivered = reconcile(accounts.delivered, deliveries.reduce((total, row) => total + row.carrying, 0), 1);
  return { receipts, deliveries, grni, delivered, findings };
}
