import { isLedgerEntry } from "@/application/accounting/rules";
import { inventoryBook, stockBalances, type StockEvent } from "./inventory";
import type { Trial } from "./ledger";
import { postedCommercial } from "./commercial";

export type StockFilter = { through: string; from: string; warehouse: string; item: string };
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
export const costFor = (event: StockEvent) => event.input.kind === "sale" && event.fulfillment !== "delivery" ? event.cost : event.input.kind === "sales-credit" ? -event.cost : 0;

function indexBy<T>(values: T[], key: (value: T) => string) {
  const result = new Map<string, T[]>();
  for (const row of values) {
    const id = key(row), group = result.get(id);
    if (group) group.push(row); else result.set(id, [row]);
  }
  return result;
}

export function inventoryReport(state: Trial, filter: StockFilter) {
  const book = inventoryBook(state);
  if (!book) return null;
  const visibleItem = (id: string) => !filter.item || filter.item === id;
  const visibleWarehouse = (id: string) => !filter.warehouse || filter.warehouse === id;
  const allBalances = stockBalances(book, filter.through);
  const balances = allBalances.filter(row => visibleItem(row.itemId) && visibleWarehouse(row.warehouseId));
  const through = book.events.filter(row => row.date <= filter.through);
  const events = through.filter(row => (!filter.from || row.date >= filter.from) && visibleItem(row.input.itemId)
    && (visibleWarehouse(row.input.warehouseId) || row.movements.some(move => visibleWarehouse(move.warehouseId))));
  const movements = events.flatMap(event => event.movements.filter(move => visibleWarehouse(move.warehouseId)).map(move => ({ event, move })));
  const balancesByItem = indexBy(balances, row => row.itemId), eventsByItem = indexBy(events, row => row.input.itemId);
  const historyByItem = indexBy(through, row => row.input.itemId);
  const recognized = postedCommercial(state, filter.through).filter(doc => doc.operation?.input.kind === "customer-invoice" &&
    (!filter.from || doc.date >= filter.from)).flatMap(doc => doc.operation!.rows.filter(row => visibleWarehouse(row.warehouseId)));
  const recognizedByItem = indexBy(recognized, row => row.itemId);
  const items = book.items.filter(item => visibleItem(item.id)).map(item => {
    const rows = balancesByItem.get(item.id) ?? [];
    const period = eventsByItem.get(item.id) ?? [];
    const history = historyByItem.get(item.id) ?? [];
    const recognition = recognizedByItem.get(item.id) ?? [];
    const latestIssue = history.findLast(event => event.input.kind === "sale" && visibleWarehouse(event.input.warehouseId));
    const quantity = sum(rows.map(row => row.quantity));
    const revenue = sum(period.map(row => row.revenue)) + sum(recognition.map(row => row.net));
    const cogs = sum(period.map(costFor)) + sum(recognition.map(row => row.carrying));
    const receipts = period.filter(row => row.input.kind === "purchase");
    const issues = period.filter(row => row.input.kind === "sale");
    const purchaseQuantity = sum(receipts.map(row => row.movements[0].quantity));
    const purchaseCost = sum(receipts.map(row => row.cost));
    const saleQuantity = -sum(issues.map(row => row.movements[0].quantity));
    const asOfMs = Date.parse(filter.through), first = history.find(event =>
      event.movements.some(move => move.quantity > 0 && visibleWarehouse(move.warehouseId)));
    // A slow-moving classification needs at least 90 observed days and a positive on-hand balance.
    const inactiveFrom = latestIssue ?? first;
    const slow = Boolean(quantity > 0 && inactiveFrom && asOfMs - Date.parse(inactiveFrom.date) >= 90 * 86400000);
    return { item, quantity, value: sum(rows.map(row => row.value)), revenue, cogs, profit: revenue - cogs, purchaseQuantity, purchaseCost, saleQuantity,
      slow, low: item.active && item.kind === "stock" && quantity <= item.minimum,
      reorder: item.active && item.kind === "stock" && quantity <= item.reorder };
  });
  const categories = [...indexBy(items, row => row.item.category)].map(([name, group]) => {
    return { name, revenue: sum(group.map(row => row.revenue)), cogs: sum(group.map(row => row.cogs)), profit: sum(group.map(row => row.profit)) };
  });
  const warehouseTotals = book.warehouses.filter(row => visibleWarehouse(row.id)).map(warehouse => ({
    warehouse, value: sum(balances.filter(row => row.warehouseId === warehouse.id).map(row => row.value)),
  }));
  const accountIds = new Set([book.accounts.stock, ...book.items.map(item => item.inventoryAccountId)]);
  const itemAccounts = new Map(book.items.map(item => [item.id, item.inventoryAccountId]));
  const reconciliation = [...accountIds].map(id => {
    const value = sum(allBalances.filter(row => itemAccounts.get(row.itemId) === id).map(row => row.value));
    const account = state.accounts.find(account => account.id === id && account.organizationId === state.companyId);
    const ledger = (account?.openingBalanceMinor ?? 0) + sum(state.journals.filter(journal =>
      journal.organizationId === state.companyId && journal.date <= filter.through && isLedgerEntry(journal))
      .flatMap(journal => journal.lines.filter(line => line.accountId === id).map(line => line.debitMinor - line.creditMinor)));
    return { id, value, ledger, difference: value - ledger };
  });
  return { balances, events, movements, items, categories, warehouseTotals, reconciliation,
    value: sum(balances.map(row => row.value)), units: sum(balances.map(row => row.quantity)),
    active: items.filter(row => row.item.active).length, low: items.filter(row => row.low).length,
    receipts: events.filter(row => row.input.kind === "purchase").length, issues: events.filter(row => row.input.kind === "sale").length,
    adjustments: events.filter(row => ["count", "damage", "write-off"].includes(row.input.kind)).length,
    cogs: sum(items.map(row => row.cogs)), grossProfit: sum(items.map(row => row.profit)) };
}

export function inventoryFindings(state: Trial, through: string) {
  const book = inventoryBook(state);
  if (!book) return [];
  const findings: { rule: string; evidence: string; journalId?: string }[] = [];
  const seen = new Set<string>(), quantities = new Map<string, number>(), costs = new Map<string, number>(), returns = new Map<string, number>();
  const events = book.events.filter(row => row.date <= through);
  const saleCosts = new Map<string, number>();
  for (const event of events.filter(row => row.input.kind === "sale" && row.cost && row.fulfillment !== "delivery")) {
    const account = book.items.find(row => row.id === event.input.itemId)?.cogsAccountId;
    const key = event.journalId + ":" + account;
    saleCosts.set(key, (saleCosts.get(key) ?? 0) + event.cost);
  }
  const checked = new Set<string>();
  for (const event of events) {
    const flag = (rule: string) => findings.push({ rule, evidence: event.reference, journalId: event.journalId });
    if (seen.has(event.id)) flag("duplicate");
    seen.add(event.id);
    for (const move of event.movements) {
      if (!book.warehouses.some(row => row.id === move.warehouseId) || !book.items.some(row => row.id === move.itemId)) flag("scope");
      const key = move.itemId + ":" + move.warehouseId;
      const quantity = (quantities.get(key) ?? 0) + move.quantity;
      const value = (costs.get(key) ?? 0) + move.value;
      quantities.set(key, quantity); costs.set(key, value);
      if (quantity < 0) flag("negative");
      if (value < 0 || (!quantity && value)) flag("valuation");
    }
    if (event.input.kind === "transfer" && (sum(event.movements.map(move => move.value)) || sum(event.movements.map(move => move.quantity)))) flag("valuation");
    if (event.input.kind === "sale" && event.cost && event.fulfillment !== "delivery") {
      const item = book.items.find(row => row.id === event.input.itemId);
      const journal = state.journals.find(row => row.id === event.journalId && row.organizationId === state.companyId && isLedgerEntry(row));
      const key = event.journalId + ":" + item?.cogsAccountId;
      if (!checked.has(key) && (!item || !journal || !journal.lines.some(line => line.accountId === item.cogsAccountId && line.debitMinor === saleCosts.get(key)))) flag("missing-cogs");
      checked.add(key);
    }
    if (event.originalId) {
      const original = events.find(row => row.id === event.originalId);
      const quantity = (returns.get(event.originalId) ?? 0) + Math.abs(event.movements[0]?.quantity ?? 0);
      returns.set(event.originalId, quantity);
      if (!original || quantity > Math.abs(original.movements[0]?.quantity ?? 0)) flag("returns");
    }
    if (["count", "damage", "write-off"].includes(event.input.kind) && event.cost >= 1_000_000) flag("adjustment");
    const period = state.financialPeriods.find(row => row.organizationId === state.companyId && row.startsAt <= event.date && row.endsAt >= event.date);
    const closed = period && state.history.find(row => row.action === "PERIOD_CLOSED" && row.entryId === period.id);
    if (!period || (closed && event.postedAt && closed.at < event.postedAt)) flag("period");
  }
  try {
    const report = inventoryReport(state, { through, from: "", warehouse: "", item: "" });
    for (const row of report?.reconciliation ?? []) if (row.difference) findings.push({ rule: "reconciliation", evidence: row.id });
    for (const row of report?.items ?? []) if (row.reorder) findings.push({ rule: "reorder", evidence: row.item.code });
  } catch {
    findings.push({ rule: "valuation", evidence: through });
  }
  return findings;
}
