import type { CommercialAction, CommercialDocument } from "@/application/public-trial/commercial-types";
import { inventoryBook, type StockInput, type TrialStockGrant } from "@/application/public-trial/inventory";
import type { GroupDocument } from "@/application/public-trial/inventory-group";
import type { Trial } from "@/application/public-trial/ledger";
import { isFulfillment, isTradeReturn, type TradeInput } from "@/application/public-trial/trade-operations";
import { PilotError } from "./pilot-access";
import type { Prisma } from "@prisma/client";

type Scope = { id: string; grant: TrialStockGrant };
const target = (warehouseId: string, grant: TrialStockGrant): Scope => ({ id: warehouseId, grant });
const operation = (kind: StockInput["kind"]): TrialStockGrant => {
  if (kind === "purchase" || kind === "sales-credit") return "receive";
  if (kind === "sale" || kind === "purchase-return" || kind === "damage" || kind === "write-off") return "issue";
  if (kind === "count") return "count";
  if (kind === "transfer") return "transfer";
  return "create";
};
function stockScope(input: StockInput) {
  return [target(input.warehouseId, operation(input.kind)), ...(input.destinationId ? [target(input.destinationId, operation(input.kind))] : [])];
}

function groupScope(state: Trial, group: GroupDocument): Scope[] {
  if (group.kind === "count") return [target(group.warehouseId, "count")];
  if ("originalId" in group) {
    const original = state.commercial?.[state.companyId]?.documents.find(row => row.id === group.originalId)?.group;
    return group.rows.flatMap(row => {
      const warehouse = original?.rows[row.position]?.warehouseId;
      return warehouse ? [target(warehouse, operation(group.kind))] : [];
    });
  }
  return group.rows.flatMap(row => row.warehouseId ? [target(row.warehouseId, operation(group.kind))] : []);
}

export function warehousePermissions(state: Trial, userId: string, office = false) {
  const book = inventoryBook(state);
  return book?.scopedUsers?.[userId] ?? (office && book?.tradeAccounts ? {} : undefined);
}

export function canReadFullInventory(state: Trial, userId: string, office = false) {
  const book = inventoryBook(state);
  const grants = warehousePermissions(state, userId, office);
  return !grants || book!.warehouses.every(row => grants[row.id]?.includes("view") && grants[row.id]?.includes("cost"));
}

export async function assertFullWarehouseLedger(tx: Prisma.TransactionClient, organizationId: string, userId: string, office: boolean) {
  const [row] = await tx.$queryRaw<{ restricted: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM "PilotInventoryBook" book, jsonb_array_elements(book."catalog"->'warehouses') warehouse
      WHERE book."organizationId" = ${organizationId}::uuid
        AND ((book."catalog"->'scopedUsers') ? ${userId} OR (${office} AND book."catalog" ? 'tradeAccounts'))
        AND NOT COALESCE((book."catalog"->'scopedUsers'->${userId}->(warehouse->>'id')) ?& ARRAY['view','cost'], FALSE)
    ) AS restricted
  `;
  if (row?.restricted) throw new PilotError("WAREHOUSE_VIEW_RESTRICTED", 403);
}

function tradeScope(state: Trial, input: TradeInput): Scope[] {
  const book = inventoryBook(state);
  const order = book?.tradeOrders?.find(row => row.id === input.orderId);
  if (isFulfillment(input)) {
    return input.lines.flatMap(row => {
      const line = order?.lines[row.position];
      return line ? [target(line.warehouseId, input.kind === "receipt" ? "receive" : "issue")] : [];
    });
  }
  if (isTradeReturn(input)) {
    const source = state.commercial?.[state.companyId]?.documents.find(doc => doc.id === input.invoiceId)?.operation;
    return input.lines.flatMap(row => {
      const line = source?.rows[row.position];
      return line ? [target(line.warehouseId, input.kind === "customer-return" ? "receive" : "issue")] : [];
    });
  }
  return input.lines.flatMap(row => {
    const source = state.commercial?.[state.companyId]?.documents.find(doc => doc.id === row.fulfillmentId)?.operation?.rows[row.position];
    return source ? [target(source.warehouseId, "cost")] : [];
  });
}

function documentScope(state: Trial, document: CommercialDocument, visited = new Set<string>()): Scope[] {
  if (visited.has(document.id)) return [];
  visited.add(document.id);
  if (document.stock) return stockScope(document.stock.input);
  if (document.group) return groupScope(state, document.group.source);
  if (document.operation) return tradeScope(state, document.operation.input);
  return relatedScope(state, [
    document.invoiceId, document.advanceId, document.refundSourceId, document.reversalOfId,
    ...(document.allocations ?? []).map(row => row.invoiceId),
  ], visited);
}

function relatedScope(state: Trial, ids: (string | undefined)[], visited = new Set<string>()): Scope[] {
  const documents = state.commercial?.[state.companyId]?.documents;
  return ids.flatMap(id => {
    const source = id && documents?.find(row => row.id === id);
    return source ? documentScope(state, source, visited).map(row => target(row.id, "cost")) : [];
  });
}

export function canViewStockDocument(state: Trial, userId: string, document: CommercialDocument, office = false) {
  const grants = warehousePermissions(state, userId, office);
  return !grants || documentScope(state, document).every(row => grants[row.id]?.includes("view"));
}

export function canReviewStockDocument(state: Trial, userId: string, document: CommercialDocument) {
  const grants = warehousePermissions(state, userId, true);
  return !grants || documentScope(state, document).every(row => grants[row.id]?.includes("view") && grants[row.id]?.includes("review"));
}

export function authorizeStockCommand(state: Trial, userId: string, command: CommercialAction, document?: CommercialDocument, office = false) {
  const book = inventoryBook(state);
  const grants = warehousePermissions(state, userId, office);
  if (!grants) return;
  let warehouses: Scope[] = [];
  if (["stock-item", "stock-warehouse", "stock-active", "stock-setup", "stock-limits", "stock-access", "trade-setup"].includes(command.action)) throw new PilotError("WAREHOUSE_FORBIDDEN", 403);
  if (command.action === "stock-order" || command.action === "stock-invoice") warehouses = stockScope(command.input);
  else if (command.action === "stock-group") warehouses = groupScope(state, command.document);
  else if (command.action === "trade-order") warehouses = command.lines.map(row => target(row.warehouseId, "create"));
  else if (command.action === "trade-order-stage") warehouses = (book?.tradeOrders?.find(row => row.id === command.id)?.lines ?? []).map(row => target(row.warehouseId, "review"));
  else if (command.action === "trade-document") warehouses = tradeScope(state, command.input);
  else if (command.action === "create") {
    const input = command.document;
    warehouses = relatedScope(state, [
      "invoiceId" in input ? input.invoiceId : undefined,
      "advanceId" in input ? input.advanceId : undefined,
      "refundSourceId" in input ? input.refundSourceId : undefined,
      ...("allocations" in input ? input.allocations.map(row => row.invoiceId) : []),
    ]);
  }
  else if (command.action === "stock-transition") {
    const order = book?.orders.find(row => row.id === command.id);
    if (order) warehouses = order.group ? groupScope(state, order.group.source) : stockScope(order.plan.input);
  } else if (document) warehouses = documentScope(state, document);
  const step = command.action === "stock-transition" ? command.step : command.action;
  const changingStage = step === "approve" || step === "return" || step === "post";
  if (warehouses.some(row => changingStage ? !["review", "view", "cost"].every(required => grants[row.id]?.includes(required as TrialStockGrant))
    : !grants[row.id]?.includes("view") || !grants[row.id]?.includes(row.grant))) {
    throw new PilotError("WAREHOUSE_FORBIDDEN", 403);
  }
}
