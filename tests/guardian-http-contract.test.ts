import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HttpGuardianAdapter } from "../src/data/adapters/http/http-guardian-adapter";
import type { FinancialImportInputV1 } from "../src/contracts/guardian-v1";
import { ERP_POSTING_REFERENCE, sourceFingerprint } from "../scripts/contracts/mock-guardian-state";
import { startMockGuardianServer } from "../scripts/contracts/mock-guardian-server";
import { createGuardianContract } from "../scripts/contracts/openapi-validation";
import { createValidatedLoopbackTransport } from "../scripts/contracts/validated-loopback-transport";

const org = "org-nile";
const contract = createGuardianContract();
const root = `/api/v1/organizations/${org}/financial-imports`;
const createInput = (label: string, sourceType: FinancialImportInputV1["sourceType"] = "EXCEL") => ({
  sourceType, sourceLabel: label, sourceFingerprint: sourceFingerprint(label),
});
const mutations = (seed: string) => ({ idempotencyKey: `guardian-contract-${seed}` });
const opts = (seed: string, revision: number) => ({ ...mutations(seed), revision });
const mappings = { accountMappings: { BANK: `${org}-account-bank`, REVENUE: `${org}-account-revenue` } };

describe("Guardian OpenAPI over actual loopback HTTP", () => {
  let mock: Awaited<ReturnType<typeof startMockGuardianServer>>;
  let wire: ReturnType<typeof createValidatedLoopbackTransport>;
  let api: HttpGuardianAdapter;
  let time: number;

  beforeEach(async () => {
    time = 0;
    mock = await startMockGuardianServer({ contract, clock: () => time });
    wire = createValidatedLoopbackTransport(mock.origin, contract, "mock-nile");
    api = new HttpGuardianAdapter(wire.transport);
  });

  afterEach(async () => { await mock?.close(); });

  async function confirm(label: string, input: FinancialImportInputV1 = createInput(label)) {
    const created = await api.createFinancialImport(org, input, mutations(`${label}-create`));
    const mapped = await api.saveImportMappings(created.id, mappings, opts(`${label}-map`, created.revision));
    const validated = await api.validateFinancialImport(created.id, opts(`${label}-validate`, mapped.revision));
    return api.confirmFinancialImport(created.id, opts(`${label}-confirm`, validated.revision));
  }

  async function finding(label: string, source: FinancialImportInputV1["sourceType"] = "EXCEL") {
    const snapshot = await confirm(label, createInput(label, source));
    const run = await api.runFinancialControls(snapshot.id, mutations(label + "-run"));
    const item = (await api.listControlFindings(org, { severity: "HIGH", status: "DETECTED" })).data.find(f => f.id === run.results[0].findingId)!;
    return { snapshot, run, item };
  }

  it("accepts typed JSON and returns the documented status and decimal strings", async () => {
    const created = await wire.exchange({ method: "POST", path: root, body: createInput("exact"), headers: { "Idempotency-Key": mutations("exact").idempotencyKey } });
    expect(created.status).toBe(202);
    expect(created.data).toMatchObject({ organizationId: org, status: "LOADED", revision: 1 });
    const snapshot = await confirm("valid-amount");
    expect(snapshot).toMatchObject({ totals: { debit: "125.00", credit: "125.00", records: 2 }, mappingVersion: 2, version: 1 });
    const operation = contract.match("POST", "/api/v1/financial-imports/test/confirm")!;
    expect(() => contract.validateResponse(operation, 201, { ...snapshot, totals: { ...snapshot.totals, debit: 125 } })).toThrow(/string/);
    expect(() => contract.validateResponse(operation, 204, null)).toThrow(/not documented/);
  });

  it.each([
    ["missing required source identity", { sourceType: "EXCEL", sourceLabel: "Missing fingerprint" }],
    ["unsupported source enum", { ...createInput("wrong-type"), sourceType: "SECRET" }],
    ["wrong field type", { ...createInput("wrong-label"), sourceLabel: 42 }],
    ["cross-tenant field injection is rejected by the request schema", { ...createInput("extra"), organizationId: "org-delta" }],
    ["partial ERP link", { ...createInput("partial-erp", "ODOO"), correctsFindingId: "one-sided" }],
  ])("rejects %s with a typed error", async (_name, body) => {
    const response = await wire.exchange({ method: "POST", path: root, headers: { "Idempotency-Key": mutations("reject").idempotencyKey }, body });
    expect(response.status).toBe(422);
    expect(response.data).toMatchObject({ error: { code: "CONTRACT_VALIDATION", requestId: response.requestId, details: { issues: expect.any(Array) } } });
    expect((await api.listFinancialImports(org)).data).toEqual([]);
  });

  it("rejects missing idempotency and revision headers, malformed JSON and invalid queries", async () => {
    expect((await wire.exchange({ method: "POST", path: root, body: createInput("missing-header") })).status).toBe(422);
    expect((await wire.exchange({ method: "POST", path: root, headers: { "Idempotency-Key": mutations("malformed").idempotencyKey }, rawBody: "{" })).status).toBe(422);
    for (const query of ["?limit=101", "?limit=0", "?limit=1&limit=2", "?unexpected=1"]) {
      expect((await wire.exchange({ method: "GET", path: root + query })).status).toBe(422);
    }
    const input = await api.createFinancialImport(org, createInput("missing-revision"), mutations("missing-revision"));
    const response = await wire.exchange({ method: "PUT", path: `/api/v1/financial-imports/${input.id}/mappings`, headers: { "Idempotency-Key": mutations("map").idempotencyKey }, body: mappings });
    expect(response.status).toBe(422);
  });

  it("paginates with collection- and tenant-scoped cursors", async () => {
    await api.createFinancialImport(org, createInput("page-one"), mutations("page-one"));
    await api.createFinancialImport(org, createInput("page-two"), mutations("page-two"));
    const initial = await api.listFinancialImports(org, { limit: 1 });
    expect(initial.page).toMatchObject({ total: 2, cursor: null, limit: 1, nextCursor: expect.any(String) });
    const cursor = initial.page.nextCursor!;
    const next = await api.listFinancialImports(org, { limit: 1, cursor });
    expect(next.data[0].id).not.toBe(initial.data[0].id);
    expect(next.page.nextCursor).toBeNull();
    await expect(api.listFinancialSnapshots(org, { cursor })).rejects.toMatchObject({ code: "INVALID_CURSOR" });
    const delta = new HttpGuardianAdapter(createValidatedLoopbackTransport(mock.origin, contract, "mock-delta").transport);
    await delta.createFinancialImport("org-delta", createInput("page-one"), mutations("page-one"));
    await delta.createFinancialImport("org-delta", createInput("page-two"), mutations("page-two"));
    await expect(delta.listFinancialImports("org-delta", { cursor })).rejects.toMatchObject({ code: "INVALID_CURSOR" });
  });

  it("simulates authentication, tenant scope and read-only permission failures", async () => {
    const guest = createValidatedLoopbackTransport(mock.origin, contract);
    expect((await guest.exchange({ method: "GET", path: root })).status).toBe(401);
    const reader = createValidatedLoopbackTransport(mock.origin, contract, "mock-nile-reader");
    expect((await reader.exchange({ method: "GET", path: root })).status).toBe(200);
    expect((await reader.exchange({ method: "POST", path: root, body: createInput("reader"), headers: { "Idempotency-Key": mutations("reader").idempotencyKey } })).status).toBe(403);
    const { snapshot, run, item } = await finding("tenant-scoped");
    const delta = new HttpGuardianAdapter(createValidatedLoopbackTransport(mock.origin, contract, "mock-delta").transport);
    for (const request of [
      () => delta.listFinancialImports(org),
      () => delta.getControlRun(run.id),
      () => delta.saveImportMappings(snapshot.batchId, mappings, opts("foreign-batch", 1)),
      () => delta.runFinancialControls(snapshot.id, mutations("foreign-snapshot")),
      () => delta.createAgentRun(item.id, { agentType: "BANK_AGENT" }, mutations("foreign-finding")),
    ]) await expect(request()).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await delta.listControlFindings("org-delta")).data).toEqual([]);
  });

  it("replays exact idempotent commands and distinguishes reused keys from duplicate imports", async () => {
    const input = createInput("same");
    const options = mutations("same");
    const first = await api.createFinancialImport(org, input, options);
    expect(await api.createFinancialImport(org, input, options)).toEqual(first);
    await expect(api.createFinancialImport(org, { ...input, sourceLabel: "Different payload" }, options)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(api.createFinancialImport(org, { ...input, sourceLabel: "Another label" }, mutations("duplicate-fingerprint"))).rejects.toMatchObject({ code: "DUPLICATE_IMPORT" });
    expect((await api.listFinancialImports(org)).page.total).toBe(1);
  });

  it("checks revision conflicts and stable validation codes without mutating rejected requests", async () => {
    const created = await api.createFinancialImport(org, createInput("revision"), mutations("revision"));
    await expect(api.saveImportMappings(created.id, mappings, opts("stale", 8))).rejects.toMatchObject({ code: "REVISION_CONFLICT", details: { currentRevision: 1 } });
    await expect(api.saveImportMappings(created.id, { accountMappings: { BANK: "org-delta-account-bank" } }, opts("wrong-account", 1))).rejects.toMatchObject({ code: "ACCOUNT_MAPPING_INVALID" });
    const mapped = await api.saveImportMappings(created.id, { accountMappings: { BANK: `${org}-account-bank` } }, opts("one-map", 1));
    expect(await api.saveImportMappings(created.id, { accountMappings: { BANK: `${org}-account-bank` } }, opts("one-map", 1))).toEqual(mapped);
    const validated = await api.validateFinancialImport(created.id, opts("invalid-row", mapped.revision));
    expect(validated).toMatchObject({ acceptedRows: 0, rejectedRows: 2, errorReport: [{ recordId: expect.any(String), errors: ["UNMAPPED_ACCOUNT"] }] });
    await expect(api.confirmFinancialImport(created.id, opts("invalid-confirm", validated.revision))).rejects.toMatchObject({ code: "NO_VALID_RECORDS" });
    expect((await api.listFinancialSnapshots(org)).page.total).toBe(0);
  });

  it("versions snapshots, freezes confirmed mappings and links a stable finding across reruns", async () => {
    const { snapshot, run, item } = await finding("first-snapshot");
    const next = await confirm("second-snapshot");
    expect(next).toMatchObject({ version: 2, supersedesSnapshotId: snapshot.id });
    const original = (await api.listFinancialSnapshots(org)).data[0];
    expect(original).toEqual(snapshot);
    await expect(api.saveImportMappings(snapshot.batchId, mappings, opts("frozen", 4))).rejects.toMatchObject({ code: "INVALID_STATE" });
    expect(await api.getControlRun(run.id)).toEqual(run);
    const rerun = await api.runFinancialControls(next.id, mutations("second-control"));
    expect(rerun.results[0].findingId).toBe(item.id);
    const findings = (await api.listControlFindings(org)).data;
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ duplicateFingerprint: item.duplicateFingerprint, amountUnderReview: "125.00" });
  });

  it("requires a valid assignment payload and verifies posted internal correction evidence", async () => {
    const { item } = await finding("internal-path");
    const invalidAssign = await wire.exchange({
      method: "POST", path: `/api/v1/findings/${item.id}/transitions`, headers: { "Idempotency-Key": mutations("no-assignee").idempotencyKey, "If-Match": '"1"' },
      body: { toStatus: "ASSIGNED", reason: "Missing assignee" },
    });
    expect(invalidAssign.status).toBe(422);
    const assigned = await api.transitionControlFinding(item.id, { toStatus: "ASSIGNED", reason: "Human review", assigneeId: `${org}-synthetic-reviewer` }, opts("assign", item.revision));
    await expect(api.revalidateControlFinding(item.id, { mode: "INTERNAL", journalId: "unposted" }, opts("bad-journal", assigned.revision))).rejects.toMatchObject({ code: "CORRECTION_EVIDENCE_INVALID" });
    const verified = await api.revalidateControlFinding(item.id, { mode: "INTERNAL", journalId: `${org}-synthetic-posted-correction` }, opts("internal-proof", assigned.revision));
    expect(verified).toMatchObject({ outcome: "PASSED", finding: { status: "RESOLVED", revalidationRunId: verified.controlRunId }, evidence: [{ kind: "JOURNAL" }] });
  });

  it("requires exact ERP evidence, revalidates with a newer snapshot, and reopens after rollback", async () => {
    const { snapshot, item } = await finding("erp-before", "ODOO");
    const corrected = await confirm("erp-after", {
      ...createInput("erp-after", "ODOO"), correctsFindingId: item.id, correctsSnapshotId: snapshot.id,
    });
    const externalEvidence = { snapshotId: corrected.id, sourcePostingReference: ERP_POSTING_REFERENCE, recordIds: corrected.recordIds };
    await expect(api.revalidateControlFinding(item.id, { mode: "EXTERNAL_ERP", externalEvidence: { ...externalEvidence, recordIds: [snapshot.recordIds[0]] } }, opts("bad-erp", item.revision))).rejects.toMatchObject({ code: "CORRECTION_EVIDENCE_INVALID" });
    const correctedRun = await api.revalidateControlFinding(item.id, { mode: "EXTERNAL_ERP", externalEvidence }, opts("valid-erp", item.revision));
    expect(correctedRun.evidence.map(record => record.referenceId)).toEqual(corrected.recordIds);
    expect((await api.getControlRun(correctedRun.controlRunId)).snapshotId).toBe(corrected.id);
    const rollback = await api.rollbackFinancialImport(corrected.batchId, "Withdraw synthetic proof", opts("rollback", 4));
    expect(rollback.status).toBe("ROLLED_BACK");
    expect((await api.listControlFindings(org, { status: "REOPENED" })).data.map(row => row.id)).toEqual([item.id]);
  });

  it("cancels active runs idempotently and retries with a new run without completing the cancelled run", async () => {
    const { item } = await finding("agent");
    const run = await api.createAgentRun(item.id, { agentType: "BANK_AGENT" }, mutations("agent-start"));
    expect(await api.getAgentRun(run.id)).toEqual(run);
    await expect(api.createAgentRun(item.id, { agentType: "BANK_AGENT", retryOf: run.id }, mutations("retry-active"))).rejects.toMatchObject({ code: "RETRY_NOT_ALLOWED" });
    await expect(api.cancelAgentRun(run.id, opts("cancel-stale", 99))).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
    const cancellation = opts("cancel-agent", run.revision);
    const cancelled = await api.cancelAgentRun(run.id, cancellation);
    expect(cancelled).toMatchObject({ status: "CANCELLED", revision: 2 });
    expect(await api.cancelAgentRun(run.id, cancellation)).toEqual(cancelled);
    time += 300;
    expect(await api.getAgentRun(run.id)).toEqual(cancelled);
    const retried = await api.createAgentRun(item.id, { agentType: "BANK_AGENT", retryOf: run.id }, mutations("retry-agent"));
    expect(retried.id).not.toBe(run.id);
    expect(retried.retryOf).toBe(run.id);
    time += 300;
    expect(await api.getAgentRun(retried.id)).toMatchObject({ status: "COMPLETED", tools: [{ status: "COMPLETED" }] });
  });

  it("returns typed failed tool details and keeps a successful retry separate", async () => {
    const { item } = await finding("agent-failure");
    const failed = await api.createAgentRun(item.id, { agentType: "EXPENSE_AGENT" }, mutations("agent-fail-start"));
    time += 300;
    expect(await api.getAgentRun(failed.id)).toMatchObject({ status: "FAILED", error: { error: { code: "MOCK_TOOL_FAILED" } }, tools: [{ status: "FAILED" }] });
    const retry = await api.createAgentRun(item.id, { agentType: "EXPENSE_AGENT", retryOf: failed.id }, mutations("retry-failed-agent"));
    time += 300;
    expect(await api.getAgentRun(retry.id)).toMatchObject({ status: "COMPLETED", retryOf: failed.id });
  });

  it("prevents the test transport from contacting other origins", async () => {
    expect(() => createValidatedLoopbackTransport("https://api.example.invalid", contract)).toThrow(/loopback/);
    await expect(wire.exchange({ method: "GET", path: "https://api.example.invalid/api/v1/organizations" })).rejects.toThrow(/External/);
  });
});
