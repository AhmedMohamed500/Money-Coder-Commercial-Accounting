import { assertOpenPeriod, isLedgerEntry } from "@/application/accounting/rules";
import { activeCompany, normal, parseAmount, saveAccount, TrialError, type Trial } from "./ledger";
import type { AccountClass } from "@/domain/accounting/types";
import type { TaxTreatment } from "./commercial-types";
import type { GroupPlan } from "./inventory-group";
import type { TradeOrder } from "./trade-operations";
import { operationLimits, type WorkloadLimits } from "./operation-limits";

export const inventoryMethods = ["average", "fifo"] as const;
export const inventoryKinds = ["purchase", "sale", "sales-credit", "purchase-return", "opening", "transfer", "count", "damage", "write-off"] as const;
export type InventoryMethod = typeof inventoryMethods[number];
export type InventoryKind = typeof inventoryKinds[number];
export const stockScale = 1000;
const maxMinor = 10_000_000_000;
const maxQuantity = 1_000_000_000;
export const stockError = (code: string): never => { throw new TrialError(code); };
export type ItemInput = {
  code: string; sku: string; barcode: string; name: string; category: string; brand: string; description: string;
  kind: "stock" | "non-stock" | "service"; unit: string; alternateUnit: string; factor: string;
  purchasePrice: string; salesPrice: string; minimum: string; reorder: string;
  inventoryAccountId: string; revenueAccountId: string; cogsAccountId: string; tax: TaxTreatment;
};
export type InventoryItem = Omit<ItemInput, "factor" | "purchasePrice" | "salesPrice" | "minimum" | "reorder"> & {
  id: string; factor: number; purchaseMinor: number; salesMinor: number; minimum: number; reorder: number; active: boolean;
};
export type Warehouse = { id: string; code: string; name: string; location: string; active: boolean };
export const stockGrants = ["view", "cost", "create", "receive", "issue", "count", "transfer", "review"] as const;
export type TrialStockGrant = typeof stockGrants[number];
export type StockInput = {
  kind: InventoryKind; itemId: string; warehouseId: string; quantity: string; alternate?: boolean;
  destinationId?: string; originalId?: string; unitPrice?: string; discount?: string; acquisition?: string;
  recoverable?: boolean; expected?: number; reason?: string;
};
export type StockLine = { accountId: string; debitMinor: number; creditMinor: number };
type LotPart = { origin: string; quantity: number; value: number };
export type Movement = {
  itemId: string; warehouseId: string; quantity: number; value: number; parts: LotPart[];
};
export type StockPlan = {
  input: StockInput; date: string; reference: string; movements: Movement[];
  effects: StockLine[]; cost: number; net: number; tax: number; revenue: number; sourceCost?: number;
  fulfillment?: "receipt" | "delivery";
};
export type StockEvent = StockPlan & { id: string; postedAt: string; journalId?: string; originalId?: string; groupId?: string };
export type QuantityOrder = { id: string; plan: StockPlan; group?: GroupPlan; status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "POSTED"; version: number };
export type InventoryBook = {
  version: 1; method: InventoryMethod; items: InventoryItem[]; warehouses: Warehouse[];
  accounts: { stock: string; cogs: string; adjustment: string; variance: string; opening: string };
  events: StockEvent[]; orders: QuantityOrder[];
  scopedUsers?: Record<string, Record<string, TrialStockGrant[]>>;
  tradeAccounts?: { grni: string; delivered: string; priceVariance: string };
  tradeOrders?: TradeOrder[];
  limits?: WorkloadLimits;
};
export type StockCommand =
  | { action: "stock-limits"; limits: WorkloadLimits }
  | { action: "stock-access"; userId: string; warehouseId: string; grants: TrialStockGrant[] }
  | { action: "stock-setup"; method: InventoryMethod }
  | { action: "stock-item"; item: ItemInput }
  | { action: "stock-warehouse"; code: string; name: string; location: string }
  | { action: "stock-active"; target: "item" | "warehouse"; id: string; active: boolean }
  | { action: "stock-order"; input: StockInput; date: string; reference: string }
  | { action: "stock-transition"; id: string; version: number; step: "submit" | "approve" | "return" | "post" };

export const inventoryBook = (state: Trial) => state.inventory?.[state.companyId];
export function requireInventory(state: Trial): InventoryBook {
  return inventoryBook(state) ?? stockError("STOCK_SETUP");
}

export function setWorkloadLimits(state: Trial, limits: WorkloadLimits) {
  for (const key of ["invoice", "count", "importRows"] as const) {
    if (!Number.isSafeInteger(limits[key]) || limits[key] < 1 || limits[key] > operationLimits[key]) stockError("STOCK_RANGE");
  }
  requireInventory(state).limits = { ...limits };
}

function text(value: string, max: number, required = false) {
  const trimmed = value.trim();
  if (trimmed.length > max || (required && !trimmed)) stockError("STOCK_FIELDS");
  return trimmed;
}

export function quantityOf(value: string, allowZero = false) {
  const normalized = value.trim().replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776)).replace("٫", ".");
  if (!/^\d{1,7}(?:\.\d{1,3})?$/.test(normalized)) stockError("STOCK_QUANTITY");
  const [whole, fractional = ""] = normalized.split(".");
  const valueInBase = Number(whole) * stockScale + Number(fractional.padEnd(3, "0"));
  if ((!allowZero && !valueInBase) || valueInBase > maxQuantity) stockError("STOCK_QUANTITY");
  return valueInBase;
}

export function ratio(amount: number, numerator: number, denominator: number) {
  if (!denominator) return 0;
  const top = BigInt(amount) * BigInt(numerator);
  return Number((top * BigInt(2) + BigInt(denominator)) / (BigInt(denominator) * BigInt(2)));
}

function account(state: Trial, id: string, type: AccountClass) {
  const found = state.accounts.find(item => item.id === id && item.organizationId === state.companyId);
  if (!found?.active || !found.postingAllowed || found.type !== type || found.normalBalance !== normal[type]) stockError("STOCK_ACCOUNT");
  return id;
}

export function setupInventory(state: Trial, method: InventoryMethod) {
  if (!inventoryMethods.includes(method)) stockError("STOCK_FIELDS");
  const existing = inventoryBook(state);
  if (existing) {
    if (existing.method !== method && (existing.events.length || existing.orders.some(order => order.status !== "DRAFT"))) stockError("STOCK_POLICY_LOCKED");
    existing.method = method;
    return;
  }
  const setup = (code: string, name: string, type: AccountClass) => {
    // A new subledger must never silently appropriate an account that already carries a balance.
    let available = code;
    for (let suffix = 2; state.accounts.some(item => item.organizationId === state.companyId && item.code === available); suffix++) available = code + "-" + suffix;
    return saveAccount(state, { code: available, name, type, normalBalance: normal[type], active: true, postable: true }).id;
  };
  const accounts = {
    stock: setup("INV-130", "المخزون / Inventory", "ASSET"),
    cogs: setup("INV-510", "تكلفة البضاعة المباعة / Cost of goods sold", "EXPENSE"),
    adjustment: setup("INV-520", "فروق المخزون / Inventory adjustments", "EXPENSE"),
    variance: setup("INV-521", "فروق مردودات المشتريات / Purchase return variance", "EXPENSE"),
    opening: setup("INV-310", "مقابل المخزون الافتتاحي / Opening inventory equity", "EQUITY"),
  };
  (state.inventory ??= {})[state.companyId] = { version: 1, method, accounts, items: [], warehouses: [], events: [], orders: [] };
}

type CatalogIndex = {
  codes: Set<string>; skus: Set<string>; barcodes: Set<string>;
};

export function inventoryBatchAdder(state: Trial, revenueId: string) {
  const { items } = requireInventory(state);
  const index: CatalogIndex = {
    codes: new Set(items.map(item => item.code)),
    skus: new Set(items.map(item => item.sku.toUpperCase())),
    barcodes: new Set(items.map(item => item.barcode)),
  };
  return (input: ItemInput) => addInventoryItem(state, input, revenueId, index);
}

export function addInventoryItem(state: Trial, input: ItemInput, defaultRevenueId: string, index?: CatalogIndex) {
  const book = requireInventory(state);
  const hasCode = (code: string) => index?.codes.has(code) ?? book.items.some(item => item.code === code);
  let code = text(input.code, 24).toUpperCase();
  if (!code) {
    let sequence = book.items.length + 1;
    do { code = "IT-" + String(sequence++).padStart(4, "0"); } while (hasCode(code));
  }
  const sku = text(input.sku, 48), barcode = text(input.barcode, 48);
  const skuKey = sku.toUpperCase();
  const duplicateSku = sku && (index?.skus.has(skuKey) ?? book.items.some(item => item.sku.toUpperCase() === skuKey));
  const duplicateBarcode = barcode && (index?.barcodes.has(barcode) ?? book.items.some(item => item.barcode === barcode));
  if (!/^[A-Z0-9][A-Z0-9-]{0,23}$/.test(code) || hasCode(code) || duplicateSku || duplicateBarcode) stockError("STOCK_DUPLICATE_ITEM");
  if (book.items.length >= operationLimits.catalog || !["stock", "non-stock", "service"].includes(input.kind) ||
    !["exclusive", "inclusive", "exempt"].includes(input.tax)) stockError("STOCK_FIELDS");
  const alternateUnit = text(input.alternateUnit, 24);
  const unit = text(input.unit, 24, true);
  if (alternateUnit && alternateUnit === unit) stockError("STOCK_FIELDS");
  const inventoryAccountId = account(state, input.inventoryAccountId || book.accounts.stock, "ASSET");
  const revenueAccountId = account(state, input.revenueAccountId || defaultRevenueId, "REVENUE");
  const cogsAccountId = account(state, input.cogsAccountId || book.accounts.cogs, "EXPENSE");
  const commercialAccounts = state.commercial?.[state.companyId]?.accounts;
  if (commercialAccounts && Object.values(commercialAccounts).includes(inventoryAccountId)) stockError("STOCK_ACCOUNT");
  if (inventoryAccountId !== book.accounts.stock && state.journals.some(entry => entry.organizationId === state.companyId
    && isLedgerEntry(entry) && entry.lines.some(line => line.accountId === inventoryAccountId))
    && !book.items.some(item => item.inventoryAccountId === inventoryAccountId)) stockError("STOCK_ACCOUNT_IN_USE");
  const minimum = quantityOf(input.minimum || "0", true), reorder = quantityOf(input.reorder || "0", true);
  if (reorder < minimum) stockError("STOCK_REORDER");
  const item: InventoryItem = { id: crypto.randomUUID(), code, sku, barcode, name: text(input.name, 100, true), category: text(input.category, 64),
    brand: text(input.brand, 64), description: text(input.description, 240), kind: input.kind, unit, alternateUnit,
    factor: alternateUnit ? quantityOf(input.factor) : stockScale, purchaseMinor: parseAmount(input.purchasePrice),
    salesMinor: parseAmount(input.salesPrice), minimum, reorder, inventoryAccountId, revenueAccountId, cogsAccountId, tax: input.tax, active: true };
  book.items.push(item);
  index?.codes.add(code);
  index?.skus.add(skuKey);
  index?.barcodes.add(barcode);
  return item.id;
}

export function addWarehouse(state: Trial, code: string, name: string, location: string) {
  const book = requireInventory(state), normalized = text(code, 24, true).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{0,23}$/.test(normalized) || book.warehouses.length >= 24) stockError("STOCK_FIELDS");
  if (book.warehouses.some(item => item.code === normalized)) stockError("STOCK_DUPLICATE_WAREHOUSE");
  const id = crypto.randomUUID();
  book.warehouses.push({ id, code: normalized, name: text(name, 100, true), location: text(location, 120), active: true });
  return id;
}

export function stockLocation(state: Trial, target: "item" | "warehouse", id: string, active: boolean) {
  const book = requireInventory(state);
  const record = (target === "item" ? book.items : book.warehouses).find(item => item.id === id) ?? stockError("STOCK_SCOPE");
  if (!active && stockBalances(book).some(row => (target === "item" ? row.itemId : row.warehouseId) === id && row.quantity > 0)) stockError("STOCK_ACTIVE_BALANCE");
  record.active = active;
}

type Balance = { itemId: string; warehouseId: string; quantity: number; value: number; lots: LotPart[] };
export function stockBalances(book: InventoryBook, through = "2099-12-31") {
  const rows = new Map<string, Balance>();
  for (const event of book.events) {
    if (event.date > through) continue;
    for (const movement of event.movements) {
      const key = movement.itemId + ":" + movement.warehouseId;
      let row = rows.get(key);
      if (!row) {
        row = { itemId: movement.itemId, warehouseId: movement.warehouseId, quantity: 0, value: 0, lots: [] };
        rows.set(key, row);
      }
      row.quantity += movement.quantity;
      row.value += movement.value;
      if (book.method !== "fifo") continue;
      for (const part of movement.parts) {
        if (part.quantity > 0) row.lots.push({ ...part });
        else {
          // Entries can leave a warehouse and later return. Consume the oldest matching receipt fragments.
          const candidates = row.lots.filter(lot => lot.origin === part.origin && lot.quantity > 0);
          const lot = candidates[0] ?? stockError("STOCK_LAYER");
          if (lot.quantity < -part.quantity || lot.value < -part.value) stockError("STOCK_LAYER");
          lot.quantity += part.quantity;
          lot.value += part.value;
        }
      }
    }
  }
  return [...rows.values()];
}

function consume(book: InventoryBook, row: Balance | undefined, quantity: number, origin?: string) {
  if (!row || quantity > row.quantity) return stockError("STOCK_INSUFFICIENT");
  if (book.method === "average") return { value: ratio(row.value, quantity, row.quantity), parts: [] };
  let remaining = quantity;
  const parts: LotPart[] = [];
  for (const lot of row.lots) {
    if (origin && origin !== lot.origin) continue;
    const take = Math.min(remaining, lot.quantity);
    if (take) parts.push({ origin: lot.origin, quantity: take, value: ratio(lot.value, take, lot.quantity) });
    remaining -= take;
    if (!remaining) break;
  }
  if (remaining) stockError("STOCK_ORIGINAL_LAYER");
  return { value: parts.reduce((total, part) => total + part.value, 0), parts };
}

export function stockPeriod(state: Trial, date: string) {
  const opening = activeCompany(state)?.openingDate;
  if (!opening || !/^20\d{2}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date || date < opening) stockError("DATE");
  try { assertOpenPeriod(state, state.companyId, date); } catch { stockError("CLOSED"); }
}

export function planStock(state: Trial, input: StockInput, date: string, reference: string, eventId: string, rateBps: number,
  fixedNet?: number, balanceSnapshot?: ReturnType<typeof stockBalances>, returnValue?: { net: number; tax: number; sourceCost: number }): StockPlan {
  const book = requireInventory(state);
  const { kind, itemId, warehouseId } = input;
  stockPeriod(state, date);
  if (book.events.length >= operationLimits.movements || !reference.trim() || reference.trim().length > 36 || !inventoryKinds.includes(kind)) stockError("STOCK_FIELDS");
  if (book.events.at(-1)?.date && date < book.events.at(-1)!.date) stockError("STOCK_BACKDATE");
  const item = book.items.find(row => row.id === itemId && row.active) ?? stockError("STOCK_SCOPE");
  if (item.kind !== "stock" || !book.warehouses.some(row => row.id === warehouseId && row.active)) stockError("STOCK_SCOPE");
  if (kind === "opening" && (date !== activeCompany(state)?.openingDate ||
      book.events.some(row => row.input.itemId === itemId && row.movements.some(move => move.warehouseId === warehouseId)))) stockError("STOCK_OPENING");
  const counted = quantityOf(input.quantity, kind === "count");
  if (input.alternate && !item.alternateUnit) stockError("STOCK_QUANTITY");
  const raw = counted * (input.alternate ? item.factor : stockScale);
  if (!Number.isSafeInteger(raw) || raw % stockScale || raw / stockScale > maxQuantity) stockError("STOCK_QUANTITY");
  const quantity = raw / stockScale;
  const balances = balanceSnapshot ?? stockBalances(book);
  const row = balances.find(balance => balance.itemId === itemId && balance.warehouseId === warehouseId);
  const effects: StockLine[] = [], movements: Movement[] = [];
  const add = (accountId: string, signed: number) => {
    if (signed) effects.push({ accountId, debitMinor: Math.max(signed, 0), creditMinor: Math.max(-signed, 0) });
  };
  const move = (location: string, units: number, value: number, parts: LotPart[]) => movements.push({ itemId, warehouseId: location, quantity: units, value, parts });
  const receipt = (units: number, value: number) => move(warehouseId, units, value, [{ origin: eventId, quantity: units, value }]);
  const issue = (units: number, origin?: string) => {
    const used = consume(book, row, units, origin);
    move(warehouseId, -units, -used.value, used.parts.map(piece => ({ ...piece, quantity: -piece.quantity, value: -piece.value })));
    return used;
  };
  const prices = () => {
    const price = parseAmount(input.unitPrice ?? "");
    const discount = parseAmount(input.discount ?? "");
    const acquisition = parseAmount(input.acquisition ?? "");
    const afterDiscount = ratio(price, counted, stockScale) - discount;
    if (afterDiscount <= 0 || afterDiscount + acquisition > maxMinor || (kind !== "purchase" && acquisition)) stockError("STOCK_AMOUNT");
    const taxable = afterDiscount + acquisition;
    const net = item.tax === "inclusive" ? ratio(taxable, 10000, 10000 + rateBps) : taxable;
    const tax = item.tax === "inclusive" ? taxable - net : item.tax === "exclusive" ? ratio(net, rateBps, 10000) : 0;
    if (!net || net + tax > maxMinor) stockError("STOCK_AMOUNT");
    return { net, tax };
  };
  let cost = 0, net = 0, tax = 0, revenue = 0, sourceCost: number | undefined;
  if (kind === "purchase" || kind === "sale") {
    ({ net, tax } = fixedNet === undefined ? prices() : { net: fixedNet, tax: 0 });
    if (kind === "purchase") {
      cost = net + (input.recoverable === false ? tax : 0);
      receipt(quantity, cost);
      add(item.inventoryAccountId, cost);
    } else {
      cost = issue(quantity).value;
      revenue = net;
      add(item.revenueAccountId, -net);
      add(item.cogsAccountId, cost);
      add(item.inventoryAccountId, -cost);
    }
  } else if (kind === "sales-credit" || kind === "purchase-return") {
    const originalKind = kind === "sales-credit" ? "sale" : "purchase";
    const original = book.events.find(event => event.id === input.originalId && event.input.kind === originalKind &&
      event.input.itemId === itemId && event.input.warehouseId === warehouseId) ?? stockError("STOCK_ORIGINAL");
    const originalQuantity = Math.abs(original.movements[0].quantity);
    const prior = book.events.filter(event => event.originalId === original.id);
    const usedQuantity = prior.reduce((sum, event) => sum + Math.abs(event.movements[0].quantity), 0);
    if (usedQuantity + quantity > originalQuantity) stockError("STOCK_RETURN_EXCESS");
    const remainingPortion = (total: number, consumed: number) => ratio(total, usedQuantity + quantity, originalQuantity) - consumed;
    net = remainingPortion(original.net, prior.reduce((sum, event) => sum + event.net, 0));
    tax = remainingPortion(original.tax, prior.reduce((sum, event) => sum + event.tax, 0));
    sourceCost = remainingPortion(original.cost, prior.reduce((sum, event) => sum + (event.sourceCost ?? event.cost), 0));
    if (returnValue) ({ net, tax, sourceCost } = returnValue);
    if (!net) stockError("STOCK_AMOUNT");
    if (kind === "sales-credit") {
      cost = sourceCost;
      revenue = -net;
      receipt(quantity, cost);
      add(item.revenueAccountId, net);
      add(item.inventoryAccountId, cost);
      add(item.cogsAccountId, -cost);
    } else {
      cost = issue(quantity, original.id).value;
      add(item.inventoryAccountId, -cost);
      add(book.accounts.variance, cost - net - (original.input.recoverable === false ? tax : 0));
    }
  } else if (kind === "transfer") {
    const destination = book.warehouses.find(warehouse => warehouse.id === input.destinationId && warehouse.active && warehouse.id !== warehouseId)
      ?? stockError("STOCK_SCOPE");
    const used = issue(quantity);
    cost = used.value;
    move(destination.id, quantity, cost, used.parts.length ? used.parts : [{ origin: eventId, quantity, value: cost }]);
  } else {
    text(input.reason ?? "", 240, true);
    if (kind === "count" && (input.expected === undefined || input.expected !== (row?.quantity ?? 0))) stockError("STOCK_COUNT_CHANGED");
    const difference = kind === "count" ? quantity - (row?.quantity ?? 0) : kind === "opening" ? quantity : -quantity;
    if (difference > 0) {
      cost = kind === "opening" || !row?.quantity
        ? ratio(parseAmount(input.unitPrice ?? ""), difference, stockScale)
        : ratio(row.value, difference, row.quantity);
      if (!cost) stockError("STOCK_AMOUNT");
      receipt(difference, cost);
      add(item.inventoryAccountId, cost);
      add(kind === "opening" ? book.accounts.opening : book.accounts.adjustment, -cost);
    }
    if (difference < 0) {
      cost = issue(-difference).value;
      add(item.inventoryAccountId, -cost);
      add(book.accounts.adjustment, cost);
    }
  }
  if (cost > maxMinor || movements.some(move => move.quantity > 0 && (balances.find(balance =>
    balance.itemId === itemId && balance.warehouseId === move.warehouseId)?.quantity ?? 0) + move.quantity > maxQuantity)) stockError("STOCK_RANGE");
  return { input, date, reference: reference.trim(), movements, effects, cost, net, tax, revenue, ...(sourceCost === undefined ? {} : { sourceCost }) };
}

export function verifyStockPlan(state: Trial, approved: StockPlan, id: string, rateBps: number) {
  const current = planStock(state, approved.input, approved.date, approved.reference, id, rateBps);
  const fingerprint = (plan: StockPlan) => JSON.stringify([
    plan.movements.map(({ itemId, warehouseId, quantity, value, parts }) =>
      [itemId, warehouseId, quantity, value, parts.map(part => [part.origin, part.quantity, part.value])]),
    plan.effects.map(line => [line.accountId, line.debitMinor, line.creditMinor]), plan.net, plan.tax, plan.sourceCost,
  ]);
  if (fingerprint(current) !== fingerprint(approved)) stockError("STOCK_REVIEW_AGAIN");
}

export function appendStock(state: Trial, id: string, plan: StockPlan, journalId?: string, groupId?: string) {
  const book = requireInventory(state);
  if (book.events.some(event => event.id === id)) stockError("STOCK_DUPLICATE_POST");
  book.events.push({ ...plan, id, postedAt: new Date().toISOString(), ...(journalId ? { journalId } : {}), ...(groupId ? { groupId } : {}),
    ...(plan.input.originalId ? { originalId: plan.input.originalId } : {}) });
}

export function makeQuantityOrder(state: Trial, id: string, plan: StockPlan, group?: GroupPlan) {
  const book = requireInventory(state);
  if (book.orders.length >= 500 || book.orders.some(order => order.plan.reference.toLowerCase() === plan.reference.toLowerCase())) stockError("STOCK_DUPLICATE_ORDER");
  book.orders.push({ id, plan, ...(group ? { group } : {}), status: "DRAFT", version: 1 });
}

export function transitionStockOrder(state: Trial, command: Extract<StockCommand, { action: "stock-transition" }>, verifyGroup: (group: GroupPlan) => void) {
  const order = requireInventory(state).orders.find(row => row.id === command.id) ?? stockError("STOCK_SCOPE");
  const { step, version } = command;
  if (order.version !== version) stockError("STALE");
  const expected = { submit: "DRAFT", approve: "PENDING_APPROVAL", return: "PENDING_APPROVAL", post: "APPROVED" } as const;
  const next = { submit: "PENDING_APPROVAL", approve: "APPROVED", return: "DRAFT", post: "POSTED" } as const;
  if (expected[step] !== order.status && !(step === "return" && order.status === "APPROVED")) stockError("STATUS");
  if (step !== "return") {
    if (order.group) verifyGroup(order.group);
    else verifyStockPlan(state, order.plan, order.id, 0);
  }
  if (step === "post") {
    if (order.group) {
      for (const row of order.group.rows) if (row.event) appendStock(state, row.event.id, row.event.plan, undefined, order.id);
    } else appendStock(state, order.id, order.plan);
  }
  order.status = next[step];
  order.version++;
  return order.id;
}
