import { commercialBook, runCommercialAction } from "./commercial";
import { inventoryBatchAdder, inventoryBook, type ItemInput } from "./inventory";
import { activeCompany, classes, normal, parseAmount, saveAccount, saveDraft, transition, TrialError, type Trial } from "./ledger";
import { activeLimits } from "./operation-limits";

export const templates = {
  accounts: ["code", "name", "class"],
  customers: ["name"], suppliers: ["name"],
  products: ["code", "sku", "barcode", "name", "kind", "category", "brand", "unit", "alternateUnit", "factor", "purchasePrice", "salesPrice", "minimum", "reorder", "tax"],
  warehouses: ["code", "name", "location"],
  "opening-stock": ["reference", "itemCode", "warehouseCode", "quantity", "unitCost", "reason"],
  "customer-opening": ["reference", "partyName", "amount", "dueDate"],
  "supplier-opening": ["reference", "partyName", "amount", "dueDate"],
  "opening-trial": ["accountCode", "debit", "credit"],
  "historical-journals": ["reference", "date", "memo", "accountCode", "debit", "credit"],
} as const;
export type BridgeTemplate = keyof typeof templates;
export type BridgeImport = { fingerprint: string; template: BridgeTemplate; records: Record<string, string>[] };
export type BridgeHistory = { fingerprint: string; template: BridgeTemplate; count: number; debit: number; credit: number; at: string };
const error = (message: string): never => { throw new TrialError(message); };

export function reviewBridge(original: Trial, batch: BridgeImport) {
  const state = structuredClone(original);
  const errors: { row: number; code: string }[] = [];
  const company = activeCompany(state) ?? error("COMPANY");
  const history = (state.bridge ??= {})[company.id] ??= [];
  if (!/^[a-f0-9]{64}$/.test(batch.fingerprint) || !batch.records.length || batch.records.length > activeLimits(inventoryBook(state)?.limits).importRows) error("BRIDGE_FILE");
  if (history.some(row => row.fingerprint === batch.fingerprint)) error("BRIDGE_DUPLICATE");
  if (history.length >= 50) error("LIMIT");
  const account = (code: string) => state.accounts.find(row => row.organizationId === company.id && row.active && row.postingAllowed &&
    row.code === code.trim().toUpperCase())?.id ?? error("ACCOUNT");
  const pending = new Map<string, { date: string; memo: string; rows: { row: number; accountId: string; debit: string; credit: string }[] }>();
  const opening = batch.template === "opening-trial";
  const stockKeys = new Set<string>();
  let addProduct: ReturnType<typeof inventoryBatchAdder> | undefined;
  let debit = 0, credit = 0;
  for (const [index, record] of batch.records.entries()) {
    const row = index + 2;
    try {
      const field = (name: string) => (record[name] ?? "").trim();
      if (Object.values(record).some(value => /^[=+@\t\r]/.test(value.trim()))) error("BRIDGE_FILE");
      switch (batch.template) {
        case "accounts": {
          const kind = classes.find(item => item === field("class").toUpperCase()) ?? error("ACCOUNT_FIELDS");
          saveAccount(state, { code: field("code"), name: field("name"), type: kind, normalBalance: normal[kind], active: true, postable: true });
          break;
        }
        case "customers":
        case "suppliers":
          runCommercialAction(state, { action: "add-party", kind: batch.template === "customers" ? "customer" : "supplier", name: field("name") });
          break;
        case "warehouses":
          runCommercialAction(state, { action: "stock-warehouse", code: field("code"), name: field("name"), location: field("location") });
          break;
        case "products": {
          const kind = field("kind"), tax = field("tax");
          if (kind !== "stock" && kind !== "non-stock" && kind !== "service") throw new TrialError("STOCK_FIELDS");
          if (tax !== "exempt" && tax !== "inclusive" && tax !== "exclusive") throw new TrialError("STOCK_FIELDS");
          const item: ItemInput = { kind, tax, code: field("code"), name: field("name"), sku: field("sku"), barcode: field("barcode"),
            category: field("category"), brand: field("brand"), description: "", unit: field("unit"), alternateUnit: field("alternateUnit"), factor: field("factor"),
            purchasePrice: field("purchasePrice"), salesPrice: field("salesPrice"), minimum: field("minimum"), reorder: field("reorder"),
            inventoryAccountId: "", revenueAccountId: "", cogsAccountId: "" };
          if (!item.code) error("STOCK_FIELDS");
          addProduct ??= inventoryBatchAdder(state, commercialBook(state)?.accounts.sales ?? "");
          addProduct(item);
          break;
        }
        case "opening-stock": {
          const book = inventoryBook(state) ?? error("STOCK_SETUP");
          const item = book.items.find(item => item.code === field("itemCode").toUpperCase()) ?? error("STOCK_SCOPE");
          const warehouse = book.warehouses.find(row => row.code === field("warehouseCode").toUpperCase()) ?? error("STOCK_SCOPE");
          const key = item.id + ":" + warehouse.id;
          if (stockKeys.has(key) || commercialBook(state)?.documents.some(doc => doc.stock?.input.kind === "opening" &&
            doc.stock.input.itemId === item.id && doc.stock.input.warehouseId === warehouse.id)) error("BRIDGE_DUPLICATE");
          stockKeys.add(key);
          runCommercialAction(state, { action: "stock-order", reference: field("reference"), date: company.openingDate,
            input: { kind: "opening", itemId: item.id, warehouseId: warehouse.id, quantity: field("quantity"), unitPrice: field("unitCost"), reason: field("reason") } });
          break;
        }
        case "customer-opening":
        case "supplier-opening": {
          const book = commercialBook(state) ?? error("COMMERCIAL_SETUP");
          const customer = batch.template === "customer-opening";
          const kind = customer ? "opening-receivable" : "opening-payable";
          const party = book.parties.find(party => party.kind === (customer ? "customer" : "supplier") &&
            party.name.toLowerCase() === field("partyName").toLowerCase()) ?? error("COMMERCIAL_TARGET");
          if (book.documents.some(doc => doc.kind === kind && doc.partyId === party.id)) error("BRIDGE_DUPLICATE");
          runCommercialAction(state, { action: "create", document: { kind, partyId: party.id, date: company.openingDate,
            reference: field("reference"), amount: field("amount"), dueDate: field("dueDate") } });
          break;
        }
        case "opening-trial":
        case "historical-journals": {
          const reference = opening ? "BRIDGE-OPENING" : field("reference");
          const date = opening ? company.openingDate : field("date");
          const memo = opening ? "Excel bridge opening trial balance" : field("memo");
          const accountId = account(field("accountCode"));
          // Dedicated subledgers own their opening balances and the related clearing accounts.
          const commercial = commercialBook(state)?.accounts, stock = inventoryBook(state);
          const controlled = [commercial?.receivable, commercial?.payable, commercial?.customerAdvance, commercial?.supplierAdvance,
            stock?.accounts.stock, ...(stock?.items.map(item => item.inventoryAccountId) ?? [])];
          if (controlled.includes(accountId)) error("BRIDGE_CONTROL_ACCOUNT");
          const group = pending.get(reference) ?? { date, memo, rows: [] };
          if (group.date !== date || group.memo !== memo) error("REFERENCE");
          const debitValue = field("debit"), creditValue = field("credit");
          const debitMinor = parseAmount(debitValue), creditMinor = parseAmount(creditValue);
          if ((debitMinor > 0) === (creditMinor > 0)) error("LINE");
          debit += debitMinor; credit += creditMinor;
          group.rows.push({ row, accountId, debit: debitValue, credit: creditValue });
          pending.set(reference, group);
          break;
        }
      }
    } catch (cause) { errors.push({ row, code: cause instanceof TrialError ? cause.message : "BRIDGE_FILE" }); }
  }
  for (const [reference, group] of pending) {
    try {
      const draft = saveDraft(state, { source: opening ? "OPENING" : "MANUAL", reference, date: group.date, memo: group.memo, lines: group.rows });
      // Validate the same control that will be used on review, leaving the real batch in draft.
      const test = structuredClone(state);
      transition(test, draft.id, "submit");
    } catch (cause) { errors.push({ row: group.rows[0].row, code: cause instanceof TrialError ? cause.message : "BRIDGE_FILE" }); }
  }
  const existing = new Set(original.journals.map(row => row.id));
  const drafts = state.journals.filter(row => !existing.has(row.id));
  if (!pending.size) {
    debit = drafts.reduce((total, row) => total + row.lines.reduce((amount, line) => amount + line.debitMinor, 0), 0);
    credit = drafts.reduce((total, row) => total + row.lines.reduce((amount, line) => amount + line.creditMinor, 0), 0);
  }
  return { state, errors, count: batch.records.length, drafts: drafts.length, debit, credit };
}

export function applyBridge(state: Trial, batch: BridgeImport) {
  const report = reviewBridge(state, batch);
  if (report.errors.length) error("BRIDGE_VALIDATION");
  report.state.bridge![state.companyId].push({ fingerprint: batch.fingerprint, template: batch.template,
    count: report.count, debit: report.debit, credit: report.credit, at: new Date().toISOString() });
  Object.assign(state, report.state);
}
