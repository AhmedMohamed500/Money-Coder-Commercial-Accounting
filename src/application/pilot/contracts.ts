import { z } from "zod";

export const dateOnly = z.iso.date().refine(value => value >= "1900-01-01" && value <= "2199-12-31");
export const currencies = ["EGP", "USD", "EUR", "GBP", "SAR", "AED"] as const;
export const accountClasses = ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"] as const;
export const reportKinds = ["journal", "ledger", "trial", "income", "position", "dashboard"] as const;
export type ReportKind = typeof reportKinds[number];

const uuid = z.uuid();
const text = (max: number) => z.string().trim().min(1).max(max);
const minor = z.string().regex(/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/);
export function toMinor(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
}
export function moneyString(value: bigint) {
  const hundred = BigInt(100);
  const absolute = value < BigInt(0) ? -value : value;
  return (value < BigInt(0) ? "-" : "") + absolute / hundred + "." + (absolute % hundred).toString().padStart(2, "0");
}

const draft = {
  reference: z.string().trim().min(1).max(48).regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/).transform(value => value.toUpperCase()),
  date: dateOnly,
  description: text(500),
  documentId: uuid.nullable(),
  lines: z.array(z.strictObject({ accountId: uuid, debit: minor, credit: minor })).min(2).max(24),
};
const identity = { journalId: uuid, version: z.number().int().min(1).max(1_000_000) };

export const pilotCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("setup"), name: text(100), start: dateOnly, end: dateOnly }),
  z.strictObject({ action: z.literal("period"), name: text(100), start: dateOnly, end: dateOnly }),
  z.strictObject({ action: z.literal("close"), periodId: uuid }),
  z.strictObject({ action: z.literal("account"), code: z.string().trim().min(1).max(24).regex(/^[A-Za-z0-9][A-Za-z0-9.-]*$/).transform(value => value.toUpperCase()), name: text(120), class: z.enum(accountClasses),
    normalSide: z.enum(["DEBIT", "CREDIT"]), parentId: uuid.nullable(), postable: z.boolean() }),
  z.strictObject({ action: z.literal("accountState"), accountId: uuid, active: z.boolean() }),
  z.strictObject({ action: z.literal("draft"), ...draft }),
  z.strictObject({ action: z.literal("edit"), ...identity, ...draft }),
  z.strictObject({ action: z.literal("submit"), ...identity }),
  z.strictObject({ action: z.literal("approve"), ...identity, note: text(600).optional() }),
  z.strictObject({ action: z.literal("reject"), ...identity, note: text(600) }),
  z.strictObject({ action: z.literal("post"), ...identity }),
  z.strictObject({ action: z.literal("reverse"), journalId: uuid, date: dateOnly, description: text(500) }),
  z.strictObject({ action: z.literal("documentReview"), documentId: uuid, status: z.enum(["REVIEWED", "NEEDS_CHANGES"]), note: text(600) }),
]);

export type PilotCommand = z.infer<typeof pilotCommand>;

export const reportFilters = z.strictObject({
  period: uuid.optional(),
  account: uuid.optional(),
  journal: uuid.optional(),
  report: z.enum(reportKinds).default("dashboard"),
  format: z.enum(["json", "csv"]).default("json"),
  after: z.string().regex(/^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}:[1-9]\d{0,2}$/).optional(),
});
