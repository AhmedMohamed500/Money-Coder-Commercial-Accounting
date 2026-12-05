import { z } from "zod";
import { dateOnly } from "./contracts";

const uuid = z.uuid();
const treasury = z.enum(["cash", "bank"]);
const amount = z.string().max(16);
const header = { reference: z.string().trim().min(1).max(36), date: dateOnly };
const allocation = z.strictObject({ invoiceId: uuid, amount });
const allocations = z.array(allocation).min(1).max(20);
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
  z.strictObject({ action: z.enum(["initialize", "upgrade"]) }),
  z.strictObject({ action: z.literal("add-party"), kind: z.enum(["customer", "supplier"]), name: z.string().trim().min(1).max(80) }),
  z.strictObject({ action: z.literal("party-terms"), id: uuid, termsDays: z.number().int().min(0).max(365), creditLimit: amount }),
  z.strictObject({ action: z.literal("tax"), rate: amount }),
  z.strictObject({ action: z.literal("settlement-tax"), receipt: amount, payment: amount }),
  z.strictObject({ action: z.literal("create"), document }),
  z.strictObject({ action: z.enum(["submit", "approve", "return", "post", "discard"]), id: uuid, version: z.number().int().min(1).max(1000000) }),
]);

export const commercialRequest = z.strictObject({ requestId: uuid, command: commercialCommand });
export const officeReview = z.strictObject({ requestId: uuid, companyId: uuid, documentId: uuid, done: z.boolean(), note: z.string().trim().min(1).max(600) });
