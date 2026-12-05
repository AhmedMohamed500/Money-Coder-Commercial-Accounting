import type { CommercialAction, CommercialDocument } from "@/application/public-trial/commercial-types";
import { inventoryBook, type StockInput, type TrialStockGrant } from "@/application/public-trial/inventory";
import type { GroupDocument } from "@/application/public-trial/inventory-group";
import type { Trial } from "@/application/public-trial/ledger";
import { PilotError } from "./pilot-access";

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

export function canReadFullInventory(state: Trial, userId: string) {
  const book = inventoryBook(state);
  const grants = book?.scopedUsers?.[userId];
  return !grants || book!.warehouses.every(row => grants[row.id]?.includes("view") && grants[row.id]?.includes("cost"));
}

export function authorizeStockCommand(state: Trial, userId: string, command: CommercialAction, document?: CommercialDocument) {
  const book = inventoryBook(state);
  const grants = book?.scopedUsers?.[userId];
  if (!grants) return;
  let warehouses: Scope[] = [];
  if (["stock-item", "stock-warehouse", "stock-active", "stock-setup", "stock-access"].includes(command.action)) throw new PilotError("WAREHOUSE_FORBIDDEN", 403);
  if (command.action === "stock-order" || command.action === "stock-invoice") warehouses = stockScope(command.input);
  else if (command.action === "stock-group") warehouses = groupScope(state, command.document);
  else if (command.action === "stock-transition") {
    const order = book?.orders.find(row => row.id === command.id);
    if (order) warehouses = order.group ? groupScope(state, order.group.source) : stockScope(order.plan.input);
  } else if (document?.stock) warehouses = stockScope(document.stock.input);
  else if (document?.group) warehouses = groupScope(state, document.group.source);
  const step = command.action === "stock-transition" ? command.step : command.action;
  const changingStage = step === "approve" || step === "return" || step === "post";
  if (warehouses.some(row => !grants[row.id]?.includes(row.grant) || (changingStage && !grants[row.id]?.includes("review")))) {
    throw new PilotError("WAREHOUSE_FORBIDDEN", 403);
  }
}
