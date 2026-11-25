import { createHash } from "node:crypto";
import { isExternalErpSource } from "../../src/domain/financial-twin/types";
import type {
  AccountMappingInputV1, AgentRunInputV1, AgentRunV1, ControlFindingV1, ControlRunV1,
  FinancialImportBatchV1, FinancialImportInputV1, FinancialSnapshotV1, FindingTransitionInputV1,
  GuardianEvidenceV1, RevalidationInputV1, RevalidationResultV1,
} from "../../src/contracts/guardian-v1";
import type { PageV1 } from "../../src/contracts/v1";
import type { GuardianOperationId } from "./openapi-validation";

export const mockActors = {
  "mock-nile": { organizationId: "org-nile", canWrite: true },
  "mock-nile-reader": { organizationId: "org-nile", canWrite: false },
  "mock-delta": { organizationId: "org-delta", canWrite: true },
} as const;
export type MockActor = typeof mockActors[keyof typeof mockActors];
export const ERP_POSTING_REFERENCE = "synthetic-erp-posting-001";

export class MockFailure extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: Record<string, unknown>) {
    super(message);
    this.name = "MockFailure";
  }
}

interface Command {
  operation: GuardianOperationId;
  path: Record<string, string>;
  query: Record<string, string | number>;
  actor: MockActor;
  revision?: string;
  body: unknown;
}
export interface MockReply { status: number; payload: unknown }

const stamp = "2026-11-24T10:00:00.000Z";
const reply = (status: number, payload: unknown): MockReply => ({ status, payload });
const conflict = (code: string, message: string): never => { throw new MockFailure(409, code, message); };
const invalid = (code: string, message: string): never => { throw new MockFailure(422, code, message); };
const notFound = (): never => { throw new MockFailure(404, "NOT_FOUND", "Resource not found."); };

export function sourceFingerprint(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

function own<T extends { organizationId: string }>(records: Map<string, T>, id: string, organizationId: string): T {
  const record = records.get(id);
  return record?.organizationId === organizationId ? record : notFound();
}

function requireRevision(expected: string | undefined, actual: number) {
  if (Number(expected?.replaceAll('"', "")) !== actual) {
    throw new MockFailure(409, "REVISION_CONFLICT", "Reload the resource before retrying.", { currentRevision: actual });
  }
}

function page<T>(rows: T[], query: Command["query"], scope: string): PageV1<T> {
  const limit = Number(query.limit ?? 25);
  const cursor = typeof query.cursor === "string" ? query.cursor : null;
  const encode = (offset: number) => Buffer.from(`${scope}:${offset}`).toString("base64url");
  const offset = cursor ? Number(Buffer.from(cursor, "base64url").toString("utf8").split(":").at(-1)) : 0;
  if (cursor !== null && (!Number.isSafeInteger(offset) || offset < 0 || offset >= rows.length || encode(offset) !== cursor)) {
    invalid("INVALID_CURSOR", "This cursor does not apply to the requested collection.");
  }
  return { data: rows.slice(offset, offset + limit), page: { cursor, nextCursor: offset + limit < rows.length ? encode(offset + limit) : null, limit, total: rows.length } };
}

export function createMockGuardianState(clock: () => number = Date.now) {
  const imports = new Map<string, FinancialImportBatchV1>();
  const snapshots = new Map<string, FinancialSnapshotV1>();
  const runs = new Map<string, ControlRunV1>();
  const findings = new Map<string, ControlFindingV1>();
  const agentRuns = new Map<string, AgentRunV1>();
  const agentStart = new Map<string, number>();
  let serial = 0;
  const next = (noun: string) => `mock-${noun}-${++serial}`;

  function latestSnapshot(org: string) {
    return [...snapshots.values()].filter(item => item.organizationId === org).at(-1);
  }

  function createImport(org: string, input: FinancialImportInputV1) {
    if (input.correctsFindingId !== undefined) {
      const finding = own(findings, input.correctsFindingId, org);
      const prior = own(snapshots, input.correctsSnapshotId, org);
      const priorBatch = own(imports, prior.batchId, org);
      if (!isExternalErpSource(input.sourceType) || priorBatch.sourceType !== input.sourceType || finding.snapshotId !== prior.id) {
        invalid("CORRECTION_LINK_MISMATCH", "The correction must point to the original ERP finding and source snapshot.");
      }
    }
    if ([...imports.values()].some(item => item.organizationId === org && item.sourceType === input.sourceType && item.sourceFingerprint === input.sourceFingerprint)) {
      conflict("DUPLICATE_IMPORT", "The source fingerprint is already registered.");
    }
    const batch: FinancialImportBatchV1 = {
      ...input, id: next("import"), organizationId: org, status: "LOADED", revision: 1, mappingVersion: 1,
      accountMappings: {}, createdAt: stamp, freshnessDate: "2026-11-24",
      acceptedRows: 0, rejectedRows: 0, duplicateRows: 0, errorReport: [],
    };
    imports.set(batch.id, batch);
    return batch;
  }

  function modifyImport(cmd: Command, org: string) {
    const previous = own(imports, cmd.path.importId, org);
    requireRevision(cmd.revision, previous.revision);
    const batch = { ...previous, revision: previous.revision + 1 };
    switch (cmd.operation) {
      case "saveImportMappings": {
        if (!["LOADED", "MAPPED", "VALIDATED"].includes(batch.status)) conflict("INVALID_STATE", "The import mapping is frozen.");
        const { accountMappings } = cmd.body as AccountMappingInputV1;
        const accounts = new Set([`${org}-account-bank`, `${org}-account-revenue`]);
        if (Object.values(accountMappings).some(value => !accounts.has(value))) invalid("ACCOUNT_MAPPING_INVALID", "Use an available posting account in the active organization.");
        Object.assign(batch, { status: "MAPPED", accountMappings, mappingVersion: batch.mappingVersion + 1, acceptedRows: 0, rejectedRows: 0, duplicateRows: 0, errorReport: [] });
        break;
      }
      case "validateFinancialImport": {
        if (batch.status !== "MAPPED") conflict("INVALID_STATE", "Map the import before validation.");
        const missing = ["BANK", "REVENUE"].filter(key => !Object.hasOwn(batch.accountMappings, key));
        batch.status = "VALIDATED";
        batch.acceptedRows = missing.length ? 0 : 2;
        batch.rejectedRows = 2 - batch.acceptedRows;
        batch.errorReport = missing.map(key => ({ recordId: `${batch.id}-${key}`, errors: ["UNMAPPED_ACCOUNT"] }));
        break;
      }
      case "confirmFinancialImport": {
        if (batch.status !== "VALIDATED") conflict("INVALID_STATE", "Validate the import before confirmation.");
        if (!batch.acceptedRows) invalid("NO_VALID_RECORDS", "No accepted rows are available.");
        batch.status = "CONFIRMED";
        imports.set(batch.id, batch);
        const previousSnapshot = latestSnapshot(org);
        const snapshot: FinancialSnapshotV1 = {
          id: next("snapshot"), organizationId: org, batchId: batch.id, financialPeriodId: `${org}-2026`,
          version: (previousSnapshot?.version ?? 0) + 1, mappingVersion: batch.mappingVersion,
          sourceVersions: [batch.sourceFingerprint], currency: "EGP", validationStatus: "VALID",
          dataCoverage: { accepted: 2, rejected: 0, total: 2 }, totals: { debit: "125.00", credit: "125.00", records: 2 },
          recordIds: [`${batch.id}-BANK`, `${batch.id}-REVENUE`], createdAt: stamp,
          supersedesSnapshotId: previousSnapshot?.id,
        };
        snapshots.set(snapshot.id, snapshot);
        return reply(201, snapshot);
      }
      case "rollbackFinancialImport": {
        if (batch.status !== "CONFIRMED") conflict("INVALID_STATE", "Only a confirmed import can be rolled back.");
        batch.status = "ROLLED_BACK";
        batch.rollbackReason = (cmd.body as { reason: string }).reason;
        for (const finding of findings.values()) {
          const evidenceRun = finding.revalidationRunId && runs.get(finding.revalidationRunId);
          if (finding.status === "RESOLVED" && evidenceRun && snapshots.get(evidenceRun.snapshotId)?.batchId === batch.id) {
            findings.set(finding.id, { ...finding, status: "REOPENED", revision: finding.revision + 1 });
          }
        }
        break;
      }
    }
    imports.set(batch.id, batch);
    return reply(200, batch);
  }

  function recordRun(snapshot: FinancialSnapshotV1, status: "FINDING" | "PASSED", evidence: GuardianEvidenceV1[], findingId?: string) {
    const run: ControlRunV1 = {
      id: next("control-run"), organizationId: snapshot.organizationId, snapshotId: snapshot.id, status: "COMPLETED",
      startedAt: stamp, completedAt: stamp, results: [{
        ruleId: "BNK-001", ruleVersion: "1.1.0", status, explanation: status === "PASSED" ? "Synthetic correction confirmed." : "Synthetic bank posting missing.",
        evidence, findingId,
      }],
    };
    runs.set(run.id, run);
    return run;
  }

  function executeControls(org: string, id: string) {
    const snapshot = own(snapshots, id, org);
    const batch = own(imports, snapshot.batchId, org);
    if (batch.status !== "CONFIRMED") conflict("INVALID_STATE", "This snapshot was withdrawn.");
    const evidence = snapshot.recordIds.map<GuardianEvidenceV1>(referenceId => ({ kind: "SOURCE_RECORD", referenceId, label: "Synthetic source record" }));
    if (batch.correctsFindingId) return recordRun(snapshot, "PASSED", evidence);
    const duplicateFingerprint = `${org}:${batch.sourceType}:BNK-001:synthetic-bank-001`;
    const earlier = [...findings.values()].find(item => item.duplicateFingerprint === duplicateFingerprint);
    const resolvedAgainst = earlier?.revalidationRunId ? runs.get(earlier.revalidationRunId) : undefined;
    const proof = resolvedAgainst ? snapshots.get(resolvedAgainst.snapshotId) : undefined;
    const currentEvidence = earlier ? snapshots.get(earlier.snapshotId) : undefined;
    const historical = (currentEvidence?.version ?? 0) > snapshot.version || (proof?.version ?? 0) > snapshot.version;
    if (earlier && (historical || earlier.snapshotId === snapshot.id)) {
      return recordRun(snapshot, earlier.status === "RESOLVED" && !historical ? "PASSED" : "FINDING", evidence, earlier.id);
    }
    const finding: ControlFindingV1 = {
      id: earlier?.id ?? next("finding"), organizationId: org, snapshotId: snapshot.id, ruleId: "BNK-001",
      ruleVersion: "1.1.0", revision: (earlier?.revision ?? 0) + 1, duplicateFingerprint,
      status: earlier?.status === "RESOLVED" ? "REOPENED" : earlier?.status ?? "DETECTED", severity: "HIGH",
      evidence, explanation: "Synthetic bank posting missing.", amountUnderReview: "125.00", currency: "EGP",
    };
    findings.set(finding.id, finding);
    return recordRun(snapshot, "FINDING", evidence, finding.id);
  }

  function revalidate(org: string, finding: ControlFindingV1, input: RevalidationInputV1): RevalidationResultV1 {
    const initial = own(snapshots, finding.snapshotId, org);
    const initialBatch = own(imports, initial.batchId, org);
    if (initialBatch.status !== "CONFIRMED") conflict("INVALID_STATE", "The original snapshot was withdrawn.");
    let evidence: GuardianEvidenceV1[];
    let proof = initial;
    if (input.mode === "INTERNAL") {
      if (isExternalErpSource(initialBatch.sourceType) || input.journalId !== `${org}-synthetic-posted-correction`) {
        invalid("CORRECTION_EVIDENCE_INVALID", "The fixture requires a matching posted internal journal.");
      }
      evidence = [{ kind: "JOURNAL", referenceId: input.journalId, label: "Synthetic posted correction" }];
    } else {
      const external = input.externalEvidence;
      proof = own(snapshots, external.snapshotId, org);
      const batch = own(imports, proof.batchId, org);
      const correctRecords = external.recordIds.length === proof.recordIds.length && external.recordIds.every(item => proof.recordIds.includes(item));
      if (!isExternalErpSource(initialBatch.sourceType) || batch.sourceType !== initialBatch.sourceType || batch.status !== "CONFIRMED"
        || batch.correctsFindingId !== finding.id || batch.correctsSnapshotId !== initial.id || proof.version <= initial.version
        || external.sourcePostingReference !== ERP_POSTING_REFERENCE || !correctRecords) {
        invalid("CORRECTION_EVIDENCE_INVALID", "Use the linked, confirmed ERP correction snapshot and its exact source records.");
      }
      evidence = proof.recordIds.map(referenceId => ({ kind: "SOURCE_RECORD", referenceId, label: "Synthetic ERP posting evidence", details: { postingReference: ERP_POSTING_REFERENCE } }));
    }
    const run = recordRun(proof, "PASSED", evidence, finding.id);
    const resolved: ControlFindingV1 = { ...finding, status: "RESOLVED", revision: finding.revision + 1, revalidationRunId: run.id };
    findings.set(finding.id, resolved);
    return { outcome: "PASSED", controlRunId: run.id, finding: resolved, evidence };
  }

  function readAgent(org: string, id: string) {
    const run = own(agentRuns, id, org);
    if (run.status !== "RUNNING" || clock() - (agentStart.get(id) ?? 0) < 250) return run;
    const failed = run.agentType === "EXPENSE_AGENT" && !run.retryOf;
    const completed: AgentRunV1 = {
      ...run, revision: run.revision + 1, status: failed ? "FAILED" : "COMPLETED", completedAt: stamp,
      output: failed ? undefined : "Synthetic read-only agent analysis.",
      evidence: failed ? undefined : own(findings, run.findingId, org).evidence,
      error: failed ? { error: { code: "MOCK_TOOL_FAILED", message: "Synthetic tool failure.", requestId: run.id } } : undefined,
      tools: [{ tool: "read_finding_evidence", status: failed ? "FAILED" : "COMPLETED", outputSummary: failed ? "Synthetic failure" : "Synthetic evidence read", durationMs: 250 }],
    };
    agentRuns.set(id, completed);
    return completed;
  }

  function handle(cmd: Command): MockReply {
    const org = cmd.actor.organizationId;
    const { operation, path, query } = cmd;
    if (path.organizationId && path.organizationId !== org) notFound();
    switch (operation) {
      case "listFinancialImports": return reply(200, page([...imports.values()].filter(item => item.organizationId === org), query, `${org}:imports`));
      case "createFinancialImport": return reply(202, createImport(org, cmd.body as FinancialImportInputV1));
      case "saveImportMappings":
      case "validateFinancialImport":
      case "confirmFinancialImport":
      case "rollbackFinancialImport": return modifyImport(cmd, org);
      case "listFinancialSnapshots": return reply(200, page([...snapshots.values()].filter(item => item.organizationId === org), query, `${org}:snapshots`));
      case "runFinancialControls": return reply(202, executeControls(org, path.snapshotId));
      case "getControlRun": return reply(200, own(runs, path.runId, org));
      case "listControlFindings": {
        const visible = [...findings.values()].filter(item => item.organizationId === org
          && (!query.status || query.status === item.status) && (!query.severity || query.severity === item.severity));
        return reply(200, page(visible, query, `${org}:findings:${query.status ?? ""}:${query.severity ?? ""}`));
      }
      case "transitionControlFinding": {
        const finding = own(findings, path.findingId, org);
        requireRevision(cmd.revision, finding.revision);
        if (!["DETECTED", "ASSIGNED", "UNDER_INVESTIGATION", "REOPENED", "ESCALATED"].includes(finding.status)) {
          conflict("INVALID_STATE", "The finding is not eligible for manual transition.");
        }
        const input = cmd.body as FindingTransitionInputV1;
        if (input.assigneeId && input.assigneeId !== `${org}-synthetic-reviewer`) invalid("ASSIGNEE_INVALID", "Choose the synthetic reviewer for this organization.");
        const result = { ...finding, revision: finding.revision + 1, status: input.toStatus, assigneeId: input.assigneeId ?? finding.assigneeId };
        findings.set(result.id, result);
        return reply(200, result);
      }
      case "revalidateControlFinding": {
        const finding = own(findings, path.findingId, org);
        requireRevision(cmd.revision, finding.revision);
        if (finding.status === "RESOLVED") conflict("INVALID_STATE", "This finding is already resolved.");
        return reply(200, revalidate(org, finding, cmd.body as RevalidationInputV1));
      }
      case "createAgentRun": {
        const finding = own(findings, path.findingId, org);
        const input = cmd.body as AgentRunInputV1;
        if (input.retryOf) {
          const prior = readAgent(org, input.retryOf);
          if (prior.findingId !== finding.id || prior.agentType !== input.agentType || !["FAILED", "CANCELLED"].includes(prior.status)) {
            conflict("RETRY_NOT_ALLOWED", "Only a failed or cancelled run for the same finding and agent can be retried.");
          }
        }
        for (const candidate of agentRuns.values()) {
          if (candidate.findingId === finding.id && candidate.agentType === input.agentType && readAgent(org, candidate.id).status === "RUNNING") {
            conflict("RUN_ALREADY_ACTIVE", "This agent already has an active run.");
          }
        }
        const run: AgentRunV1 = { ...input, id: next("agent-run"), organizationId: org, findingId: finding.id, status: "RUNNING", revision: 1, startedAt: stamp, tools: [] };
        agentRuns.set(run.id, run);
        agentStart.set(run.id, clock());
        return reply(202, run);
      }
      case "getAgentRun": return reply(200, readAgent(org, path.runId));
      case "cancelAgentRun": {
        const run = readAgent(org, path.runId);
        requireRevision(cmd.revision, run.revision);
        if (run.status !== "RUNNING") conflict("INVALID_STATE", "Only an active run can be cancelled.");
        const cancelled: AgentRunV1 = { ...run, status: "CANCELLED", revision: run.revision + 1, completedAt: stamp };
        agentRuns.set(run.id, cancelled);
        return reply(202, cancelled);
      }
    }
  }

  return { handle };
}
