import { describe, expect, it } from "vitest";
import { commercialBook, commercialEntry, commercialReport, postedCommercial, refundRemaining, runCommercialAction } from "@/application/public-trial/commercial";
import type { CommercialAction } from "@/application/public-trial/commercial-types";
import { inventoryBook, type ItemInput } from "@/application/public-trial/inventory";
import { inventoryFindings, inventoryReport } from "@/application/public-trial/inventory-reports";
import { createCompany, emptyTrial } from "@/application/public-trial/ledger";
import { tradeControls } from "@/application/public-trial/trade-controls";
import type { TradeInput } from "@/application/public-trial/trade-operations";

const dates = Array.from({ length: 15 }, (_, index) => "2026-01-" + String(index + 1).padStart(2, "0"));
const filters = { from: "", warehouse: "", item: "" };
export function fixtureV52() {
  const state = emptyTrial();
  createCompany(state, { name: "V52", activity: "Synthetic", year: 2026, openingDate: dates[0], preset: true });
  const run = (command: CommercialAction) => runCommercialAction(state, command);
  run({ action: "initialize" });
  run({ action: "stock-setup", method: "fifo" });
  run({ action: "trade-setup" });
  const add = (name: string) => {
    const item: ItemInput = { name, kind: "stock", code: "", sku: "", barcode: "", category: "Fixture", brand: "", description: "", unit: "Unit",
      alternateUnit: "", factor: "", purchasePrice: "50", salesPrice: "100", minimum: "", reorder: "",
      inventoryAccountId: "", revenueAccountId: "", cogsAccountId: "", tax: "exclusive" };
    return run({ action: "stock-item", item });
  };
  const warehouseId = run({ action: "stock-warehouse", code: "MAIN", name: "Main", location: "" });
  const supplier = run({ action: "add-party", kind: "supplier", name: "Fixture supplier" });
  const customer = run({ action: "add-party", kind: "customer", name: "Fixture customer" });
  const post = (id: string) => {
    const journal = commercialEntry(state, commercialBook(state)!.documents.find(row => row.id === id)!)!;
    for (const action of ["submit", "approve", "post"] as const) run({ action, id, version: journal.revision });
    return id;
  };
  const trade = (reference: string, index: number, input: TradeInput) => post(run({ action: "trade-document", date: dates[index], reference, input }));
  return { state, run, add, post, trade, warehouseId, customer, supplier };
}

describe("Enterprise recognition and controls", () => {
  it("reconciles partial receipts, supplier invoices, deliveries, returns, settlement and staged refunds", () => {
    const { state, add, run, post, trade, warehouseId, customer, supplier } = fixtureV52();
    const itemId = add("Fixture item");
    const purchase = run({ action: "trade-order", side: "purchase", reference: "PURCHASE-01", partyId: supplier, date: dates[0],
      lines: [{ itemId, warehouseId, quantity: "10", price: "50" }] });
    expect(() => run({ action: "trade-document", date: dates[0], reference: "DRAFT-RECEIPT", input: { kind: "receipt", orderId: purchase,
      lines: [{ position: 0, quantity: "1" }] } })).toThrow("TRADE_FIELDS");
    run({ action: "trade-order-stage", id: purchase, version: 1, step: "confirm" });
    const a = trade("GRN-1", 1, { kind: "receipt", orderId: purchase, lines: [{ position: 0, quantity: "4" }] });
    const b = trade("GRN-2", 2, { kind: "receipt", orderId: purchase, lines: [{ position: 0, quantity: "6" }] });
    expect(tradeControls(state, dates[2])).toMatchObject({ grni: { expected: 50000, ledger: 50000, difference: 0 } });
    expect(commercialReport(state, dates[2]).payable).toBe(0);
    expect(() => trade("GRN-EXCESS", 2, { kind: "receipt", orderId: purchase, lines: [{ position: 0, quantity: "1" }] })).toThrow("TRADE_EXCESS");
    const receivedInvoice = trade("BILL", 3, { kind: "supplier-invoice", orderId: purchase, lines: [
      { fulfillmentId: a, position: 0, quantity: "4", unitPrice: "55", tax: "exclusive" },
      { fulfillmentId: b, position: 0, quantity: "6", tax: "exclusive" },
    ] });
    expect(tradeControls(state, dates[3])).toMatchObject({ grni: { expected: 0, ledger: 0, difference: 0 },
      findings: [{ rule: "price-variance", exposure: 0, evidence: "2000" }] });
    expect(() => trade("SECOND-BILL", 3, { kind: "supplier-invoice", orderId: purchase, lines: [{ fulfillmentId: a, position: 0, quantity: "1", tax: "exempt" }] })).toThrow("TRADE_MATCH");
    post(run({ action: "create", document: { kind: "payment", invoiceId: receivedInvoice, date: dates[4], reference: "PAID", amount: "572", treasury: "cash" } }));

    const sale = run({ action: "trade-order", side: "sale", reference: "SALE-01", partyId: customer, date: dates[5],
      lines: [{ itemId, warehouseId, quantity: "5", price: "100" }] });
    run({ action: "trade-order-stage", id: sale, version: 1, step: "confirm" });
    const delivery = trade("DEL-1", 6, { kind: "delivery", orderId: sale, lines: [{ position: 0, quantity: "3" }] });
    trade("DEL-2", 7, { kind: "delivery", orderId: sale, lines: [{ position: 0, quantity: "2" }] });
    expect(tradeControls(state, dates[7])).toMatchObject({ delivered: { expected: 25000, ledger: 25000, difference: 0 } });
    expect(inventoryReport(state, { ...filters, through: dates[7] })).toMatchObject({ units: 5000, value: 25000, cogs: 0, grossProfit: 0 });
    expect(() => trade("EARLY", 8, { kind: "customer-invoice", orderId: sale, lines: [{ fulfillmentId: delivery, position: 0, quantity: "3", tax: "exclusive" }] })).toThrow("TRADE_RECOGNITION");
    const customerInvoice = trade("INVOICE", 8, { kind: "customer-invoice", orderId: sale, recognition: "Synthetic customer acceptance recorded",
      lines: [{ fulfillmentId: delivery, position: 0, quantity: "3", tax: "exclusive" }] });
    expect(tradeControls(state, dates[8])).toMatchObject({ delivered: { expected: 10000, ledger: 10000, difference: 0 } });
    expect(inventoryReport(state, { ...filters, through: dates[8] })).toMatchObject({ cogs: 15000, grossProfit: 15000 });
    post(run({ action: "create", document: { kind: "receipt", invoiceId: customerInvoice, date: dates[9], reference: "COLLECTED", amount: "330", treasury: "cash" } }));
    const credit = trade("SALES-RETURN", 10, { kind: "customer-return", orderId: sale, invoiceId: customerInvoice, treasury: "cash",
      deferRefund: true, lines: [{ position: 0, quantity: "1" }] });
    expect(refundRemaining(commercialBook(state)!.documents.find(row => row.id === credit)!, postedCommercial(state))).toBe(11000);
    expect(() => post(run({ action: "create", document: { kind: "refund", refundSourceId: credit, date: dates[11], reference: "EXCESS-REFUND", amount: "111", treasury: "cash" } }))).toThrow("COMMERCIAL_REFUND");
    post(run({ action: "create", document: { kind: "refund", refundSourceId: credit, date: dates[11], reference: "REFUND", amount: "110", treasury: "cash" } }));
    trade("PURCHASE-RETURN", 12, { kind: "supplier-return", orderId: purchase, invoiceId: receivedInvoice, treasury: "cash",
      lines: [{ position: 1, quantity: "1" }] });
    const inventory = inventoryReport(state, { ...filters, through: dates[12] })!;
    expect(inventory).toMatchObject({ units: 5000, value: 25000, cogs: 10000, grossProfit: 10000, reconciliation: [{ difference: 0 }] });
    expect(inventoryFindings(state, dates[12])).toEqual([]);
    const commercial = commercialReport(state, dates[12]);
    expect(commercial).toMatchObject({ receivable: 0, payable: 0, receivableDifference: 0, payableDifference: 0, cash: -29700 });
    expect([...commercial.taxChecks, ...commercial.advanceChecks, ...commercial.refundChecks].every(row => row.difference === 0)).toBe(true);
    expect(tradeControls(state, dates[12])).toMatchObject({ grni: { difference: 0 }, delivered: { expected: 10000, difference: 0 } });
    expect(inventoryBook(state)?.events).toHaveLength(6);
    expect(state.journals.filter(row => row.status === "POSTED").every(row => row.lines.reduce((total, line) => total + line.debitMinor - line.creditMinor, 0) === 0)).toBe(true);
  });

  it("accepts a 100-line invoice and counts 1,000 distinct items in one session", () => {
    const { state, add, run, post, warehouseId, supplier } = fixtureV52();
    const items = Array.from({ length: 1000 }, (_, index) => add("Fixture " + index));
    post(run({ action: "stock-group", date: dates[1], reference: "BULK-BILL", document: { kind: "purchase", partyId: supplier, discount: "",
      rows: items.slice(0, 100).map(itemId => ({ itemId, warehouseId, quantity: "1", unitPrice: "10", discount: "" })) } }));
    post(run({ action: "stock-group", date: dates[2], reference: "WAREHOUSE-COUNT", document: { kind: "count", warehouseId, capturedCount: 100,
      rows: items.map((itemId, index) => ({ itemId, expected: index < 100 ? 1000 : 0, actual: index === 0 ? "2" : index < 100 ? "1" : "0", reason: "Synthetic count" })) } }));
    expect(inventoryBook(state)?.events).toHaveLength(1100);
    expect(inventoryReport(state, { ...filters, through: dates[2] })).toMatchObject({ units: 101000, value: 101000, reconciliation: [{ difference: 0 }] });
  });
});
