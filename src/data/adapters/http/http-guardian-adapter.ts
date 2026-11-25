import type {
  AccountMappingInputV1, AgentRunInputV1, AgentRunV1, ControlFindingV1, ControlRunV1,
  FinancialImportBatchV1, FinancialImportInputV1, FinancialSnapshotV1, FindingPageQueryV1,
  FindingTransitionInputV1, GuardianBackendV1, GuardianMutationV1, GuardianPageQueryV1,
  GuardianRevisionV1, RevalidationInputV1, RevalidationResultV1,
} from "@/contracts/guardian-v1";
import type { ApiId, PageV1 } from "@/contracts/v1";
import { API_V1_BASE, type HttpTransport } from "./http-product-adapter";

const id = encodeURIComponent;

/** Wire adapter. The demo still uses its existing in-memory port. */
export class HttpGuardianAdapter implements GuardianBackendV1 {
  constructor(private readonly transport: HttpTransport) {}

  private read<T>(path: string, query?: GuardianPageQueryV1, signal?: AbortSignal) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) params.set(key, String(value));
    }
    return this.transport.request<T>({ method: "GET", path: API_V1_BASE + path + (params.size ? "?" + params : ""), signal });
  }

  private mutate<T>(method: "POST" | "PUT", path: string, options: GuardianMutationV1 | GuardianRevisionV1, body?: unknown) {
    const headers: Record<string, string> = { "Idempotency-Key": options.idempotencyKey };
    if ("revision" in options) headers["If-Match"] = `"${options.revision}"`;
    return this.transport.request<T>({ method, path: API_V1_BASE + path, headers, body });
  }

  listFinancialImports(org: ApiId, query?: GuardianPageQueryV1) {
    return this.read<PageV1<FinancialImportBatchV1>>(`/organizations/${id(org)}/financial-imports`, query);
  }
  createFinancialImport(org: ApiId, input: FinancialImportInputV1, opts: GuardianMutationV1) {
    return this.mutate<FinancialImportBatchV1>("POST", `/organizations/${id(org)}/financial-imports`, opts, input);
  }
  saveImportMappings(importId: ApiId, input: AccountMappingInputV1, opts: GuardianRevisionV1) {
    return this.mutate<FinancialImportBatchV1>("PUT", `/financial-imports/${id(importId)}/mappings`, opts, input);
  }
  validateFinancialImport(importId: ApiId, opts: GuardianRevisionV1) {
    return this.mutate<FinancialImportBatchV1>("POST", `/financial-imports/${id(importId)}/validate`, opts);
  }
  confirmFinancialImport(importId: ApiId, opts: GuardianRevisionV1) {
    return this.mutate<FinancialSnapshotV1>("POST", `/financial-imports/${id(importId)}/confirm`, opts);
  }
  rollbackFinancialImport(importId: ApiId, reason: string, opts: GuardianRevisionV1) {
    return this.mutate<FinancialImportBatchV1>("POST", `/financial-imports/${id(importId)}/rollback`, opts, { reason });
  }
  listFinancialSnapshots(org: ApiId, query?: GuardianPageQueryV1) {
    return this.read<PageV1<FinancialSnapshotV1>>(`/organizations/${id(org)}/financial-snapshots`, query);
  }
  runFinancialControls(snapshot: ApiId, opts: GuardianMutationV1) {
    return this.mutate<ControlRunV1>("POST", `/financial-snapshots/${id(snapshot)}/control-runs`, opts);
  }
  getControlRun(runId: ApiId) {
    return this.read<ControlRunV1>(`/control-runs/${id(runId)}`);
  }
  listControlFindings(org: ApiId, query?: FindingPageQueryV1) {
    return this.read<PageV1<ControlFindingV1>>(`/organizations/${id(org)}/findings`, query);
  }
  transitionControlFinding(finding: ApiId, input: FindingTransitionInputV1, opts: GuardianRevisionV1) {
    return this.mutate<ControlFindingV1>("POST", `/findings/${id(finding)}/transitions`, opts, input);
  }
  revalidateControlFinding(finding: ApiId, input: RevalidationInputV1, opts: GuardianRevisionV1) {
    return this.mutate<RevalidationResultV1>("POST", `/findings/${id(finding)}/revalidations`, opts, input);
  }
  createAgentRun(finding: ApiId, input: AgentRunInputV1, opts: GuardianMutationV1) {
    return this.mutate<AgentRunV1>("POST", `/findings/${id(finding)}/agent-runs`, opts, input);
  }
  getAgentRun(runId: ApiId, signal?: AbortSignal) {
    return this.read<AgentRunV1>(`/agent-runs/${id(runId)}`, undefined, signal);
  }
  cancelAgentRun(runId: ApiId, opts: GuardianRevisionV1) {
    return this.mutate<AgentRunV1>("POST", `/agent-runs/${id(runId)}/cancellation`, opts);
  }
}
