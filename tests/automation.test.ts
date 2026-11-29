import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { InMemoryAutomationQueue } from "@/integrations/automation/in-memory-queue";
import { automationEventSchema, disabledAutomationProvider, MockAutomationProvider, type AutomationEvent } from "@/integrations/automation/port";

const occurredAt = "2026-11-30T10:00:00.000Z";
const reviewChanged = {
  version: 1,
  event: "document.review-status-changed",
  eventId: "evt-demo-change",
  organizationId: "org-demo-a",
  documentId: "doc-demo-a",
  reviewId: "review-demo-a",
  occurredAt,
  previousStatus: "IN_REVIEW",
  status: "APPROVED",
} satisfies AutomationEvent;
const reminder = {
  version: 1,
  event: "document.review-reminder-due",
  eventId: "evt-demo-reminder",
  organizationId: "org-demo-a",
  documentId: "doc-demo-b",
  reviewId: "review-demo-b",
  occurredAt,
  dueAt: "2026-11-30T10:30:00.000Z",
  recipientRole: "FINANCE_MANAGER",
} satisfies AutomationEvent;

describe("document review automation", () => {
  it("keeps delivery disabled without a configured provider", async () => {
    const queue = new InMemoryAutomationQueue(disabledAutomationProvider);
    queue.enqueue(reviewChanged);
    await queue.dispatchDue(new Date(occurredAt));
    expect(queue.list(reviewChanged.organizationId)[0]).toMatchObject({
      status: "DISABLED", attempts: [{ at: occurredAt, result: "DISABLED" }],
    });
  });

  it("scopes event IDs per organization and rejects a conflicting event replay", async () => {
    const provider = new MockAutomationProvider();
    const queue = new InMemoryAutomationQueue(provider);
    const anotherOrganization = { ...reviewChanged, organizationId: "org-demo-b" };
    queue.enqueue(reviewChanged);
    queue.enqueue({ ...reviewChanged });
    queue.enqueue(anotherOrganization);
    expect(() => queue.enqueue({ ...reviewChanged, status: "REJECTED" })).toThrow("already exists");
    await queue.dispatchDue(new Date(occurredAt));
    await queue.dispatchDue(new Date(occurredAt));
    expect(provider.accepted).toEqual([reviewChanged, anotherOrganization]);
    expect(queue.list(reviewChanged.organizationId)).toHaveLength(1);
    expect(queue.list("unrelated-org")).toEqual([]);
  });

  it("does not accept document bytes, extra contact details, or invalid state events", () => {
    const queue = new InMemoryAutomationQueue(disabledAutomationProvider);
    const overshared = { ...reviewChanged, fileContents: "synthetic-document", email: "demo@example.invalid" };
    expect(() => queue.enqueue(overshared)).toThrow();
    expect(() => queue.enqueue({ ...reviewChanged, previousStatus: "APPROVED" })).toThrow();
    expect(() => queue.enqueue({ ...reminder, dueAt: "2026-11-30T09:00:00.000Z" })).toThrow();
    expect(queue.list(reviewChanged.organizationId)).toEqual([]);
  });

  it("waits for a reminder due date and allows only its scoped queued cancellation", async () => {
    const provider = new MockAutomationProvider();
    const queue = new InMemoryAutomationQueue(provider);
    queue.enqueue(reminder);
    const nextReminder = { ...reminder, eventId: "evt-demo-next", recipientRole: "REVIEWER" } as const;
    queue.enqueue(nextReminder);
    await queue.dispatchDue(new Date(occurredAt));
    expect(provider.accepted).toEqual([]);
    expect(queue.cancel("org-demo-b", reminder.eventId)).toBe(false);
    expect(queue.cancel(reminder.organizationId, nextReminder.eventId)).toBe(true);
    await queue.dispatchDue(new Date(reminder.dueAt));
    expect(provider.accepted).toEqual([reminder]);
    expect(queue.list(reminder.organizationId).map(delivery => delivery.status)).toEqual(["ACCEPTED", "CANCELLED"]);
  });

  it("retries only after the delay and records the outcome without provider content", async () => {
    const deliver = vi.fn()
      .mockRejectedValueOnce(new Error("provider returned sensitive context"))
      .mockResolvedValueOnce("ACCEPTED");
    const queue = new InMemoryAutomationQueue({ deliver });
    queue.enqueue(reviewChanged);
    await queue.dispatchDue(new Date(occurredAt));
    await queue.dispatchDue(new Date("2026-11-30T10:00:59.999Z"));
    expect(deliver).toHaveBeenCalledTimes(1);
    await queue.dispatchDue(new Date("2026-11-30T10:01:00.000Z"));
    const [record] = queue.list(reviewChanged.organizationId);
    expect(record.status).toBe("ACCEPTED");
    expect(record.attempts.map(attempt => attempt.result)).toEqual(["TRANSIENT_FAILURE", "ACCEPTED"]);
    expect(JSON.stringify(record)).not.toContain("sensitive context");
  });

  it("stops attempts for exhausted and permanent failures", async () => {
    const provider = new MockAutomationProvider([
      "TRANSIENT_FAILURE", "PERMANENT_FAILURE", "TRANSIENT_FAILURE", "TRANSIENT_FAILURE",
    ]);
    const queue = new InMemoryAutomationQueue(provider);
    queue.enqueue(reviewChanged);
    queue.enqueue({ ...reviewChanged, eventId: "evt-demo-permanent" });
    for (const minute of ["00", "01", "03", "10"]) {
      await queue.dispatchDue(new Date(`2026-11-30T10:${minute}:00.000Z`));
    }
    expect(queue.list(reviewChanged.organizationId).map(record => [record.status, record.attempts.length]))
      .toEqual([["DEAD_LETTER", 3], ["DEAD_LETTER", 1]]);
    expect(provider.accepted).toEqual([]);
  });

  it("claims a delivery once even when dispatch loops overlap", async () => {
    let complete!: (result: "ACCEPTED") => void;
    const deliver = vi.fn(() => new Promise<"ACCEPTED">(resolve => { complete = resolve; }));
    const queue = new InMemoryAutomationQueue({ deliver });
    queue.enqueue(reviewChanged);
    const first = queue.dispatchDue(new Date(occurredAt));
    await queue.dispatchDue(new Date(occurredAt));
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(queue.cancel(reviewChanged.organizationId, reviewChanged.eventId)).toBe(false);
    complete("ACCEPTED");
    await first;
    expect(queue.list(reviewChanged.organizationId)[0]).toMatchObject({ status: "ACCEPTED" });
  });
});

function runSyntheticWorkflow(file: string) {
  type Item = { json: Record<string, unknown> };
  type Node = { name: string; type: string; parameters: { jsCode?: string }; credentials?: unknown };
  type Connection = { node: string; type: string; index: number };
  const workflow = JSON.parse(readFileSync(new URL(`../docs/n8n/workflows/${file}`, import.meta.url), "utf8")) as {
    id: string;
    active: boolean;
    nodes: Node[];
    connections: Record<string, { main: Connection[][] }>;
  };
  expect(workflow.id).toMatch(/^[a-zA-Z0-9]{16}$/);
  expect(workflow.active).toBe(false);
  expect(workflow.nodes.map(node => node.type)).toEqual([
    "n8n-nodes-base.manualTrigger",
    ...Array<string>(workflow.nodes.length - 1).fill("n8n-nodes-base.code"),
  ]);
  expect(workflow.nodes.every(node => node.credentials === undefined)).toBe(true);
  const steps = new Map<string, Item[]>();
  let items: Item[] = [{ json: {} }];
  for (const [index, node] of workflow.nodes.entries()) {
    const next = workflow.nodes[index + 1];
    if (next) expect(workflow.connections[node.name].main).toEqual([[{ node: next.name, type: "main", index: 0 }]]);
    else expect(workflow.connections[node.name]).toBeUndefined();
    if (!node.parameters.jsCode) continue;
    // Evaluate the repository-owned synthetic Code nodes without n8n or network APIs.
    const input = JSON.stringify(items);
    const result = runInNewContext(`(() => { const $input = { all: () => ${input} }; ${node.parameters.jsCode} })()`, {}, {
      timeout: 500, contextCodeGeneration: { strings: false, wasm: false },
    });
    items = JSON.parse(JSON.stringify(result));
    steps.set(node.name, items);
  }
  return { items, steps };
}

describe("synthetic n8n exports", () => {
  it("emits a contract-valid review transition and records mock acceptance", () => {
    const { items, steps } = runSyntheticWorkflow("review-status.synthetic.json");
    const event = steps.get("Synthetic Review Event")?.[0].json;
    expect(automationEventSchema.parse(event)).toEqual(reviewChanged);
    expect(items[0].json).toMatchObject({ result: "SIMULATED_ACCEPTED", notificationSent: false });
  });

  it("only selects a due, queued reminder and keeps the fixture contract-valid", () => {
    const { items, steps } = runSyntheticWorkflow("pending-reminders.synthetic.json");
    const scheduled = steps.get("Synthetic Reminders") ?? [];
    expect(scheduled).toHaveLength(3);
    for (const item of scheduled) expect(automationEventSchema.safeParse(item.json.reminder).success).toBe(true);
    expect(items.map(item => item.json)).toEqual([{
      eventId: "evt-demo-assigned", organizationId: "org-demo-a", recipientRole: "ASSIGNED_ACCOUNTANT",
      result: "SIMULATED_DUE", notificationSent: false,
    }]);
  });

  it("stops synthetic bank processing at the manual-review boundary", () => {
    const { items } = runSyntheticWorkflow("bank-statement.future.synthetic.json");
    expect(items[0].json).toMatchObject({
      synthetic: true, bankProfileId: "bank-profile-demo", state: "AWAITING_HUMAN_APPROVAL", imported: false, posted: false,
      excelReview: { workbookGenerated: false, rows: [{ reference: "DEMO-001", amountMinor: 12500, currency: "EGP" }] },
    });
  });
});
