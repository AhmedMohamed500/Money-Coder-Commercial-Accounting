import { describe, expect, it } from "vitest";
import { advanceRemaining, commercialBook, commercialEntry, commercialReport, runCommercialAction } from "@/application/public-trial/commercial";
import type { CommercialAction } from "@/application/public-trial/commercial-types";
import { applyBridge, reviewBridge } from "@/application/public-trial/excel-bridge";
import { inventoryBook, type InventoryMethod, type ItemInput } from "@/application/public-trial/inventory";
import { inventoryFindings, inventoryReport } from "@/application/public-trial/inventory-reports";
import { createCompany, emptyTrial } from "@/application/public-trial/ledger";
import { readCsv, spreadsheetTemplate } from "@/application/public-trial/spreadsheet";
import { unzipSync } from "fflate";

export function catalogItem(name: string, kind: ItemInput["kind"] = "stock"): ItemInput {
  return { name, kind, code: "", sku: "", barcode: "", category: "Fixtures", brand: "", description: "", unit: "Unit",
    alternateUnit: "", factor: "", purchasePrice: "20", salesPrice: "40", minimum: "", reorder: "",
    inventoryAccountId: "", revenueAccountId: "", cogsAccountId: "", tax: "exempt" };
}
function fixture(method: InventoryMethod) {
  const state = emptyTrial();
  createCompany(state, { name: "V51", activity: "Synthetic", year: 2026, openingDate: "2026-01-01", preset: true });
  const run = (command: CommercialAction) => runCommercialAction(state, command);
  run({ action: "initialize" });
  run({ action: "stock-setup", method });
  const a = run({ action: "stock-item", item: catalogItem("Stock A") });
  const b = run({ action: "stock-item", item: catalogItem("Stock B") });
  const service = run({ action: "stock-item", item: catalogItem("Service", "service") });
  const first = run({ action: "stock-warehouse", code: "MAIN", name: "Main", location: "" });
  const second = run({ action: "stock-warehouse", code: "BRANCH", name: "Branch", location: "" });
  const supplier = run({ action: "add-party", kind: "supplier", name: "Demo supplier" });
  const customer = run({ action: "add-party", kind: "customer", name: "Demo customer" });
  const post = (id: string) => {
    const doc = commercialBook(state)!.documents.find(row => row.id === id);
    if (!doc) {
      for (const step of ["submit", "approve", "post"] as const) {
        const order = inventoryBook(state)!.orders.find(row => row.id === id)!;
        run({ action: "stock-transition", id, step, version: order.version });
      }
    } else {
      const entry = commercialEntry(state, doc)!;
      for (const action of ["submit", "approve", "post"] as const) run({ action, id, version: entry.revision });
    }
    return id;
  };
  const row = (itemId: string, quantity: string, unitPrice: string, warehouseId?: string) => ({ itemId, warehouseId, quantity, unitPrice, discount: "" });
  const purchase = (reference: string, date: string, rows: ReturnType<typeof row>[]) =>
    post(run({ action: "stock-group", reference, date, document: { kind: "purchase", partyId: supplier, rows, discount: "" } }));
  return { state, run, post, purchase, row, a, b, service, first, second, supplier, customer };
}

describe("V5.1 inventory and Excel Bridge", () => {
  it.each([["average", 80000, 60000], ["fifo", 72000, 68000]] as const)(
    "posts mixed lines in multiple warehouses with the company %s costing policy", (method, cost, stock) => {
      const { state, a, b, service, first, second, customer, row, run, post, purchase } = fixture(method);
      purchase("P1", "2026-01-01", [row(a, "10", "50", first), row(b, "10", "20", second)]);
      purchase("P2", "2026-01-02", [row(a, "10", "70", first)]);
      const retail = { kind: "sale", partyId: customer, rows: [row(a, "12", "100", first), row(b, "4", "40", second), row(service, "1", "100")], discount: "" } as const;
      const id = post(run({ action: "stock-group", reference: "SALE", date: "2026-01-03", document: { ...retail, rows: [...retail.rows] } }));
      const summary = inventoryReport(state, { from: "", through: "2026-01-03", item: "", warehouse: "" })!;
      expect(summary).toMatchObject({ value: stock, cogs: cost, reconciliation: [{ difference: 0 }] });
      expect(commercialReport(state, "2026-01-03")).toMatchObject({ receivable: 146000, payable: 140000, receivableDifference: 0, payableDifference: 0 });
      expect(inventoryFindings(state, "2026-01-03")).toEqual([]);
      const before = inventoryBook(state)!.events.length;
      expect(() => run({ action: "stock-group", reference: "OVERSELL", date: "2026-01-04", document: {
        ...retail, rows: [row(b, "3", "50", second), row(b, "4", "50", second)],
      } })).toThrow("STOCK_INSUFFICIENT");
      expect(inventoryBook(state)!.events).toHaveLength(before);
      const returned = post(run({ action: "stock-group", date: "2026-01-04", reference: "R1", document: {
        kind: "sales-credit", originalId: id, treasury: "cash", rows: [{ position: 0, quantity: "2" }, { position: 2, quantity: "0.5" }],
      } }));
      expect(commercialBook(state)!.documents.find(doc => doc.id === returned)).toMatchObject({ netMinor: 25000, appliedMinor: 25000 });
      expect(() => run({ action: "stock-group", date: "2026-01-04", reference: "R2", document: {
        kind: "sales-credit", originalId: id, treasury: "cash", rows: [{ position: 0, quantity: "11" }],
      } })).toThrow("STOCK_RETURN_EXCESS");
    },
  );
  it("rejects a stale count and posts the full adjusted count after a new capture", () => {
    const { state, a, b, first, row, purchase, run, post } = fixture("average");
    purchase("P1", "2026-01-01", [row(a, "10", "20", first), row(b, "10", "20", first)]);
    const count = { kind: "count", warehouseId: first, capturedCount: 2, rows: [
      { itemId: a, actual: "8", expected: 10000, reason: "Counted" }, { itemId: b, actual: "10", expected: 10000, reason: "Confirmed" },
    ] } as const;
    const doc = run({ action: "stock-group", date: "2026-01-03", reference: "C1", document: { ...count, rows: [...count.rows] } });
    purchase("P2", "2026-01-02", [row(a, "1", "20", first)]);
    expect(() => post(doc)).toThrow("STOCK_COUNT_CHANGED");
    post(run({ action: "stock-group", date: "2026-01-03", reference: "C2", document: { ...count, capturedCount: 3,
      rows: [{ ...count.rows[0], expected: 11000 }, count.rows[1]] } }));
    expect(inventoryReport(state, { from: "", through: "2026-01-03", warehouse: "", item: "" })).toMatchObject({ units: 18000, value: 36000, reconciliation: [{ difference: 0 }] });
  });
  it("requires reversing an advance allocation before reversing the advance itself", () => {
    const { state, customer, run, post } = fixture("fifo");
    const sale = post(run({ action: "create", document: { kind: "sale", partyId: customer, dueDate: "", date: "2026-01-01",
      reference: "S1", treatment: "exempt", lines: [{ description: "Service", units: 1, unitPrice: "100" }] } }));
    const advance = post(run({ action: "create", document: { kind: "customer-advance", partyId: customer, date: "2026-01-01", reference: "A1", amount: "30", treasury: "cash" } }));
    const applied = post(run({ action: "create", document: { kind: "apply-advance", date: "2026-01-02", reference: "A2", advanceId: advance, allocations: [{ invoiceId: sale, amount: "20" }] } }));
    const reverse = (id: string, reference: string) => post(run({ action: "create", document: { kind: "reversal", date: "2026-01-03", reference, reversalOfId: id } }));
    expect(() => reverse(advance, "INVALID")).toThrow("COMMERCIAL_REVERSAL");
    reverse(applied, "R1");
    reverse(advance, "R2");
    const report = commercialReport(state, "2026-01-03");
    expect(advanceRemaining(commercialBook(state)!.documents.find(row => row.id === advance)!, report.posted)).toBe(0);
    expect(report).toMatchObject({ receivable: 10000, receivableDifference: 0, advanceChecks: [{ difference: 0 }, { difference: 0 }] });
  });
  it("validates a dry run, commits atomically and rejects a repeated file in the company", () => {
    const { state } = fixture("average");
    const batch = { fingerprint: "a".repeat(64), template: "accounts" as const,
      records: [{ code: "810", name: "Fixture revenue", class: "REVENUE" }, { code: "invalid space", name: "Wrong Code", class: "ASSET" }] };
    const snapshot = structuredClone(state);
    expect(reviewBridge(state, batch).errors).toEqual([{ row: 3, code: "ACCOUNT_FIELDS" }]);
    expect(() => applyBridge(state, batch)).toThrow("BRIDGE_VALIDATION");
    expect(state).toEqual(snapshot);
    const valid = { ...batch, records: [batch.records[0]] };
    applyBridge(state, valid);
    expect(state.accounts.find(row => row.code === "810")).toBeDefined();
    expect(() => applyBridge(state, valid)).toThrow("BRIDGE_DUPLICATE");
    const imbalance = { fingerprint: "b".repeat(64), template: "opening-trial" as const,
      records: [{ accountCode: "100", debit: "100", credit: "" }, { accountCode: "300", debit: "", credit: "99" }] };
    expect(reviewBridge(state, imbalance).errors).toEqual([{ row: 2, code: "BALANCE" }]);
    const correct = { ...imbalance, records: [imbalance.records[0], { ...imbalance.records[1], credit: "100" }] };
    applyBridge(state, correct);
    expect(state.journals.at(-1)).toMatchObject({ status: "DRAFT", source: "OPENING" });
  });
  it("parses quoted CSV and writes a named one-sheet XLSX template", () => {
    expect(readCsv('code,name\r\nA,"Test, ""quoted"""\r\n')).toEqual([["code", "name"], ["A", 'Test, "quoted"']]);
    expect(() => readCsv('code,name\r\nA,"unterminated')).toThrow("BRIDGE_FILE");
    const xlsx = unzipSync(spreadsheetTemplate(["code", "name"], "Money Coder Import"));
    expect(new TextDecoder().decode(xlsx["xl/worksheets/sheet1.xml"])).toContain('<t>name</t>');
  });
});
