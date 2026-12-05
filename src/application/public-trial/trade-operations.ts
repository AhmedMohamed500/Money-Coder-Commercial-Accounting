import { combineEffects } from "./inventory-group";
import { planStock, quantityOf, ratio, requireInventory, stockError, stockPeriod, stockScale, type StockLine, type StockPlan } from "./inventory";
import { decimal, parseAmount, type Trial } from "./ledger";
import type { CommercialDocument, CompanyCommercialBook, TaxTreatment, Treasury } from "./commercial-types";

import { operationLimits } from "./operation-limits";
export type TradeSide = "purchase" | "sale";
export type TradeLineInput = { itemId: string; warehouseId: string; quantity: string; price: string };
export type TradeLine = { itemId: string; warehouseId: string; quantity: number; unitPrice: number };
export type TradeOrder = {
  id: string; side: TradeSide; partyId: string; date: string; reference: string; version: number;
  stage: "REQUEST" | "QUOTATION" | "ORDER" | "CANCELLED"; lines: TradeLine[];
};
export type Fulfillment = {
  kind: "receipt" | "delivery"; orderId: string; lines: { position: number; quantity: string }[];
};
export type TradeMatch = {
  kind: "supplier-invoice" | "customer-invoice"; orderId: string;
  lines: { fulfillmentId: string; position: number; quantity: string; unitPrice?: string; tax: TaxTreatment }[];
  recognition?: string;
};
export type TradeReturn = { kind: "supplier-return" | "customer-return"; orderId: string; invoiceId: string; treasury: Treasury;
  deferRefund?: boolean; lines: { position: number; quantity: string }[] };
export type TradeInput = Fulfillment | TradeMatch | TradeReturn;
export type TradeRow = {
  orderPosition: number; itemId: string; warehouseId: string; quantity: number;
  net: number; tax: number; carrying: number; difference: number; fulfillmentId?: string; fulfillmentPosition?: number;
  returnPosition?: number;
  event?: { id: string; plan: StockPlan };
};
export type TradePlan = { input: TradeInput; rows: TradeRow[]; net: number; tax: number; effects: StockLine[]; rateBps: number };
export type TradeAction =
  | { action: "trade-order"; side: TradeSide; partyId: string; date: string; reference: string; lines: TradeLineInput[] }
  | { action: "trade-order-stage"; id: string; version: number; step: "confirm" | "cancel" }
  | { action: "trade-document"; date: string; reference: string; input: TradeInput };
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const moneyLimit = 10_000_000_000;
const cumul = (value: number, prior: number, taken: number, original: number) => ratio(value, prior + taken, original) - ratio(value, prior, original);
export const tradeOrders = (state: Trial) => requireInventory(state).tradeOrders ?? [];
export const isFulfillment = (input: TradeInput): input is Fulfillment => input.kind === "receipt" || input.kind === "delivery";
export const isTradeReturn = (input: TradeInput): input is TradeReturn => input.kind === "customer-return" || input.kind === "supplier-return";
const isPurchase = (input: TradeInput) => input.kind === "receipt" || input.kind === "supplier-invoice" || input.kind === "supplier-return";

export function createTradeOrder(state: Trial, book: CompanyCommercialBook, command: Extract<TradeAction, { action: "trade-order" }>) {
  const stock = requireInventory(state);
  const orders = stock.tradeOrders ??= [];
  const reference = command.reference.trim();
  stockPeriod(state, command.date);
  if (!reference || reference.length > 36 || orders.length >= operationLimits.orders ||
      command.lines.length < 1 || command.lines.length > operationLimits.order ||
      !book.parties.some(party => party.id === command.partyId && party.kind === (command.side === "purchase" ? "supplier" : "customer"))) stockError("TRADE_FIELDS");
  if (orders.some(row => row.side === command.side && row.reference.toLowerCase() === reference.toLowerCase())) stockError("TRADE_DUPLICATE_ORDER");
  const items = new Map(stock.items.map(row => [row.id, row]));
  const warehouseIds = new Set(stock.warehouses.filter(row => row.active).map(row => row.id));
  const lines = command.lines.map(row => {
    const item = items.get(row.itemId);
    if (!item?.active || item.kind !== "stock" || !warehouseIds.has(row.warehouseId)) stockError("STOCK_SCOPE");
    const quantity = quantityOf(row.quantity), unitPrice = parseAmount(row.price);
    if (!unitPrice || !ratio(unitPrice, quantity, stockScale) || ratio(unitPrice, quantity, stockScale) > moneyLimit) stockError("TRADE_FIELDS");
    return { itemId: row.itemId, warehouseId: row.warehouseId, quantity, unitPrice };
  });
  const id = crypto.randomUUID();
  orders.push({ id, version: 1, side: command.side, partyId: command.partyId, date: command.date, reference,
    stage: command.side === "purchase" ? "REQUEST" : "QUOTATION", lines });
  return id;
}

export function tradeOrderStage(state: Trial, command: Extract<TradeAction, { action: "trade-order-stage" }>, docs: CommercialDocument[]) {
  const order = tradeOrders(state).find(row => row.id === command.id) ?? stockError("TRADE_FIELDS");
  if (order.version !== command.version) stockError("STALE");
  if (command.step === "confirm") {
    if (order.stage !== "REQUEST" && order.stage !== "QUOTATION") stockError("STATUS");
    order.stage = "ORDER";
  } else {
    if (order.stage === "CANCELLED" || docs.some(row => row.operation?.input.orderId === order.id)) stockError("TRADE_CANCEL_LINKED");
    order.stage = "CANCELLED";
  }
  order.version++;
  return order.id;
}

export function tradeProgress(order: TradeOrder, docs: CommercialDocument[]) {
  const byLine = order.lines.map(() => 0);
  for (const doc of docs) {
    if (!doc.operation || doc.operation.input.orderId !== order.id || !isFulfillment(doc.operation.input)) continue;
    for (const row of doc.operation.rows) byLine[row.orderPosition] += row.quantity;
  }
  return byLine;
}

export function matchProgress(fulfillment: CommercialDocument, docs: CommercialDocument[]) {
  const taken = fulfillment.operation?.rows.map(() => 0) ?? [];
  for (const doc of docs) {
    if (!doc.operation || isFulfillment(doc.operation.input) || isTradeReturn(doc.operation.input)) continue;
    for (const row of doc.operation.rows) if (row.fulfillmentId === fulfillment.id && row.fulfillmentPosition !== undefined) taken[row.fulfillmentPosition] += row.quantity;
  }
  return taken;
}

export function planTrade(state: Trial, book: CompanyCommercialBook, input: TradeInput, date: string, reference: string,
  eventIds: string[], posted: CommercialDocument[], rateBps: number): TradePlan {
  stockPeriod(state, date);
  const stock = requireInventory(state), order = tradeOrders(state).find(row => row.id === input.orderId) ?? stockError("TRADE_FIELDS");
  const purchase = isPurchase(input), fulfillment = isFulfillment(input);
  const controls = stock.tradeAccounts ?? stockError("TRADE_SETUP");
  if (order.stage !== "ORDER" || (purchase !== (order.side === "purchase")) || date < order.date || input.lines.length < 1 ||
      input.lines.length > operationLimits.order) stockError("TRADE_FIELDS");
  const projected = [...stock.events];
  const working = { ...state, inventory: { ...state.inventory, [state.companyId]: { ...stock, events: projected } } };
  const effects: StockLine[] = [];
  const add = (accountId: string, signed: number) => {
    if (signed) effects.push({ accountId, debitMinor: Math.max(signed, 0), creditMinor: Math.max(-signed, 0) });
  };
  let rows: TradeRow[];
  if (fulfillment) {
    const progress = tradeProgress(order, posted);
    if (new Set(input.lines.map(row => row.position)).size !== input.lines.length) stockError("TRADE_DUPLICATE_LINE");
    rows = input.lines.map((row, index) => {
      const line = order.lines[row.position] ?? stockError("TRADE_FIELDS");
      const quantity = quantityOf(row.quantity);
      const prior = progress[row.position];
      if (quantity + prior > line.quantity) stockError("TRADE_EXCESS");
      const bookedCost = cumul(ratio(line.unitPrice, line.quantity, stockScale), prior, quantity, line.quantity);
      if (!bookedCost) stockError("STOCK_AMOUNT");
      const id = eventIds[index] ?? stockError("TRADE_FIELDS");
      const stockInput = { kind: purchase ? "purchase" as const : "sale" as const,
        itemId: line.itemId, warehouseId: line.warehouseId, quantity: row.quantity, unitPrice: decimal(line.unitPrice) };
      const plan = planStock(working, stockInput, date, reference, id, 0, bookedCost);
      // Preserve the stock layer evidence, with warehouse movements distinct from invoice revenue.
      plan.revenue = 0;
      plan.fulfillment = purchase ? "receipt" : "delivery";
      plan.effects = plan.effects.filter(effect => effect.accountId === stock.items.find(row => row.id === line.itemId)?.inventoryAccountId);
      projected.push({ ...plan, id, postedAt: "" });
      effects.push(...plan.effects);
      add(purchase ? controls.grni : controls.delivered, purchase ? -plan.cost : plan.cost);
      return { orderPosition: row.position, itemId: line.itemId, warehouseId: line.warehouseId, quantity, net: 0, tax: 0,
        carrying: plan.cost, difference: 0, event: { id, plan } };
    });
  } else if (isTradeReturn(input)) {
    const original = posted.find(row => row.id === input.invoiceId && row.operation?.input.orderId === input.orderId &&
      row.operation?.input.kind === (purchase ? "supplier-invoice" : "customer-invoice")) ?? stockError("TRADE_MATCH");
    if (original.date > date || new Set(input.lines.map(row => row.position)).size !== input.lines.length) stockError("TRADE_MATCH");
    const priorReturns = posted.filter(row => row.invoiceId === original.id && row.operation && isTradeReturn(row.operation.input)).flatMap(row => row.operation!.rows);
    rows = input.lines.map((row, index) => {
      const matched = original.operation?.rows[row.position] ?? stockError("TRADE_MATCH");
      const physical = posted.find(doc => doc.id === matched.fulfillmentId)?.operation?.rows[matched.fulfillmentPosition ?? -1]?.event ?? stockError("TRADE_MATCH");
      const previous = priorReturns.filter(item => item.returnPosition === row.position);
      const prior = sum(previous.map(item => item.quantity));
      const quantity = quantityOf(row.quantity);
      if (prior + quantity > matched.quantity) stockError("STOCK_RETURN_EXCESS");
      const net = cumul(matched.net, prior, quantity, matched.quantity), tax = cumul(matched.tax, prior, quantity, matched.quantity);
      const cost = cumul(matched.carrying, prior, quantity, matched.quantity);
      const id = eventIds[index] ?? stockError("TRADE_FIELDS");
      const plan = planStock(working, { kind: purchase ? "purchase-return" : "sales-credit", itemId: matched.itemId, warehouseId: matched.warehouseId,
        quantity: row.quantity, originalId: physical.id, recoverable: true }, date, reference, id, 0, undefined, undefined, { net, tax, sourceCost: cost });
      projected.push({ ...plan, id, postedAt: "", originalId: physical.id });
      effects.push(...plan.effects);
      add(purchase ? book.accounts.inputTax : book.accounts.outputTax, purchase ? -tax : tax);
      return { ...matched, quantity, net, tax, carrying: plan.cost, returnPosition: row.position, event: { id, plan } };
    });
  } else {
    if (!purchase && (!input.recognition?.trim() || input.recognition.trim().length > 240)) stockError("TRADE_RECOGNITION");
    const used = new Set<string>(), accepted = new Map(posted.filter(doc => doc.operation?.input.orderId === input.orderId &&
      doc.operation?.input.kind === (purchase ? "receipt" : "delivery")).map(doc => [doc.id, doc]));
    rows = input.lines.map(row => {
      const receipt = accepted.get(row.fulfillmentId) ?? stockError("TRADE_MATCH");
      const part = receipt.operation?.rows[row.position] ?? stockError("TRADE_MATCH");
      const orderLine = order.lines[part.orderPosition];
      const quantity = quantityOf(row.quantity);
      const key = receipt.id + ":" + row.position;
      const prior = matchProgress(receipt, posted)[row.position];
      if (receipt.date > date || used.has(key) || quantity + prior > part.quantity) stockError("TRADE_MATCH");
      used.add(key);
      const carrying = cumul(part.carrying, prior, quantity, part.quantity);
      const price = row.unitPrice === undefined || row.unitPrice === "" ? orderLine.unitPrice : parseAmount(row.unitPrice);
      const taxable = ratio(price, quantity, stockScale);
      const net = row.tax === "inclusive" ? ratio(taxable, 10000, 10000 + rateBps) : taxable;
      const tax = row.tax === "inclusive" ? taxable - net : row.tax === "exclusive" ? ratio(net, rateBps, 10000) : 0;
      if (!net || net + tax > moneyLimit) stockError("STOCK_AMOUNT");
      const item = stock.items.find(item => item.id === part.itemId) ?? stockError("STOCK_SCOPE");
      if (purchase) {
        add(controls.grni, carrying);
        add(controls.priceVariance, net - carrying);
        add(book.accounts.inputTax, tax);
        add(book.accounts.payable, -net - tax);
      } else {
        add(book.accounts.receivable, net + tax);
        add(item.revenueAccountId, -net);
        add(book.accounts.outputTax, -tax);
        add(item.cogsAccountId, carrying);
        add(controls.delivered, -carrying);
      }
      const ordered = cumul(ratio(orderLine.unitPrice, orderLine.quantity, stockScale), 0, quantity, orderLine.quantity);
      return { orderPosition: part.orderPosition, itemId: part.itemId, warehouseId: part.warehouseId, quantity, net, tax, carrying,
        difference: net - (purchase ? carrying : ordered), fulfillmentId: receipt.id, fulfillmentPosition: row.position };
    });
  }
  const net = sum(rows.map(row => row.net)), tax = sum(rows.map(row => row.tax));
  if (net + tax > moneyLimit || sum(rows.map(row => row.carrying)) > moneyLimit) stockError("STOCK_AMOUNT");
  return { input, rows, net, tax, effects: combineEffects(effects), rateBps };
}
