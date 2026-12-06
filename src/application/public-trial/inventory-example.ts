import { commercialBook, commercialEntry, runCommercialAction } from "./commercial";
import { createCompany, type Trial } from "./ledger";
import type { InventoryMethod } from "./inventory";

export function createInventoryExample(state: Trial, method: InventoryMethod) {
  const variant = method === "fifo" ? "FIFO" : "Weighted Average";
  createCompany(state, { name: "شركة مخزون افتراضية / " + variant, activity: "Synthetic inventory", year: 2026, openingDate: "2026-01-01", preset: true });
  runCommercialAction(state, { action: "initialize" });
  runCommercialAction(state, { action: "stock-setup", method });
  const itemId = runCommercialAction(state, { action: "stock-item", item: { code: "SAMPLE-01", name: "وحدة تجريبية / Sample unit", sku: "S-01", barcode: "", category: "Sample",
    kind: "stock", unit: "Unit", alternateUnit: "Case", factor: "10", brand: "", description: "", minimum: "15", reorder: "20", purchasePrice: "50", salesPrice: "100",
    inventoryAccountId: "", revenueAccountId: "", cogsAccountId: "", tax: "exempt" } });
  const warehouseId = runCommercialAction(state, { action: "stock-warehouse", code: "MAIN", name: "المستودع الرئيسي / Main warehouse", location: "" });
  const branchWarehouseId = runCommercialAction(state, { action: "stock-warehouse", code: "SUB", name: "مستودع الفرع / Branch warehouse", location: "" });
  const supplier = runCommercialAction(state, { action: "add-party", kind: "supplier", name: "مورد افتراضي / Sample supplier" });
  const customer = runCommercialAction(state, { action: "add-party", kind: "customer", name: "عميل افتراضي / Sample customer" });
  const documents = [
    { kind: "purchase", reference: "DEMO-P01", date: "2026-01-01", quantity: "100", unitPrice: "50", partyId: supplier },
    { kind: "purchase", reference: "DEMO-P02", date: "2026-01-02", quantity: "100", unitPrice: "70", partyId: supplier },
    { kind: "sale", reference: "DEMO-S01", date: "2026-01-03", quantity: "120", unitPrice: "100", partyId: customer },
  ] as const;
  for (const row of documents) {
    const { kind, reference, date, quantity, unitPrice, partyId } = row;
    const id = runCommercialAction(state, { action: "stock-invoice", date, reference, partyId, input: { kind, itemId, warehouseId, quantity, unitPrice } });
    const document = commercialBook(state)!.documents.find(item => item.id === id)!;
    const journal = commercialEntry(state, document)!;
    for (const action of ["submit", "approve", "post"] as const) runCommercialAction(state, { action, id, version: journal.revision });
  }
  return { itemId, warehouseId, branchWarehouseId, supplier, customer };
}
