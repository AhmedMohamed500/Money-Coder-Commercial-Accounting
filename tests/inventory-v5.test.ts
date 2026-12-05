import { describe, expect, it } from "vitest";
import { commercialBook, commercialEntry, commercialReport, runCommercialAction } from "@/application/public-trial/commercial";
import type { CommercialAction } from "@/application/public-trial/commercial-types";
import { inventoryBook, type InventoryMethod, type ItemInput, type StockInput } from "@/application/public-trial/inventory";
import { inventoryFindings, inventoryReport } from "@/application/public-trial/inventory-reports";
import { createCompany, emptyTrial, selectCompany } from "@/application/public-trial/ledger";

const itemInput: ItemInput = { code: "", name: "Synthetic item", kind: "stock", sku: "ITEM-1", barcode: "123456", category: "Fixtures", brand: "",
  description: "", unit: "Piece", alternateUnit: "Pack", factor: "10", purchasePrice: "50", salesPrice: "100", minimum: "10", reorder: "20",
  inventoryAccountId: "", revenueAccountId: "", cogsAccountId: "", tax: "exempt" };
const dates = { first: "2026-01-01", second: "2026-01-02", third: "2026-01-03", fourth: "2026-01-04" };
const filters = { from: "", warehouse: "", item: "" };

function fixture(method: InventoryMethod, changes?: Partial<ItemInput>) {
  const state = emptyTrial();
  createCompany(state, { name: "Inventory Fixture", activity: "Synthetic", year: 2026, openingDate: dates.first, preset: true });
  const run = (action: CommercialAction) => runCommercialAction(state, action);
  run({ action: "initialize" });
  run({ action: "stock-setup", method });
  const itemId = run({ action: "stock-item", item: { ...itemInput, ...changes } });
  const warehouseId = run({ action: "stock-warehouse", code: "MAIN", name: "Main", location: "" });
  const destinationId = run({ action: "stock-warehouse", code: "OUT", name: "Second", location: "" });
  const supplier = run({ action: "add-party", kind: "supplier", name: "Synthetic supplier" });
  const customer = run({ action: "add-party", kind: "customer", name: "Synthetic customer" });
  const save = (reference: string, date: string, input: Partial<StockInput> & Pick<StockInput, "kind" | "quantity">) => {
    const payload = { ...input, itemId, warehouseId };
    if (["purchase", "sale", "sales-credit", "purchase-return"].includes(input.kind)) {
      return run({ action: "stock-invoice", reference, date, input: payload, partyId: input.kind === "purchase" ? supplier : customer });
    }
    return run({ action: "stock-order", reference, date, input: payload });
  };
  const step = (id: string, action: "submit" | "approve" | "post") => {
    const doc = commercialBook(state)!.documents.find(row => row.id === id);
    if (doc) return run({ action, id, version: commercialEntry(state, doc)!.revision });
    const order = inventoryBook(state)!.orders.find(row => row.id === id)!;
    return run({ action: "stock-transition", id, step: action, version: order.version });
  };
  const post = (id: string) => { for (const action of ["submit", "approve", "post"] as const) step(id, action); return id; };
  const report = (through = "2026-12-31") => inventoryReport(state, { ...filters, through })!;
  return { state, run, post, step, save, customer, supplier, itemId, warehouseId, destinationId, report };
}

describe("V5 inventory policy and accounting acceptance", () => {
  it.each([["average", 720000, 480000], ["fifo", 640000, 560000]] as const)(
    "reconciles the 200-unit acceptance scenario using %s", (method, cogs, value) => {
      const { state, save, post, report } = fixture(method);
      post(save("P-1", dates.first, { kind: "purchase", quantity: "100", unitPrice: "50" }));
      post(save("P-2", dates.second, { kind: "purchase", quantity: "100", unitPrice: "70" }));
      const sale = save("S-1", dates.third, { kind: "sale", quantity: "120", unitPrice: "100" });
      expect(report()).toMatchObject({ value: 1200000, units: 200000, cogs: 0 });
      post(sale);
      expect(report()).toMatchObject({ value, units: 80000, cogs, grossProfit: 1200000 - cogs, reconciliation: [{ value, ledger: value, difference: 0 }] });
      expect(report(dates.second)).toMatchObject({ value: 1200000, units: 200000, grossProfit: 0 });
      expect(commercialReport(state, dates.third)).toMatchObject({ receivable: 1200000, payable: 1200000, receivableDifference: 0, payableDifference: 0 });
      expect(inventoryFindings(state, dates.third)).toEqual([]);
      const saleDoc = commercialBook(state)!.documents.find(row => row.id === sale)!;
      const journal = commercialEntry(state, saleDoc)!;
      expect(journal.lines.reduce((total, line) => total + line.debitMinor - line.creditMinor, 0)).toBe(0);
      expect(journal.lines.some(line => line.debitMinor === cogs)).toBe(true);
    },
  );

  it("carries fractional FIFO quantities and cost through a warehouse transfer and records an approved physical count", () => {
    const { state, run, save, post, report, destinationId, itemId, warehouseId } = fixture("fifo");
    post(save("OPEN", dates.first, { kind: "opening", quantity: "1.5", alternate: true, unitPrice: "20", reason: "Synthetic opening" }));
    post(save("MOVE", dates.second, { kind: "transfer", quantity: "2.125", destinationId }));
    expect(report()).toMatchObject({ units: 15000, value: 30000, reconciliation: [{ difference: 0 }] });
    const warehouse = inventoryReport(state, { ...filters, warehouse: destinationId, through: dates.second })!;
    expect(warehouse.balances[0]).toMatchObject({ itemId, quantity: 2125, value: 4250 });
    const count = save("COUNT", dates.third, { kind: "count", quantity: "12", expected: 12875, reason: "Synthetic difference" });
    post(count);
    expect(report()).toMatchObject({ units: 14125, value: 28250, reconciliation: [{ difference: 0 }] });
    const zero = save("NO-DIFFERENCE", dates.fourth, { kind: "count", quantity: "12", expected: 12000, reason: "Verified count" });
    post(zero);
    expect(inventoryBook(state)?.events.at(-1)).toMatchObject({ movements: [], id: zero });
    expect(() => run({ action: "stock-active", id: warehouseId, target: "warehouse", active: false })).toThrow("STOCK_ACTIVE_BALANCE");
    expect(() => run({ action: "stock-setup", method: "average" })).toThrow("STOCK_POLICY_LOCKED");
  });

  it.each(["average", "fifo"] as const)("matches partial stock returns, tax and trade balances under %s", method => {
    const { state, run, save, post, report } = fixture(method, { tax: "exclusive" });
    run({ action: "tax", rate: "10" });
    const purchase = post(save("P-1", dates.first, { kind: "purchase", quantity: "10", unitPrice: "10", discount: "5", acquisition: "5", recoverable: false }));
    const sale = post(save("S-1", dates.second, { kind: "sale", quantity: "4", unitPrice: "20" }));
    expect(report()).toMatchObject({ units: 6000, value: 6600, cogs: 4400 });
    expect(() => run({ action: "create", document: { kind: "sales-credit", invoiceId: sale, date: dates.third, reference: "WRONG", amount: "1", treasury: "cash" } })).toThrow("STOCK_RETURN_REQUIRED");
    post(save("PS-RETURN", dates.third, { kind: "purchase-return", quantity: "1", originalId: purchase }));
    post(save("SALE-RETURN", dates.fourth, { kind: "sales-credit", quantity: "1.5", originalId: sale }));
    expect(report()).toMatchObject({ units: 6500, value: 7150, cogs: 2750, grossProfit: 2250, reconciliation: [{ difference: 0 }] });
    expect(commercialReport(state, dates.fourth)).toMatchObject({ receivable: 5500, payable: 9900, receivableDifference: 0, payableDifference: 0 });
    expect(() => save("EXCESS", dates.fourth, { kind: "sales-credit", quantity: "3", originalId: sale })).toThrow("STOCK_RETURN_EXCESS");
  });

  it("rejects concurrent-equivalent stale approvals, overselling and backdating without adding a movement", () => {
    const { state, save, post, step, report } = fixture("average");
    post(save("P-1", dates.first, { kind: "purchase", quantity: "10", unitPrice: "50" }));
    const first = save("S-1", dates.second, { kind: "sale", quantity: "7", unitPrice: "100" });
    const second = save("S-2", dates.second, { kind: "sale", quantity: "7", unitPrice: "100" });
    for (const doc of [first, second]) { step(doc, "submit"); step(doc, "approve"); }
    step(first, "post");
    expect(() => step(second, "post")).toThrow("STOCK_INSUFFICIENT");
    expect(() => step(first, "post")).toThrow("STATUS");
    expect(() => save("OLD", dates.first, { kind: "purchase", quantity: "1", unitPrice: "50" })).toThrow("STOCK_BACKDATE");
    expect(inventoryBook(state)?.events).toHaveLength(2);
    expect(report()).toMatchObject({ units: 3000, value: 15000, reconciliation: [{ difference: 0 }] });
  });

  it("keeps prior books compatible, filters by date, and rejects cross-company catalog references", () => {
    const { state, run, save, post, itemId, warehouseId, report } = fixture("average");
    const original = state.companyId;
    expect(() => run({ action: "stock-item", item: itemInput })).toThrow("STOCK_DUPLICATE_ITEM");
    const purchase = save("P-1", dates.second, { kind: "purchase", quantity: "1", unitPrice: "50" });
    state.financialPeriods[0].status = "CLOSED";
    expect(() => post(purchase)).toThrow("CLOSED");
    state.financialPeriods[0].status = "OPEN";
    post(purchase);
    const cloned = JSON.parse(JSON.stringify(state));
    expect(inventoryReport(cloned, { ...filters, through: dates.second })).toMatchObject({ units: 1000, value: 5000 });
    expect(report(dates.first).value).toBe(0);
    createCompany(state, { name: "Legacy fixture", activity: "Synthetic", year: 2026, openingDate: dates.first, preset: true });
    expect(inventoryBook(state)).toBeUndefined();
    run({ action: "initialize" });
    run({ action: "stock-setup", method: "fifo" });
    const supplier = run({ action: "add-party", kind: "supplier", name: "Synthetic alternative" });
    expect(() => run({ action: "stock-invoice", date: dates.second, reference: "CROSS", partyId: supplier,
      input: { kind: "purchase", itemId, warehouseId, quantity: "1", unitPrice: "50" } })).toThrow("STOCK_SCOPE");
    expect(report().value).toBe(0);
    selectCompany(state, original);
    expect(report().value).toBe(5000);
  });
});
