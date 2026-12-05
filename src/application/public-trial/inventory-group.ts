import { activeCompany, decimal, parseAmount, type Trial } from "./ledger";
import { planStock, ratio, requireInventory, stockBalances, stockError, stockPeriod, stockScale, quantityOf, type StockEvent, type StockInput, type StockLine, type StockPlan } from "./inventory";
import type { CommercialDocument, CompanyCommercialBook, TaxTreatment, Treasury } from "./commercial-types";
import { activeLimits } from "./operation-limits";

export type InvoiceRow = {
  itemId: string; quantity: string; alternate?: boolean; warehouseId?: string;
  unitPrice: string; discount: string; recoverable?: boolean; tax?: TaxTreatment;
};
export type CountRow = { itemId: string; actual: string; expected: number; reason: string; unitPrice?: string };
export type GroupDocument =
  | { kind: "purchase" | "sale"; partyId: string; dueDate?: string; discount: string; rows: InvoiceRow[] }
  | { kind: "sales-credit" | "purchase-return"; originalId: string; treasury: Treasury; rows: { position: number; quantity: string }[] }
  | { kind: "count"; warehouseId: string; capturedCount: number; rows: CountRow[] };
export type GroupRow = {
  label: string; quantity: number; unit: string; net: number; tax: number; cost: number;
  itemId: string; warehouseId?: string; sourcePosition?: number; event?: { id: string; plan: StockPlan };
};
export type GroupPlan = {
  source: GroupDocument; rows: GroupRow[]; effects: StockLine[]; rateBps: number; net: number; tax: number; cost: number;
};
const limit = 10_000_000_000;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
export function stableStockPlan(input: unknown): string {
  if (Array.isArray(input)) return "[" + input.map(stableStockPlan).join(",") + "]";
  if (input && typeof input === "object") return "{" + Object.entries(input)
    .filter(([, value]) => value !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => JSON.stringify(key) + ":" + stableStockPlan(value)).join(",") + "}";
  return JSON.stringify(input) ?? "null";
}

function checkLedgerAccount(state: Trial, id: string, kind: "ASSET" | "EXPENSE" | "REVENUE") {
  if (!state.accounts.some(row => row.id === id && row.organizationId === state.companyId && row.type === kind &&
      row.active && row.postingAllowed)) stockError("STOCK_ACCOUNT");
  return id;
}

function applyTax(value: number, rateBps: number, treatment: TaxTreatment) {
  const net = treatment === "inclusive" ? ratio(value, 10000, 10000 + rateBps) : value;
  const tax = treatment === "inclusive" ? value - net : treatment === "exclusive" ? ratio(net, rateBps, 10000) : 0;
  if (!net || net + tax > limit) stockError("STOCK_AMOUNT");
  return { net, tax };
}

export function combineEffects(lines: StockLine[]) {
  const accounts = new Map<string, number>();
  for (const line of lines) accounts.set(line.accountId, (accounts.get(line.accountId) ?? 0) + line.debitMinor - line.creditMinor);
  return [...accounts].filter(([, signed]) => signed !== 0).map(([accountId, signed]) => {
    if (Math.abs(signed) > limit) stockError("STOCK_RANGE");
    return { accountId, debitMinor: Math.max(0, signed), creditMinor: Math.max(0, -signed) };
  });
}

export function planGroup(state: Trial, book: CompanyCommercialBook, source: GroupDocument, date: string, ref: string,
  eventIds: string[], rateBps: number, posted: CommercialDocument[]) {
  const inventory = requireInventory(state);
  const limits = activeLimits(inventory.limits);
  stockPeriod(state, date);
  if (!activeCompany(state) || !source.rows.length || source.rows.length > (source.kind === "count" ? limits.count : limits.invoice) ||
      eventIds.length !== source.rows.length) stockError("STOCK_FIELDS");
  const staged: StockEvent[] = [...inventory.events];
  const countSnapshot = source.kind === "count" ? stockBalances(inventory) : undefined;
  const projection = { ...state, inventory: { ...state.inventory, [state.companyId]: { ...inventory, events: staged } } };
  const effects: StockLine[] = [];
  const add = (accountId: string, signed: number) => {
    if (signed) effects.push({ accountId, debitMinor: Math.max(signed, 0), creditMinor: Math.max(-signed, 0) });
  };
  const stock = (input: StockInput, index: number) => {
    const id = eventIds[index];
    const plan = planStock(projection, input, date, ref, id, rateBps, undefined, countSnapshot);
    staged.push({ ...plan, id, postedAt: "", originalId: input.originalId });
    effects.push(...plan.effects);
    return { id, plan };
  };
  const item = (id: string) => inventory.items.find(row => row.active && row.id === id) ?? stockError("STOCK_SCOPE");
  let rows: GroupRow[];
  if (source.kind === "sale" || source.kind === "purchase") {
    const sale = source.kind === "sale";
    const prices = source.rows.map(row => {
      const units = quantityOf(row.quantity);
      const gross = ratio(parseAmount(row.unitPrice), units, stockScale);
      const discount = parseAmount(row.discount);
      if (!gross || gross > limit || discount >= gross) stockError("STOCK_AMOUNT");
      return { units, gross, discount, refundable: gross - discount };
    });
    const invoiceDiscount = parseAmount(source.discount), subtotal = sum(prices.map(row => row.refundable));
    if (invoiceDiscount >= subtotal) stockError("STOCK_AMOUNT");
    let portion = 0, allocated = 0;
    rows = source.rows.map((row, index) => {
      const chosen = item(row.itemId), price = prices[index];
      portion += price.refundable;
      const cumulative = ratio(invoiceDiscount, portion, subtotal);
      const discount = price.discount + cumulative - allocated;
      allocated = cumulative;
      const label = chosen.name, unit = row.alternate ? chosen.alternateUnit : chosen.unit;
      if (!unit || (chosen.kind !== "stock" && row.warehouseId)) stockError("STOCK_SCOPE");
      if (chosen.kind === "stock") {
        const warehouseId = row.warehouseId ?? stockError("STOCK_SCOPE");
        if (row.tax && row.tax !== chosen.tax) stockError("STOCK_SCOPE");
        const event = stock({ kind: sale ? "sale" : "purchase", itemId: row.itemId, warehouseId,
          quantity: row.quantity, unitPrice: row.unitPrice, alternate: row.alternate, discount: decimal(discount), recoverable: row.recoverable }, index);
        const { net, tax, cost } = event.plan;
        if (!sale && row.recoverable !== false) add(book.accounts.inputTax, tax);
        if (sale) add(book.accounts.outputTax, -tax);
        return { label, quantity: price.units, unit, net, tax, cost, itemId: chosen.id, warehouseId, event };
      }
      const { net, tax } = applyTax(price.gross - discount, rateBps, row.tax ?? chosen.tax);
      if (sale) {
        add(checkLedgerAccount(state, chosen.revenueAccountId, "REVENUE"), -net);
        add(book.accounts.outputTax, -tax);
      } else {
        add(book.accounts.purchases, net + (row.recoverable === false ? tax : 0));
        if (row.recoverable !== false) add(book.accounts.inputTax, tax);
      }
      return { label, quantity: price.units, unit, net, tax, cost: 0, itemId: chosen.id };
    });
  } else if (source.kind === "count") {
    if (source.capturedCount > inventory.events.length || inventory.events.slice(source.capturedCount).some(event =>
      event.movements.some(move => move.warehouseId === source.warehouseId))) stockError("STOCK_COUNT_CHANGED");
    if (new Set(source.rows.map(row => row.itemId)).size !== source.rows.length) stockError("STOCK_FIELDS");
    rows = source.rows.map((row, index) => {
      const chosen = item(row.itemId), event = stock({ kind: "count", itemId: row.itemId, warehouseId: source.warehouseId,
        quantity: row.actual, expected: row.expected, reason: row.reason, unitPrice: row.unitPrice }, index);
      return { label: chosen.name, quantity: quantityOf(row.actual, true), unit: chosen.unit, itemId: row.itemId, warehouseId: source.warehouseId,
        net: 0, tax: 0, cost: event.plan.cost, event };
    });
  } else {
    if (!("originalId" in source)) return stockError("STOCK_SOURCE");
    const sale = source.kind === "sales-credit";
    const original = posted.find(row => row.id === source.originalId && row.kind === (sale ? "sale" : "purchase") && row.group) ?? stockError("STOCK_ORIGINAL");
    if (new Set(source.rows.map(row => row.position)).size !== source.rows.length || original.date > date) stockError("STOCK_ORIGINAL");
    const returned = posted.filter(row => row.invoiceId === original.id && row.group).flatMap(row => row.group!.rows);
    rows = source.rows.map((row, index) => {
      const base = original.group!.rows[row.position] ?? stockError("STOCK_ORIGINAL");
      const prior = returned.filter(line => line.sourcePosition === row.position);
      const chosen = item(base.itemId);
      const quantity = quantityOf(row.quantity);
      const cumulative = quantity + sum(prior.map(line => line.quantity));
      if (cumulative > base.quantity) stockError("STOCK_RETURN_EXCESS");
      const recoverable = original.group!.source.kind === "purchase" && original.group!.source.rows[row.position].recoverable !== false;
      const net = ratio(base.net, cumulative, base.quantity) - sum(prior.map(line => line.net));
      const tax = ratio(base.tax, cumulative, base.quantity) - sum(prior.map(line => line.tax));
      if (!net) stockError("STOCK_AMOUNT");
      if (sale) add(book.accounts.outputTax, tax);
      if (!sale && recoverable) add(book.accounts.inputTax, -tax);
      if (base.event && base.warehouseId) {
        const event = stock({ kind: source.kind, itemId: base.itemId, warehouseId: base.warehouseId, quantity: row.quantity,
          alternate: base.event.plan.input.alternate, originalId: base.event.id, recoverable }, index);
        if (event.plan.net !== net || event.plan.tax !== tax) stockError("STOCK_REVIEW_AGAIN");
        return { ...base, quantity, net, tax, cost: event.plan.cost, sourcePosition: row.position, event };
      }
      if (sale) add(checkLedgerAccount(state, chosen.revenueAccountId, "REVENUE"), net);
      else add(book.accounts.purchases, -net - (recoverable ? 0 : tax));
      return { ...base, quantity, net, tax, sourcePosition: row.position };
    });
  }
  const net = sum(rows.map(row => row.net)), tax = sum(rows.map(row => row.tax)), cost = sum(rows.map(row => row.cost));
  if (net + tax > limit || cost > limit) stockError("STOCK_RANGE");
  return { source, net, tax, cost, rows, effects: combineEffects(effects), rateBps };
}
