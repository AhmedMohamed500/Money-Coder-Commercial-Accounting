import type { ApiErrorV1, ApiId, CurrencyCode, DecimalMoney, IsoDateTime, PageV1 } from "./v1";
import type { ControlResultStatus, ControlSeverity, FindingStatus } from "@/domain/financial-control/types";
import type { AgentType } from "@/domain/agents/types";
import type { FinancialSourceType, ImportBatchStatus, SnapshotValidationStatus } from "@/domain/financial-twin/types";

export type FinancialImportInputV1 = {
  sourceType: FinancialSourceType;
  sourceLabel: string;
  sourceFingerprint: string;
} & (
  | { correctsFindingId?: never; correctsSnapshotId?: never }
  | { correctsFindingId: ApiId; correctsSnapshotId: ApiId }
);

export interface AccountMappingInputV1 {
  accountMappings: Record<string, ApiId>;
}

export interface FinancialImportBatchV1 extends AccountMappingInputV1 {
  id: ApiId;
  organizationId: ApiId;
  sourceType: FinancialSourceType;
  sourceLabel: string;
  sourceFingerprint: string;
  status: ImportBatchStatus;
  revision: number;
  mappingVersion: number;
  createdAt: IsoDateTime;
  freshnessDate?: string;
  acceptedRows: number;
  rejectedRows: number;
  duplicateRows: number;
  errorReport: Array<{ recordId: ApiId; errors: string[] }>;
  correctsFindingId?: ApiId;
  correctsSnapshotId?: ApiId;
  rollbackReason?: string;
}

export interface FinancialSnapshotV1 {
  id: ApiId;
  organizationId: ApiId;
  batchId: ApiId;
  financialPeriodId: ApiId;
  version: number;
  mappingVersion: number;
  sourceVersions: string[];
  currency: CurrencyCode;
  validationStatus: SnapshotValidationStatus;
  dataCoverage: { accepted: number; rejected: number; total: number };
  totals: { debit: DecimalMoney; credit: DecimalMoney; records: number };
  recordIds: ApiId[];
  createdAt: IsoDateTime;
  supersedesSnapshotId?: ApiId;
}

export interface GuardianEvidenceV1 {
  kind: "SOURCE_RECORD" | "JOURNAL" | "DOCUMENT" | "ACCOUNT" | "PERIOD" | "CALCULATION";
  referenceId: ApiId;
  label: string;
  details?: Record<string, string | number | boolean>;
}

export interface ControlRunV1 {
  id: ApiId;
  organizationId: ApiId;
  snapshotId: ApiId;
  status: "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED";
  startedAt: IsoDateTime;
  completedAt?: IsoDateTime;
  results: Array<{
    ruleId: ApiId;
    ruleVersion: string;
    status: ControlResultStatus;
    explanation: string;
    evidence: GuardianEvidenceV1[];
    findingId?: ApiId;
  }>;
}

export interface ControlFindingV1 {
  id: ApiId;
  organizationId: ApiId;
  snapshotId: ApiId;
  ruleId: ApiId;
  ruleVersion: string;
  revision: number;
  duplicateFingerprint: string;
  status: FindingStatus;
  severity: ControlSeverity;
  explanation: string;
  evidence: GuardianEvidenceV1[];
  amountUnderReview: DecimalMoney;
  currency: CurrencyCode;
  assigneeId?: ApiId;
  revalidationRunId?: ApiId;
}

export type FindingTransitionInputV1 = { reason: string } & (
  | { toStatus: "ASSIGNED"; assigneeId: ApiId }
  | { toStatus: "UNDER_INVESTIGATION" | "FALSE_POSITIVE" | "RISK_ACCEPTED" | "ESCALATED"; assigneeId?: ApiId }
);

export interface ExternalCorrectionEvidenceV1 {
  snapshotId: ApiId;
  sourcePostingReference: string;
  recordIds: ApiId[];
}

export type RevalidationInputV1 =
  | { mode: "INTERNAL"; journalId: ApiId }
  | { mode: "EXTERNAL_ERP"; externalEvidence: ExternalCorrectionEvidenceV1 };

export interface RevalidationResultV1 {
  outcome: ControlResultStatus;
  controlRunId: ApiId;
  finding: ControlFindingV1;
  evidence: GuardianEvidenceV1[];
}

export interface AgentRunInputV1 {
  agentType: AgentType;
  retryOf?: ApiId;
}

export interface AgentRunV1 {
  id: ApiId;
  organizationId: ApiId;
  findingId: ApiId;
  agentType: AgentType;
  revision: number;
  retryOf?: ApiId;
  status: "PLANNING" | "RUNNING" | "CANCELLING" | "COMPLETED" | "FAILED" | "CANCELLED";
  startedAt: IsoDateTime;
  completedAt?: IsoDateTime;
  output?: string;
  evidence?: GuardianEvidenceV1[];
  error?: ApiErrorV1;
  tools: Array<{
    tool: string;
    status: "COMPLETED" | "FAILED" | "DENIED";
    inputSummary?: string;
    outputSummary: string;
    durationMs?: number;
  }>;
}

export interface GuardianPageQueryV1 { cursor?: string; limit?: number }
export interface FindingPageQueryV1 extends GuardianPageQueryV1 { status?: FindingStatus; severity?: ControlSeverity }
export interface GuardianMutationV1 { idempotencyKey: string }
export interface GuardianRevisionV1 extends GuardianMutationV1 { revision: number }

export interface GuardianBackendV1 {
  listFinancialImports(org: ApiId, query?: GuardianPageQueryV1): Promise<PageV1<FinancialImportBatchV1>>;
  createFinancialImport(org: ApiId, input: FinancialImportInputV1, options: GuardianMutationV1): Promise<FinancialImportBatchV1>;
  saveImportMappings(id: ApiId, input: AccountMappingInputV1, options: GuardianRevisionV1): Promise<FinancialImportBatchV1>;
  validateFinancialImport(id: ApiId, options: GuardianRevisionV1): Promise<FinancialImportBatchV1>;
  confirmFinancialImport(id: ApiId, options: GuardianRevisionV1): Promise<FinancialSnapshotV1>;
  rollbackFinancialImport(id: ApiId, reason: string, options: GuardianRevisionV1): Promise<FinancialImportBatchV1>;
  listFinancialSnapshots(org: ApiId, query?: GuardianPageQueryV1): Promise<PageV1<FinancialSnapshotV1>>;
  runFinancialControls(snapshot: ApiId, options: GuardianMutationV1): Promise<ControlRunV1>;
  getControlRun(id: ApiId): Promise<ControlRunV1>;
  listControlFindings(org: ApiId, query?: FindingPageQueryV1): Promise<PageV1<ControlFindingV1>>;
  transitionControlFinding(id: ApiId, input: FindingTransitionInputV1, options: GuardianRevisionV1): Promise<ControlFindingV1>;
  revalidateControlFinding(id: ApiId, input: RevalidationInputV1, options: GuardianRevisionV1): Promise<RevalidationResultV1>;
  createAgentRun(finding: ApiId, input: AgentRunInputV1, options: GuardianMutationV1): Promise<AgentRunV1>;
  getAgentRun(id: ApiId, signal?: AbortSignal): Promise<AgentRunV1>;
  cancelAgentRun(id: ApiId, options: GuardianRevisionV1): Promise<AgentRunV1>;
}
