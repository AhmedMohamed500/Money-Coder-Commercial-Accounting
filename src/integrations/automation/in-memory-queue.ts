import {
  automationEventSchema,
  type AutomationDeliveryResult,
  type AutomationEvent,
  type AutomationPort,
} from "./port";

type DeliveryStatus = "QUEUED" | "SENDING" | "RETRY" | "ACCEPTED" | "DISABLED" | "CANCELLED" | "DEAD_LETTER";

type DeliveryRecord = {
  event: AutomationEvent;
  status: DeliveryStatus;
  availableAt: string;
  attempts: { at: string; result: AutomationDeliveryResult }[];
};

const retryDelayMs = 60_000;
const maximumAttempts = 3;

// Local acceptance implementation. A production worker must provide durable
// transactional enqueue, leases and idempotency across processes.
export class InMemoryAutomationQueue {
  private readonly records = new Map<string, DeliveryRecord>();

  constructor(private readonly provider: AutomationPort) {}

  enqueue(input: AutomationEvent): DeliveryRecord {
    const event = automationEventSchema.parse(input);
    const key = `${event.organizationId}:${event.eventId}`;
    const existing = this.records.get(key);
    if (existing) {
      if (JSON.stringify(existing.event) !== JSON.stringify(event)) throw new Error("Automation event ID already exists for this organization");
      return structuredClone(existing);
    }
    const record: DeliveryRecord = {
      event,
      status: "QUEUED",
      availableAt: event.event === "document.review-reminder-due" ? event.dueAt : event.occurredAt,
      attempts: [],
    };
    this.records.set(key, record);
    return structuredClone(record);
  }

  list(organizationId: string): DeliveryRecord[] {
    return [...this.records.values()]
      .filter(record => record.event.organizationId === organizationId)
      .map(record => structuredClone(record));
  }

  cancel(organizationId: string, eventId: string): boolean {
    const record = this.records.get(`${organizationId}:${eventId}`);
    if (!record || (record.status !== "QUEUED" && record.status !== "RETRY")) return false;
    record.status = "CANCELLED";
    return true;
  }

  async dispatchDue(now: Date): Promise<void> {
    const attemptedAt = now.toISOString();
    for (const record of this.records.values()) {
      if ((record.status !== "QUEUED" && record.status !== "RETRY") || record.availableAt > attemptedAt) continue;
      record.status = "SENDING";
      let result: AutomationDeliveryResult;
      try {
        result = await this.provider.deliver({ ...record.event });
      } catch {
        result = "TRANSIENT_FAILURE";
      }
      record.attempts.push({ at: attemptedAt, result });
      switch (result) {
        case "ACCEPTED":
        case "DISABLED":
          record.status = result;
          break;
        case "PERMANENT_FAILURE":
          record.status = "DEAD_LETTER";
          break;
        case "TRANSIENT_FAILURE":
          record.status = record.attempts.length >= maximumAttempts ? "DEAD_LETTER" : "RETRY";
          if (record.status === "RETRY") {
            const delay = retryDelayMs * 2 ** (record.attempts.length - 1);
            record.availableAt = new Date(now.getTime() + delay).toISOString();
          }
          break;
      }
    }
  }
}
