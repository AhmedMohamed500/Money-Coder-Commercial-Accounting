import { z } from "zod";

const identifier = z.string().regex(/^[A-Za-z0-9_-]{1,96}$/);
const timestamp = z.iso.datetime({ precision: 3 });
const identity = {
  version: z.literal(1),
  eventId: identifier,
  organizationId: identifier,
  documentId: identifier,
  reviewId: identifier,
  occurredAt: timestamp,
};
const reviewStatus = z.enum([
  "READY_FOR_REVIEW", "IN_REVIEW", "CORRECTION_REQUESTED", "RESUBMITTED", "APPROVED", "REJECTED",
]);

export const automationEventSchema = z.discriminatedUnion("event", [
  z.strictObject({
    ...identity,
    event: z.literal("document.review-status-changed"),
    previousStatus: reviewStatus,
    status: reviewStatus,
  }).refine(({ previousStatus, status }) => previousStatus !== status, { path: ["status"] }),
  z.strictObject({
    ...identity,
    event: z.literal("document.review-reminder-due"),
    recipientRole: z.enum(["ASSIGNED_ACCOUNTANT", "REVIEWER", "FINANCE_MANAGER"]),
    dueAt: timestamp,
  }).refine(({ occurredAt, dueAt }) => Date.parse(dueAt) >= Date.parse(occurredAt), { path: ["dueAt"] }),
]);

export type AutomationEvent = z.infer<typeof automationEventSchema>;
export type AutomationDeliveryResult = "ACCEPTED" | "DISABLED" | "TRANSIENT_FAILURE" | "PERMANENT_FAILURE";

export interface AutomationPort {
  // A provider must deduplicate its side effect on organizationId + eventId.
  deliver(event: Readonly<AutomationEvent>): Promise<AutomationDeliveryResult>;
}

export const disabledAutomationProvider: AutomationPort = {
  async deliver() { return "DISABLED"; },
};

export class MockAutomationProvider implements AutomationPort {
  readonly accepted: AutomationEvent[] = [];
  private readonly acceptedIds = new Set<string>();

  constructor(private readonly results: readonly AutomationDeliveryResult[] = []) {}

  async deliver(event: AutomationEvent): Promise<AutomationDeliveryResult> {
    const key = `${event.organizationId}:${event.eventId}`;
    if (this.acceptedIds.has(key)) return "ACCEPTED";
    const result = this.results[this.nextResult++] ?? "ACCEPTED";
    if (result === "ACCEPTED") {
      this.accepted.push({ ...event });
      this.acceptedIds.add(key);
    }
    return result;
  }

  private nextResult = 0;
}
