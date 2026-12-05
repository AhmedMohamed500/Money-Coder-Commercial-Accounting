import { z } from "zod";
import { dateOnly } from "./contracts";
import { stockGrants } from "../public-trial/inventory";

const uuid = z.uuid();
const treasury = z.enum(["cash", "bank"]);
const amount = z.string().max(16);
const header = { reference: z.string().trim().min(1).max(36), date: dateOnly };
const allocation = z.strictObject({ invoiceId: uuid, amount });
const allocations = z.array(allocation).min(1).max(20);
const stockInput = z.strictObject({
  kind: z.enum(["purchase", "sale", "sales-credit", "purchase-return", "opening", "transfer", "count", "damage", "write-off"]),
  itemId: uuid, warehouseId: uuid, quantity: amount, alternate: z.boolean().optional(), destinationId: uuid.optional(),
  originalId: uuid.optional(), unitPrice: amount.optional(), discount: amount.optional(), acquisition: amount.optional(),
  recoverable: z.boolean().optional(), expected: z.number().int().nonnegative().max(1_000_000_000).optional(), reason: z.string().max(240).optional(),
});
const stockItem = z.strictObject({
  code: z.string().max(24), sku: z.string().max(48), barcode: z.string().max(48), name: z.string().max(100),
  category: z.string().max(64), brand: z.string().max(64), description: z.string().max(240),
  kind: z.enum(["stock", "non-stock", "service"]), unit: z.string().max(24), alternateUnit: z.string().max(24), factor: amount,
  purchasePrice: amount, salesPrice: amount, minimum: amount, reorder: amount,
  inventoryAccountId: z.union([uuid, z.literal("")]), revenueAccountId: z.union([uuid, z.literal("")]), cogsAccountId: z.union([uuid, z.literal("")]),
  tax: z.enum(["exclusive", "inclusive", "exempt"]),
});
const taxTreatment = z.enum(["inclusive", "exclusive", "exempt"]);
const groupDocument = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.enum(["sale", "purchase"]), partyId: uuid, dueDate: z.union([dateOnly, z.literal("")]).optional(), discount: amount,
    rows: z.array(z.strictObject({ itemId: uuid, quantity: amount, alternate: z.boolean().optional(), warehouseId: uuid.optional(), unitPrice: amount,
      discount: amount, recoverable: z.boolean().optional(), tax: taxTreatment.optional() })).min(1).max(12) }),
  z.strictObject({ kind: z.enum(["sales-credit", "purchase-return"]), originalId: uuid, treasury,
    rows: z.array(z.strictObject({ position: z.number().int().min(0).max(11), quantity: amount })).min(1).max(12) }),
  z.strictObject({ kind: z.literal("count"), warehouseId: uuid, capturedCount: z.number().int().min(0).max(500),
    rows: z.array(z.strictObject({ itemId: uuid, actual: amount, expected: z.number().int().nonnegative().max(1_000_000_000),
      reason: z.string().max(240), unitPrice: amount.optional() })).min(1).max(12) }),
]);
const document = z.union([
  z.strictObject({ ...header, kind: z.enum(["sale", "purchase"]), partyId: uuid, dueDate: z.union([dateOnly, z.literal("")]),
    treatment: z.enum(["exclusive", "inclusive", "exempt"]),
    lines: z.array(z.strictObject({ description: z.string().trim().min(1).max(120), units: z.number().int().min(1).max(10000), unitPrice: amount })).min(1).max(12) }),
  z.strictObject({ ...header, kind: z.enum(["sales-credit", "purchase-return"]), amount, invoiceId: uuid, treasury }),
  z.strictObject({ ...header, kind: z.enum(["receipt", "payment"]), amount, invoiceId: uuid, treasury, withTax: z.boolean().optional() }),
  z.strictObject({ ...header, kind: z.enum(["receipt", "payment"]), allocations, treasury, withTax: z.boolean().optional() }),
  z.strictObject({ ...header, kind: z.literal("transfer"), amount, treasury }),
  z.strictObject({ ...header, kind: z.enum(["opening-receivable", "opening-payable"]), amount, partyId: uuid, dueDate: dateOnly }),
  z.strictObject({ ...header, kind: z.enum(["customer-advance", "supplier-advance"]), amount, partyId: uuid, treasury }),
  z.strictObject({ ...header, kind: z.literal("apply-advance"), advanceId: uuid, allocations }),
  z.strictObject({ ...header, kind: z.literal("reversal"), reversalOfId: uuid }),
]);

export const commercialCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("stock-access"), userId: uuid, warehouseId: uuid, grants: z.array(z.enum(stockGrants)).max(stockGrants.length) }),
  z.strictObject({ action: z.literal("stock-group"), ...header, document: groupDocument }),
  z.strictObject({ action: z.literal("stock-setup"), method: z.enum(["average", "fifo"]) }),
  z.strictObject({ action: z.literal("stock-item"), item: stockItem }),
  z.strictObject({ action: z.literal("stock-warehouse"), code: z.string().max(24), name: z.string().max(100), location: z.string().max(120) }),
  z.strictObject({ action: z.literal("stock-active"), target: z.enum(["item", "warehouse"]), id: uuid, active: z.boolean() }),
  z.strictObject({ action: z.literal("stock-order"), ...header, input: stockInput }),
  z.strictObject({ action: z.literal("stock-invoice"), ...header, input: stockInput, partyId: uuid.optional(),
    dueDate: z.union([dateOnly, z.literal("")]).optional(), treasury: treasury.optional() }),
  z.strictObject({ action: z.literal("stock-transition"), id: uuid, version: z.number().int().min(1).max(1000000),
    step: z.enum(["submit", "approve", "return", "post"]) }),
  z.strictObject({ action: z.enum(["initialize", "upgrade"]) }),
  z.strictObject({ action: z.literal("add-party"), kind: z.enum(["customer", "supplier"]), name: z.string().trim().min(1).max(80) }),
  z.strictObject({ action: z.literal("party-terms"), id: uuid, termsDays: z.number().int().min(0).max(365), creditLimit: amount }),
  z.strictObject({ action: z.literal("tax"), rate: amount }),
  z.strictObject({ action: z.literal("settlement-tax"), receipt: amount, payment: amount }),
  z.strictObject({ action: z.literal("create"), document }),
  z.strictObject({ action: z.enum(["submit", "approve", "return", "post", "discard"]), id: uuid, version: z.number().int().min(1).max(1000000) }),
]);

export const commercialRequest = z.strictObject({ requestId: uuid, command: commercialCommand });
export const officeReview = z.strictObject({ requestId: uuid, companyId: uuid, documentId: uuid, done: z.boolean(), note: z.string().trim().min(1).max(600),
  workflow: z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("assign"), version: z.number().int().nonnegative(), assigneeId: uuid,
      dueAt: dateOnly, priority: z.enum(["LOW", "NORMAL", "HIGH"]), description: z.string().trim().min(1).max(240) }),
    z.strictObject({ action: z.enum(["start", "request-correction", "resolve"]), version: z.number().int().nonnegative() }),
  ]).optional(),
});
