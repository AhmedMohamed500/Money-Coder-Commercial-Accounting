import { executeAgentTool, toolsForAgent } from "@/application/agents/tool-registry";
import type { AIProvider, AIProviderInput } from "@/data/ports/ai-provider";
import { isExternalErpSource } from "@/domain/financial-twin/types";

export class MockAIProvider implements AIProvider {
  async analyzeFinding({ state, organizationId, findingId, agentType, signal, onToolCall, simulateFailure }: AIProviderInput) {
    const finding = state.findings.find(item => item.id === findingId && item.organizationId === organizationId);
    if (!finding) throw new Error("الملاحظة الرقابية لا تخص الشركة الحالية.");
    const rule = state.controlRules.find(item => item.id === finding.ruleId);
    const snapshot = state.financialSnapshots.find(item => item.id === finding.snapshotId);
    const batch = state.importBatches.find(item => item.id === snapshot?.batchId);
    const externalErp = batch && isExternalErpSource(batch.sourceType);
    const permitted = toolsForAgent(agentType).filter(tool => !externalErp || tool === "read_finding_evidence" || tool === "read_snapshot_summary");
    const toolCalls = [];
    for (const tool of permitted) {
      await pauseForDemo(signal);
      if (simulateFailure && toolCalls.length === 1) {
        onToolCall?.({ id: `failure-${tool}`, tool, inputSummary: "", outputSummary: "فشل محاكى لأداة محلية.", permission: `${agentType}:${tool}`, status: "FAILED", durationMs: 0 });
        throw new Error("توقف الوكيل بسبب فشل محاكى. يمكنك إعادة المحاولة.");
      }
      const call = executeAgentTool(state, organizationId, findingId, agentType, tool);
      toolCalls.push(call);
      onToolCall?.(call);
    }
    const completed = toolCalls.filter(item => item.status === "COMPLETED");
    return {
      output: `تحليل محاكى قائم على ${completed.length} قراءة فعلية داخل الذاكرة. القاعدة ${finding.ruleId} تشير إلى: ${finding.explanation} التوصية: ${rule?.recommendedActionAr ?? finding.recommendedAction} لا يملك هذا الوكيل صلاحية اعتماد أو ترحيل أي قيد.`,
      outputEn: `Simulation completed ${completed.length} local reads for ${rule?.nameEn ?? finding.ruleId}. Review the attached evidence before taking action. This agent cannot approve or post a journal.`,
      evidenceReferences: finding.evidence.map(item => item.referenceId),
      toolCalls,
      limitations: ["تحليل حتمي تجريبي بلا نموذج خارجي.", "لا اتصال بالإنترنت أو قاعدة بيانات.", "أي تصحيح يحتاج إنشاء قيد ثم اعتمادًا وترحيلًا بشريين."],
    };
  }
}

function pauseForDemo(signal?: AbortSignal) {
  signal?.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, 400);
    signal?.addEventListener("abort", stop, { once: true });
  });
}
