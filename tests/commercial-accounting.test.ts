import { describe, expect, it } from "vitest";
import { assertValidJournalLines } from "@/application/accounting/rules";
import { addCommercialParty, advanceCommercial, commercialBook, commercialEntry, commercialFindings, commercialReport,
  createCommercialDocument, discardCommercialDraft, gross, initializeCommercial, partyStatement, priceInvoice, setCommercialTax, setPartyTerms, setSettlementTax, upgradeCommercial } from "@/application/public-trial/commercial";
import type { CommercialDocument, DocumentInput } from "@/application/public-trial/commercial-types";
import { closePeriod, createCompany, draftReversal, emptyTrial, saveDraft, selectCompany, transition, type Trial } from "@/application/public-trial/ledger";
import { sandboxReports } from "@/application/public-trial/reports";

function fixture(state = emptyTrial()) {
  createCompany(state, { name: "Synthetic company", activity: "Fictional services", year: 2026, openingDate: "2026-01-01", preset: false });
  initializeCommercial(state);
  const customer = addCommercialParty(state, "customer", "Synthetic customer");
  const supplier = addCommercialParty(state, "supplier", "Synthetic supplier");
  return { state, customer: customer.id, supplier: supplier.id };
}

function post(state: Trial, document: CommercialDocument) {
  for (const action of ["submit", "approve", "post"] as const) advanceCommercial(state, document.id, action);
  return document;
}

function invoice(state: Trial, partyId: string, kind: "sale" | "purchase", overrides: Partial<Extract<DocumentInput, { lines: unknown }>> = {}) {
  return createCommercialDocument(state, { kind, partyId, reference: kind, date: "2026-01-05", dueDate: "2026-01-15", treatment: "exclusive",
    lines: [{ description: "Synthetic service", unitPrice: "100", units: 1 }], ...overrides });
}

describe("commercial accounting sandbox", () => {
  it("reconciles sales, purchases, partial settlements, returns, funds transfer and the financial statements", () => {
    const { state, customer, supplier } = fixture();
    const sale = invoice(state, customer, "sale");
    expect(commercialReport(state, "2026-04-15").receivable).toBe(0);
    post(state, sale);
    const purchase = post(state, invoice(state, supplier, "purchase", { dueDate: "2026-03-01", treatment: "inclusive", lines: [{ description: "Synthetic service", unitPrice: "88", units: 1 }] }));
    for (const item of [
      { kind: "receipt", date: "2026-01-06", invoiceId: sale.id, amount: "40" },
      { kind: "payment", date: "2026-01-06", invoiceId: purchase.id, amount: "30" },
      { kind: "sales-credit", date: "2026-01-07", invoiceId: sale.id, amount: "20" },
      { kind: "purchase-return", date: "2026-01-07", invoiceId: purchase.id, amount: "10" },
      { kind: "transfer", date: "2026-01-08", amount: "5" },
    ] as const) post(state, createCommercialDocument(state, { ...item, reference: item.kind, treasury: "bank" }));

    const result = commercialReport(state, "2026-04-15");
    expect(result).toMatchObject({ receivable: 4800, payable: 4700, controlReceivable: 4800, controlPayable: 4700,
      receivableDifference: 0, payableDifference: 0, cash: 500, bank: 500 });
    expect(result.invoices.map(({ open, days, bucket }) => [open, days, bucket])).toEqual([[4800, 90, 3], [4700, 45, 2]]);
    expect(commercialReport(state, "2026-01-05")).toMatchObject({ receivable: 11000, payable: 8800, bank: 0, cash: 0 });
    expect(partyStatement(state, customer, "2026-04-15").map(row => [row.debit, row.credit, row.balance])).toEqual([[11000, 0, 11000], [0, 4000, 7000], [0, 2200, 4800]]);
    expect(partyStatement(state, supplier, "2026-04-15").map(row => [row.debit, row.credit, row.balance])).toEqual([[0, 8800, 8800], [3000, 0, 5800], [1100, 0, 4700]]);
    for (const entry of state.journals) expect(() => assertValidJournalLines(entry.lines)).not.toThrow();
    const statements = sandboxReports(state, "", "", "position", true);
    expect(Object.fromEntries(statements.metrics)).toMatchObject({ Revenue: 8000, Expenses: 7000, "Net profit": 1000, Assets: 6500, Liabilities: 5500, Equity: 1000 });
    expect(statements.checks).toEqual({ trial: true, position: true, debit: 13500, credit: 13500 });
    expect(commercialFindings(state, "2026-04-15")).toEqual([]);
  });

  it("calculates exact tax per line and preserves invoice rates and cumulative credits after a rate change", () => {
    expect(priceInvoice([{ description: "A", unitPrice: "٠٫٠٥", units: 1 }, { description: "B", unitPrice: "0.05", units: 1 }], 1000, "exclusive")).toMatchObject({ netMinor: 10, taxMinor: 2 });
    expect(priceInvoice([{ description: "A", unitPrice: "110", units: 1 }], 1000, "inclusive")).toMatchObject({ netMinor: 10000, taxMinor: 1000 });
    expect(priceInvoice([{ description: "A", unitPrice: "110", units: 1 }], 1000, "exempt")).toMatchObject({ netMinor: 11000, taxMinor: 0 });
    const { state, customer } = fixture();
    const sale = post(state, invoice(state, customer, "sale", { lines: [{ description: "Tiny price", unitPrice: "0.15", units: 1 }] }));
    setCommercialTax(state, "13.75");
    expect(sale.tax?.rateBps).toBe(1000);
    expect(invoice(state, customer, "sale", { reference: "second" }).taxMinor).toBe(1375);
    const returns = [1, 2, 3].map(index => post(state, createCommercialDocument(state, { kind: "sales-credit", reference: "credit-" + index,
      date: "2026-01-06", invoiceId: sale.id, amount: "0.05", treasury: "cash" })));
    expect(returns.map(item => item.taxMinor)).toEqual([1, 0, 1]);
    expect(returns.reduce((total, item) => total + gross(item), 0)).toBe(gross(sale));
  });

  it("applies an excess return as a treasury refund after partial or full settlement", () => {
    const { state, customer, supplier } = fixture();
    const sale = post(state, invoice(state, customer, "sale"));
    const purchase = post(state, invoice(state, supplier, "purchase"));
    setPartyTerms(state, supplier, 20, "210");
    expect(() => invoice(state, supplier, "purchase", { reference: "above-supplier-limit" })).toThrow("COMMERCIAL_CREDIT_LIMIT");
    post(state, createCommercialDocument(state, { kind: "receipt", reference: "paid-sale", date: "2026-01-06", invoiceId: sale.id, amount: "90", treasury: "bank" }));
    post(state, createCommercialDocument(state, { kind: "payment", reference: "paid-purchase", date: "2026-01-06", invoiceId: purchase.id, amount: "110", treasury: "bank" }));
    const salesReturn = post(state, createCommercialDocument(state, { kind: "sales-credit", reference: "SC", date: "2026-01-07", invoiceId: sale.id, amount: "30", treasury: "bank" }));
    const purchaseReturn = post(state, createCommercialDocument(state, { kind: "purchase-return", reference: "PR", date: "2026-01-07", invoiceId: purchase.id, amount: "50", treasury: "bank" }));
    expect(salesReturn.appliedMinor).toBe(2000);
    expect(purchaseReturn.appliedMinor).toBe(0);
    expect(commercialReport(state, "2026-02-01")).toMatchObject({ receivable: 0, payable: 0, bank: 2200, receivableDifference: 0, payableDifference: 0 });
  });

  it("requires the commercial lifecycle, rechecks stale allocations, prevents duplicates and respects closed periods", () => {
    const { state, customer } = fixture();
    const draft = invoice(state, customer, "sale");
    expect(() => transition(state, draft.journalId, "submit")).toThrow("COMMERCIAL_WORKFLOW");
    expect(() => invoice(state, customer, "sale")).toThrow("COMMERCIAL_REFERENCE");
    expect(() => advanceCommercial(state, draft.id, "post")).toThrow("STATUS");
    post(state, draft);
    expect(() => advanceCommercial(state, draft.id, "post")).toThrow("STATUS");
    expect(() => draftReversal(state, draft.journalId, "2026-01-07", "wrong route")).toThrow("COMMERCIAL_WORKFLOW");
    const receive = (reference: string) => createCommercialDocument(state, { kind: "receipt", reference, date: "2026-01-06", invoiceId: draft.id, amount: "75", treasury: "cash" });
    const first = receive("first");
    const stale = receive("stale");
    advanceCommercial(state, stale.id, "submit"); advanceCommercial(state, stale.id, "approve");
    post(state, first);
    expect(() => advanceCommercial(state, stale.id, "post")).toThrow("COMMERCIAL_ALLOCATION");
    advanceCommercial(state, stale.id, "return");
    discardCommercialDraft(state, stale.id);
    expect(commercialEntry(state, stale)).toBeUndefined();
    closePeriod(state, state.financialPeriods[0].id);
    expect(() => invoice(state, customer, "sale", { reference: "closed" })).toThrow("CLOSED");
  });

  it("keeps V3 records intact when enabling V4 and scopes counterparties and balances to their organization", () => {
    const state = emptyTrial();
    createCompany(state, { name: "V3 example", activity: "Fictional", year: 2026, openingDate: "2026-01-01", preset: true, quick: true });
    const oldState = structuredClone(state);
    const companyA = state.companyId;
    expect(commercialBook(state)).toBeUndefined();
    initializeCommercial(state);
    expect(state.journals).toEqual(oldState.journals);
    expect(state.accounts.slice(0, oldState.accounts.length)).toEqual(oldState.accounts);
    const customer = addCommercialParty(state, "customer", "Company A namesake");
    const sale = post(state, invoice(state, customer.id, "sale"));
    fixture(state);
    expect(commercialReport(state, "2026-12-31").receivable).toBe(0);
    expect(() => invoice(state, customer.id, "sale")).toThrow("COMMERCIAL_TARGET");
    expect(() => createCommercialDocument(state, { kind: "receipt", reference: "other-customer", date: "2026-02-01", invoiceId: sale.id, treasury: "cash", amount: "1" })).toThrow("COMMERCIAL_TARGET");
    selectCompany(state, companyA);
    expect(commercialReport(state, "2026-12-31").receivable).toBe(11000);
  });

  it("shows deterministic Guardian evidence for overdue drafts, altered journals and manual control movements", () => {
    const { state, customer } = fixture();
    const overdue = invoice(state, customer, "sale");
    expect(commercialFindings(state, "2026-02-01")).toEqual([{ rule: "unposted-invoice", id: overdue.id, reference: "sale" }]);
    post(state, overdue);
    const account = commercialBook(state)!.accounts;
    const manual = saveDraft(state, { source: "MANUAL", reference: "manual mismatch", date: "2026-01-05", memo: "Synthetic control difference",
      lines: [{ accountId: account.receivable, debit: "1", credit: "" }, { accountId: account.sales, debit: "", credit: "1" }] });
    for (const action of ["submit", "approve", "post"] as const) transition(state, manual.id, action);
    expect(commercialFindings(state, "2026-02-01")).toEqual([{ rule: "receivable-control", reference: "-1.00" }]);
    commercialEntry(state, overdue)!.lines[0].debitMinor++;
    expect(commercialFindings(state, "2026-02-01").map(issue => issue.rule)).toEqual(["commercial-journal", "receivable-control"]);
  });

  it("ages openings and invoices, settles multiple invoices, applies both advances and reverses original treasury entries historically", () => {
    const { state, customer, supplier } = fixture();
    setPartyTerms(state, customer, 30, "350");
    setSettlementTax(state, "5", "10");
    const openingCustomer = post(state, createCommercialDocument(state, { kind: "opening-receivable", reference: "AR-OPEN", date: "2026-01-01", dueDate: "2025-12-15", partyId: customer, amount: "50" }));
    const openingSupplier = post(state, createCommercialDocument(state, { kind: "opening-payable", reference: "AP-OPEN", date: "2026-01-01", dueDate: "2025-12-15", partyId: supplier, amount: "40" }));
    const a = post(state, invoice(state, customer, "sale", { reference: "S1", dueDate: "" }));
    expect(a.dueDate).toBe("2026-02-04");
    const b = post(state, invoice(state, customer, "sale", { reference: "S2" }));
    expect(() => invoice(state, customer, "sale", { reference: "above-limit" })).toThrow("COMMERCIAL_CREDIT_LIMIT");
    const purchase = post(state, invoice(state, supplier, "purchase"));
    const create = (document: DocumentInput) => post(state, createCommercialDocument(state, document));
    const check = (through: string) => commercialReport(state, through);
    const receipt = create({ kind: "receipt", reference: "R1", date: "2026-01-06", treasury: "bank", withTax: true,
      allocations: [{ invoiceId: a.id, amount: "60" }, { invoiceId: b.id, amount: "60" }] });
    const payment = create({ kind: "payment", reference: "P1", date: "2026-01-06", treasury: "bank", withTax: true,
      allocations: [{ invoiceId: purchase.id, amount: "30" }, { invoiceId: openingSupplier.id, amount: "20" }] });
    expect([receipt.withheldMinor, payment.withheldMinor]).toEqual([600, 500]);
    const customerAdvance = create({ kind: "customer-advance", reference: "ADV-C", date: "2026-01-07", treasury: "bank", partyId: customer, amount: "30" });
    const supplierAdvance = create({ kind: "supplier-advance", reference: "ADV-S", date: "2026-01-07", treasury: "bank", partyId: supplier, amount: "25" });
    create({ kind: "apply-advance", reference: "APPLY-C", date: "2026-01-08", advanceId: customerAdvance.id, allocations: [{ invoiceId: a.id, amount: "20" }] });
    create({ kind: "apply-advance", reference: "APPLY-S", date: "2026-01-08", advanceId: supplierAdvance.id, allocations: [{ invoiceId: purchase.id, amount: "15" }] });
    const transfer = create({ kind: "transfer", reference: "T1", date: "2026-01-09", treasury: "bank", amount: "10" });
    expect(check("2026-01-09")).toMatchObject({ receivable: 13000, payable: 8500, bank: 6400, cash: 1000 });
    expect(check("2026-02-01").invoices.find(item => item.document.id === openingCustomer.id)?.days).toBe(48);
    for (const source of [receipt, payment, transfer]) create({ kind: "reversal", reversalOfId: source.id, reference: "REV-" + source.reference, date: "2026-02-02" });
    expect(() => createCommercialDocument(state, { kind: "reversal", reversalOfId: receipt.id, reference: "duplicate", date: "2026-02-03" })).toThrow("COMMERCIAL_REVERSAL");
    expect(commercialEntry(state, receipt)?.status).toBe("POSTED");
    expect(check("2026-02-01")).toMatchObject({ receivable: 13000, payable: 8500, bank: 6400, cash: 1000 });
    const end = check("2026-02-02");
    expect(end).toMatchObject({ receivable: 25000, payable: 13500, bank: 500, cash: 0, receivableDifference: 0, payableDifference: 0 });
    expect(end.advanceChecks.map(row => [row.ledger, row.difference])).toEqual([[1000, 0], [1000, 0]]);
    expect(end.taxChecks.map(row => [row.ledger, row.difference])).toEqual([[1000, 0], [-2000, 0], [0, 0], [0, 0]]);
    const statements = sandboxReports(state, "", "", "position", true);
    expect(Object.fromEntries(statements.metrics)).toMatchObject({ Revenue: 20000, Expenses: 10000, "Net profit": 10000, Assets: 27500, Liabilities: 16500, Equity: 11000 });
    expect(statements.checks).toEqual({ trial: true, position: true, debit: 37500, credit: 37500 });
    expect(partyStatement(state, customer, "2026-02-02").at(-1)?.balance).toBe(25000);
  });

  it("extends a saved V4 chart without replacing its accounts or journals", () => {
    const { state, customer } = fixture();
    post(state, invoice(state, customer, "sale"));
    const book = commercialBook(state)!;
    for (const key of ["customerAdvance", "supplierAdvance", "openingEquity", "collectionTax", "withholdingTax"] as const) {
      state.accounts = state.accounts.filter(account => account.id !== book.accounts[key]);
      delete book.accounts[key];
    }
    const prior = structuredClone(state);
    upgradeCommercial(state);
    expect(state.journals).toEqual(prior.journals);
    expect(state.accounts.slice(0, prior.accounts.length)).toEqual(prior.accounts);
    expect(commercialReport(state, "2026-12-31").receivableDifference).toBe(0);
  });
});
