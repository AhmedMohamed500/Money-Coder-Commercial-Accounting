"use client";

import { useState } from "react";
import { handleDemoTabKey } from "./demo-tab-keyboard";
import { makeForecastPreset, parseForecastInteger, parseForecastMoney, previewForecast, type ForecastAssumptions, type ForecastCase } from "@/application/forecasting/demo-forecast";
import { Activity, AlertTriangle, Bot, CheckCircle2, ClipboardCheck, Database, FileSearch, Gauge, Link2, Play, RefreshCcw, ShieldCheck, Sparkles, UserCheck } from "lucide-react";
import { guardianMetrics } from "@/application/control-engine/selectors";
import { calculateDataQuality, latestOrganizationBatch, latestOrganizationSnapshot } from "@/application/financial-twin/import-engine";
import { useDemo } from "@/demo/state/demo-provider";
import { useDemoFormats, useDemoText } from "@/demo/state/use-demo-text";
import { isActiveAgentRun, type AgentType } from "@/domain/agents/types";
import type { FindingStatus } from "@/domain/financial-control/types";
import { isExternalErpSource, type FinancialSourceType } from "@/domain/financial-twin/types";
import { suggestedAccountMappings } from "@/integrations/demo/synthetic-financial-sources";

const sourceLabels: Record<FinancialSourceType, string> = {
  EXCEL: "Excel اصطناعي", CSV: "CSV اصطناعي", BANK_STATEMENT: "كشف بنك اصطناعي", DAFTRA: "Daftra — محاكاة", ODOO: "Odoo — محاكاة", QUICKBOOKS: "QuickBooks — محاكاة", OTHER_ERP: "ERP آخر — محاكاة", MONEY_CODER: "Money Coder — محاكاة",
};

const findingStatusLabels: Record<FindingStatus, string> = {
  DETECTED: "مكتشفة", ASSIGNED: "معيّنة", UNDER_INVESTIGATION: "قيد التحقيق", CORRECTION_PROPOSED: "تصحيح مقترح", PENDING_APPROVAL: "تنتظر الاعتماد", APPROVED: "معتمدة", REVALIDATION: "إعادة تحقق", RESOLVED: "محلولة", FALSE_POSITIVE: "إنذار غير صحيح", RISK_ACCEPTED: "مخاطرة مقبولة", REOPENED: "أعيد فتحها", REJECTED: "مرفوضة", ESCALATED: "مصعّدة",
};

export function FinancialTwinWorkspace() {
  const t = useDemoText();
  const { money } = useDemoFormats();
  const { state, service, execute } = useDemo();
  const [sourceType, setSourceType] = useState<FinancialSourceType>("EXCEL");
  const batch = latestOrganizationBatch(state, state.currentOrganizationId);
  const snapshot = latestOrganizationSnapshot(state, state.currentOrganizationId);
  const batchTransactions = batch ? state.normalizedTransactions.filter(item => item.batchId === batch.id) : [];
  const externalAccounts = [...new Set(batchTransactions.map(item => item.externalAccountId))];
  const [mappingDraft, setMappingDraft] = useState<{ batchId: string; values: Record<string, string> }>();
  const organization = state.organizations.find(item => item.id === state.currentOrganizationId)!;
  const activeMappings = mappingDraft && mappingDraft.batchId === batch?.id ? mappingDraft.values : batch?.accountMappings ?? {};
  const mappingLocked = batch?.status === "CONFIRMED";

  const load = () => void execute("financial-twin", () => service.loadSyntheticImport(sourceType), "تم تحميل مصدر اصطناعي داخل الذاكرة فقط.");
  const mapSuggested = () => {
    const mappings = suggestedAccountMappings(state.currentOrganizationId);
    if (batch) {
      setMappingDraft({ batchId: batch.id, values: mappings });
      void execute("financial-twin", () => service.applyImportMappings(batch.id, mappings), "تم تطبيق قالب ربط تجريبي قابل للمراجعة.");
    }
  };
  const saveMappings = () => batch && void execute("financial-twin", () => service.applyImportMappings(batch.id, activeMappings), "تم حفظ ربط الحسابات داخل العرض.");

  return <div className="demo-stack twin-workspace">
    <section className="demo-intelligence-hero">
      <div><span>{t("FINANCIAL TWIN / DEMO")}</span><h2>{t("حوّل مصدرًا خارجيًا إلى Snapshot مالية قابلة للتتبع")}</h2><p>{t("كل صف هنا اصطناعي. يحتفظ العرض بالبيانات الخام والمطبّعة ونتائج التحقق دون أي اتصال بقاعدة بيانات أو مزود خارجي.")}</p></div>
      <div className="demo-source-launcher"><label>{t("المصدر التجريبي")}<select value={sourceType} onChange={event => setSourceType(event.target.value as FinancialSourceType)}>{Object.entries(sourceLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label><button className="demo-primary" type="button" onClick={load}><Database />{t(" تحميل بيانات اصطناعية")}</button></div>
    </section>

    <ol className="demo-pipeline" aria-label={t("مراحل التوأم المالي")}>
      {["المصدر", "ربط الحسابات", "التحقق", "Snapshot", "الضوابط"].map((label, index) => {
        const current = batch ? batch.status === "LOADED" ? 1 : batch.status === "MAPPED" ? 2 : batch.status === "VALIDATED" ? 3 : snapshot ? 4 : 0 : 0;
        return <li key={label} className={index <= current ? "is-active" : ""}><span>{index + 1}</span><strong>{t(label)}</strong></li>;
      })}
    </ol>

    {!batch ? <section className="demo-empty-state"><Database /><h2>{t("ابدأ بمصدر تجريبي آمن")}</h2><p>{t("لن يُطلب ملف حقيقي أو بيانات اعتماد. سيُنشئ النظام 16 سجلًا اصطناعيًا مترابطًا لاختبار الجودة والضوابط.")}</p><button className="demo-primary" type="button" onClick={load}>{t("تحميل العينة")}</button></section> : <>
      <div className="demo-grid-2 demo-align-start">
        <section className="demo-panel"><header><div><h2>{t("ربط الحسابات الخارجية")}</h2><p>{t("راجع الاقتراحات؛ الحساب غير المربوط يبقى ظاهرًا كاستثناء ولا يُخفى.")}</p></div><button className="demo-secondary" type="button" disabled={mappingLocked} onClick={mapSuggested}><Sparkles />{t(" اقتراح آمن")}</button></header><div className="demo-mapping-grid">{externalAccounts.map(external => <label key={external}><span>{t(external)}</span><select disabled={mappingLocked} value={activeMappings[external] ?? ""} onChange={event => setMappingDraft({ batchId: batch.id, values: { ...activeMappings, [external]: event.target.value } })}><option value="">{t("غير مربوط")}</option>{state.accounts.filter(item => item.organizationId === state.currentOrganizationId && item.active && item.postingAllowed).map(account => <option key={account.id} value={account.id}>{t(account.code)} — {t(account.name)}</option>)}</select></label>)}</div><div className="demo-panel-actions"><button className="demo-primary" type="button" onClick={saveMappings} disabled={mappingLocked || !externalAccounts.length}><Link2 />{t(" حفظ الربط")}</button><button className="demo-secondary" type="button" disabled={!(["MAPPED", "VALIDATED"] as string[]).includes(batch.status)} onClick={() => void execute("financial-twin", () => service.validateImportBatch(batch.id), "اكتمل التحقق البنيوي والمحاسبي للدفعة.")}><FileSearch />{t(" تحقق من الدفعة")}</button></div></section>
        <section className="demo-panel"><header><div><h2>{t("ملخص الدفعة")}</h2><p>{t(batch.sourceLabel)}{t(" · Mapping v")}{batch.mappingVersion}</p></div><span className={`demo-status is-${batch.status.toLowerCase()}`}>{t(batch.status)}</span></header><div className="demo-stat-matrix"><div><span>{t("الصفوف")}</span><strong>{batchTransactions.length}</strong></div><div><span>{t("صالحة")}</span><strong>{batch.acceptedRows}</strong></div><div><span>{t("مرفوضة")}</span><strong>{batch.rejectedRows}</strong></div><div><span>{t("مكررة")}</span><strong>{batch.duplicateRows}</strong></div></div>{batch.status === "VALIDATED" && <button className="demo-primary demo-wide" type="button" onClick={() => void execute("financial-twin", () => service.confirmImportBatch(batch.id), "تم إنشاء Snapshot مالية غير قابلة للتعديل.")}><CheckCircle2 />{t(" تأكيد وإنشاء Snapshot")}</button>}{snapshot && snapshot.batchId === batch.id && <div className="demo-snapshot-card"><ShieldCheck /><div><strong>{t("Snapshot v")}{snapshot.version}</strong><small>{t(snapshot.validationStatus)} · {snapshot.totals.records}{t(" سجل · ")}{t(organization.currency)}</small></div><button className="demo-primary" type="button" onClick={() => void execute("controls", () => service.runControlSnapshot(snapshot.id), "اكتمل تشغيل سجل الضوابط الحتمي.")}><Play />{t(" تشغيل الضوابط")}</button></div>}</section>
      </div>
      <section className="demo-panel"><header><div><h2>{t("خط النسب: Raw → Normalized")}</h2><p>{t("العينة التالية توضّح مصدر كل قيمة وحالة قبولها.")}</p></div></header><div className="demo-table-wrap"><table className="demo-table twin-table"><thead><tr><th>{t("صف المصدر")}</th><th>{t("الحركة")}</th><th>{t("التاريخ")}</th><th>{t("الحساب الخارجي")}</th><th>{t("الحساب الداخلي")}</th><th>{t("مدين")}</th><th>{t("دائن")}</th><th>{t("التحقق")}</th></tr></thead><tbody>{batchTransactions.slice(0, 16).map(item => { const raw = state.rawFinancialRecords.find(record => record.sourceRecordId === item.sourceRecordId && record.batchId === item.batchId); return <tr key={item.id}><td>#{raw?.rowNumber ?? "—"}</td><td><strong>{t(item.reference || "مرجع مفقود")}</strong><small>{t(item.externalTransactionId)}</small></td><td>{t(item.transactionDate)}</td><td>{t(item.externalAccountId)}</td><td>{t(state.accounts.find(account => account.id === item.mappedAccountId)?.code ?? "غير مربوط")}</td><td>{t(money(item.debitMinor, organization.currency))}</td><td>{t(money(item.creditMinor, organization.currency))}</td><td><span className={`demo-validation is-${item.validationStatus.toLowerCase()}`}>{t(item.validationStatus)}</span>{item.validationErrors.length > 0 && <small>{item.validationErrors.map(t).join(" · ")}</small>}</td></tr>})}</tbody></table></div></section>
    </>}
  </div>;
}

export function DataQualityCenter() {
  const t = useDemoText();
  const { money } = useDemoFormats();
  const { state } = useDemo();
  const batch = latestOrganizationBatch(state, state.currentOrganizationId);
  const raw = batch ? state.rawFinancialRecords.filter(item => item.batchId === batch.id) : [];
  const transactions = batch ? state.normalizedTransactions.filter(item => item.batchId === batch.id) : [];
  const quality = calculateDataQuality(batch, raw, transactions);
  const dimensions = [["الاكتمال", quality.completenessPercent], ["الصلاحية", quality.validityPercent], ["تغطية الربط", quality.mappingCoveragePercent], ["حداثة المصدر", quality.freshnessPercent]] as const;
  return <div className="demo-stack"><section className="demo-quality-score"><Gauge /><div><span>{t("DATA QUALITY SCORE")}</span><strong>{quality.scorePercent}%</strong><p>{t("درجة موثقة من أربعة أبعاد متساوية الوزن داخل النموذج التجريبي.")}</p></div></section><div className="demo-grid-2 demo-align-start"><section className="demo-panel"><header><div><h2>{t("أبعاد الجودة")}</h2><p>{t("لا تُخفى الصفوف المرفوضة أو المكررة.")}</p></div></header><div className="demo-quality-bars">{dimensions.map(([label, value]) => <div key={label}><span>{t(label)}</span><i><b style={{ width: `${value}%` }} /></i><strong>{value}%</strong></div>)}</div></section><section className="demo-panel"><header><div><h2>{t("قائمة الاستثناءات")}</h2><p>{t("مؤشرات قابلة للعودة إلى سجلات المصدر.")}</p></div></header><div className="demo-stat-matrix"><div><span>{t("مكرر")}</span><strong>{quality.duplicateRecords}</strong></div><div><span>{t("حسابات غير مربوطة")}</span><strong>{quality.unmappedAccounts}</strong></div><div><span>{t("مرفوض")}</span><strong>{quality.rejectedRecords}</strong></div><div><span>{t("مرجع مفقود")}</span><strong>{quality.missingReferences}</strong></div></div><p className="demo-footnote">{t("فرق التسوية للسجلات المقبولة: ")}{t(money(quality.reconciliationDifferenceMinor))}</p></section></div></div>;
}

export function GuardianControlCenter() {
  const t = useDemoText();
  const { money } = useDemoFormats();
  const { state, service, execute } = useDemo();
  const organization = state.organizations.find(item => item.id === state.currentOrganizationId)!;
  const metrics = guardianMetrics(state, state.currentOrganizationId);
  const findings = state.findings.filter(item => item.organizationId === state.currentOrganizationId);
  const selected = findings.find(item => item.id === state.selectedFindingId) ?? findings[0];
  const rule = state.controlRules.find(item => item.id === selected?.ruleId);
  const correction = state.journals.find(item => item.id === selected?.correctionJournalId);
  const sourceSnapshot = state.financialSnapshots.find(item => item.id === selected?.snapshotId);
  const sourceBatch = state.importBatches.find(item => item.id === sourceSnapshot?.batchId);
  const externalErp = sourceBatch && isExternalErpSource(sourceBatch.sourceType);
  const [comment, setComment] = useState("");
  const [assignee, setAssignee] = useState(state.users[1]?.id ?? "");
  if (!findings.length) return <div className="demo-stack"><section className="demo-empty-state"><ShieldCheck /><h2>{t("لا توجد نتائج رقابية بعد")}</h2><p>{t("أنشئ Snapshot من التوأم المالي ثم شغّل الضوابط الحتمية.")}</p><button className="demo-primary" type="button" onClick={() => void execute("navigate", () => service.navigate("financial-twin"))}>{t("الانتقال إلى التوأم المالي")}</button></section></div>;
  return <div className="demo-stack guardian-center">
    <div className="demo-kpi-grid"><Kpi label={t("الضوابط المنفذة")} value={`${metrics.executableControls}/${metrics.totalControls}`} /><Kpi label={t("ملاحظات مفتوحة")} value={String(metrics.openFindings)} /><Kpi label={t("مبلغ تحت المراجعة")} value={money(metrics.amountUnderReviewMinor, organization.currency)} /><Kpi label={t("تعافٍ متحقق")} value={money(metrics.verifiedRecoveryMinor, organization.currency)} /></div>
    <div className="guardian-layout"><section className="demo-panel guardian-list"><header><div><h2>{t("الملاحظات الرقابية")}</h2><p>{t("الأثر المالي لا يتكرر عند تشابه البصمة.")}</p></div></header>{findings.map(item => <button key={item.id} type="button" className={selected?.id === item.id ? "is-active" : ""} onClick={() => void service.selectFinding(item.id)}><span className={`severity is-${item.severity.toLowerCase()}`}>{t(item.severity)}</span><strong>{t(item.ruleId)} · {t(state.controlRules.find(control => control.id === item.ruleId)?.nameAr)}</strong><small>{t(findingStatusLabels[item.status])} · {t(money(item.amountUnderReviewMinor, item.currency))}</small></button>)}</section>
      {selected && <section className="demo-panel guardian-detail"><header><div><span className={`severity is-${selected.severity.toLowerCase()}`}>{t(selected.severity)}</span><h2>{t(rule?.nameAr)} {state.displayMode === "BILINGUAL" && <small lang="en">{rule?.nameEn}</small>}</h2><p>{t("Rule ")}{t(selected.ruleId)}{t(" · Version ")}{t(selected.ruleVersion)} · {t(findingStatusLabels[selected.status])}</p></div></header><div className="guardian-explanation"><AlertTriangle /><p><strong>{t("سبب الاكتشاف")}</strong> — {t(selected.explanation)}</p></div><h3>{t("الدليل الأصلي")}</h3><div className="evidence-grid">{selected.evidence.map(evidence => <article key={evidence.id}><FileSearch /><div><strong>{t(evidence.label)}</strong><small>{t(evidence.kind)} · {t(evidence.referenceId)}</small><code>{t(JSON.stringify(evidence.details))}</code></div></article>)}</div><div className="guardian-actions"><label>{t("تعيين إلى")}<select value={assignee} onChange={event => setAssignee(event.target.value)}>{state.users.map(user => <option key={user.id} value={user.id}>{t(user.name)}</option>)}</select></label><button className="demo-secondary" type="button" disabled={selected.status === "RESOLVED"} onClick={() => void execute("controls", () => service.assignFinding(selected.id, assignee), "تم تعيين الملاحظة.")}><UserCheck />{t(" تعيين")}</button><button className="demo-secondary" type="button" disabled={!["DETECTED", "ASSIGNED", "UNDER_INVESTIGATION", "REOPENED", "ESCALATED"].includes(selected.status)} onClick={() => void execute("controls", () => service.transitionFinding(selected.id, "UNDER_INVESTIGATION", "بدأت مراجعة الأدلة البشرية."), "بدأ التحقيق البشري.")}><ClipboardCheck />{t(" بدء التحقيق")}</button><button className="demo-primary" type="button" disabled={state.currentRole === "REVIEWER"} onClick={() => void execute("agents", () => service.runMockAgent(selected.id, agentForRule(selected.ruleId)), "انتهى تشغيل الوكيل. راجع السجل.")}><Bot />{t(" تحليل Agent محاكى")}</button></div><div className="guardian-comment"><input value={comment} onChange={event => setComment(event.target.value)} placeholder={t("تعليق رقابي موثق")} /><button className="demo-secondary" type="button" onClick={() => { void execute("controls", () => service.addFindingComment(selected.id, comment), "تم حفظ التعليق."); setComment(""); }}>{t("إضافة تعليق")}</button></div>{selected.ruleId === "BNK-001" && selected.status !== "RESOLVED" && (externalErp ? <ExternalCorrection findingId={selected.id} /> : correction && correction.status !== "REVERSED" ? <CorrectionWorkflow findingId={selected.id} journalId={correction.id} status={correction.status} role={state.currentRole} /> : <button className="demo-primary" type="button" onClick={() => void execute("controls", () => service.proposeFindingCorrection(selected.id), "تم إنشاء مسودة تصحيح فقط؛ لم تُعتمد أو تُرحّل.")}><Sparkles />{t(" إنشاء اقتراح تصحيح")}</button>)}{selected.revalidationRunId && <div className="demo-copy"><strong>{t("دليل إعادة التحقق")}</strong><p>{t(selected.resolutionReason)}</p><code>{selected.revalidationRunId}</code>{selected.revalidationEvidenceReferences?.length ? <ul>{selected.revalidationEvidenceReferences.map(id => <li key={id}><code>{id}</code></li>)}</ul> : null}</div>}</section>}
    </div>
  </div>;
}

function ExternalCorrection({ findingId }: { findingId: string }) {
  const t = useDemoText();
  const { state, service, execute } = useDemo();
  const batch = state.importBatches.find(item => item.correctionOfFindingId === findingId && item.status !== "ROLLED_BACK");
  const ready = batch?.status === "CONFIRMED";
  return (
    <div className="correction-flow">
      <h3>{t("تصحيح في ERP خارجي — محاكاة")}</h3>
      <p>{t("حمّل عينة من النظام الخارجي بعد التصحيح. راجع الربط وأكّد اللقطة الجديدة في التوأم المالي قبل إعادة التحقق.")}</p>
      <div>
        <button className="demo-secondary" type="button" disabled={ready} onClick={() => void execute("controls", async () => {
          await service.loadSyntheticErpCorrection(findingId);
          await service.navigate("financial-twin");
        })}>{t("تحميل عينة تصحيح ERP")}</button>
        <button className="demo-primary" type="button" disabled={!ready} onClick={() => void execute("controls", () => service.revalidateFinding(findingId), "اكتملت إعادة التحقق من العينة الخارجية.")}>{t("إعادة تحقق ERP")}</button>
      </div>
    </div>
  );
}

function CorrectionWorkflow({ findingId, journalId, status, role }: { findingId: string; journalId: string; status: string; role: string }) {
  const t = useDemoText();
  const { service, execute } = useDemo();
  return <div className="correction-flow"><header><div><strong>{t("مسار التصحيح البشري")}</strong><small>{t("القيد ")}{t(journalId)} · {t(status)}</small></div><span>{t("الدور الحالي: ")}{t(role)}</span></header><div><button className="demo-secondary" disabled={status !== "DRAFT" && status !== "CORRECTION_REQUESTED"} onClick={() => void execute("accounting", () => service.submitJournal(journalId), "أُرسل التصحيح للاعتماد.")}>{t("1. إرسال")}</button><button className="demo-secondary" disabled={status !== "PENDING_APPROVAL"} onClick={() => void execute("accounting", () => service.approveJournal(journalId), "اعتمد مستخدم بشري التصحيح.")}>{t("2. اعتماد بشري")}</button><button className="demo-secondary" disabled={status !== "APPROVED"} onClick={() => void execute("accounting", () => service.postJournal(journalId), "رُحّل التصحيح بعد الاعتماد.")}>{t("3. ترحيل")}</button><button className="demo-primary" disabled={status !== "POSTED"} onClick={() => void execute("controls", () => service.revalidateFinding(findingId), "اكتملت إعادة التحقق.")}><RefreshCcw />{t(" 4. إعادة تحقق")}</button></div><p>{t("بدّل الدور من الشريط العلوي: محاسب للإرسال، مدير مالية للاعتماد، ثم محاسب أول للترحيل.")}</p></div>;
}

export function AgentCenter() {
  const t = useDemoText();
  const { state, service, execute } = useDemo();
  const runs = state.agentRuns.filter(item => item.organizationId === state.currentOrganizationId);
  const findings = state.findings.filter(item => item.organizationId === state.currentOrganizationId);
  const finding = findings.find(item => item.id === state.selectedFindingId) ?? findings[0];
  const active = runs.some(run => run.findingId === finding?.id && isActiveAgentRun(run.status));
  const canOperate = state.currentRole !== "REVIEWER";
  const start = (simulateFailure: boolean) => finding && void execute(
    "agents", () => service.runMockAgent(finding.id, agentForRule(finding.ruleId), { simulateFailure }),
    "انتهى تشغيل الوكيل. راجع السجل.",
  );
  return (
    <div className="demo-stack">
      <section className="demo-intelligence-hero agent-hero">
        <div>
          <span>{t("MOCK AI PROVIDER")}</span>
          <h2>{t("وكلاء مقيدون بالأدلة والصلاحيات")}</h2>
          <p>{t("لا تُرحّل هذه المحاكاة أي قيد.")}</p>
        </div>
        {finding && <div className="demo-source-launcher">
          <button className="demo-primary" type="button" disabled={active || !canOperate} onClick={() => start(false)}>
            <Play />{t(" تشغيل على الملاحظة المحددة")}
          </button>
          <button className="demo-secondary" type="button" disabled={active || !canOperate} onClick={() => start(true)}>
            {t("تشغيل مع فشل محاكى")}
          </button>
        </div>}
      </section>
      {!runs.length && <section className="demo-empty-state"><Bot /><h2>{t("لا يوجد تشغيل Agent بعد")}</h2><p>{t("اختر ملاحظة من Guardian وشغّل التحليل المحاكى.")}</p></section>}
      {runs.map(run => <section className="demo-panel agent-run" key={run.id} aria-live="polite" data-run-status={run.status}>
        <header>
          <div><h2>{t(run.agentType)}</h2><p>{run.id} · {t("الرموز الخارجية")}: 0</p></div>
          <span className={`demo-status is-${run.status === "FAILED" ? "rejected" : "in_review"}`}>{t(run.status)}</span>
        </header>
        {run.error && <p className="demo-validation-error" role="alert">{t(run.error)}</p>}
        {run.output && <p>{state.displayMode === "EN" && run.outputEn ? run.outputEn : t(run.output)}</p>}
        <div className="agent-tools">{run.toolCalls.map(call => <article key={call.id}>
          <span className={`demo-validation is-${call.status === "COMPLETED" ? "valid" : "rejected"}`}>{t(call.status)}</span>
          <strong>{t(call.tool)}</strong>
          <small>{t(call.outputSummary)}</small>
        </article>)}</div>
        {run.evidenceReferences.length > 0 && <details>
          <summary>{t("معرّفات الأدلة")}</summary>
          <ul>{run.evidenceReferences.map(id => <li key={id}><code>{id}</code></li>)}</ul>
        </details>}
        {isActiveAgentRun(run.status) && <button className="demo-secondary" type="button" disabled={!canOperate}
          onClick={() => void execute("agents", () => service.cancelMockAgent(run.id), "أُلغي تشغيل الوكيل.")}>{t("إلغاء تشغيل الوكيل")}</button>}
        {["FAILED", "CANCELLED"].includes(run.status) && <button className="demo-secondary" type="button" disabled={active || !canOperate}
          onClick={() => void execute("agents", () => service.retryMockAgent(run.id), "انتهى تشغيل الوكيل. راجع السجل.")}>{t("إعادة تشغيل الوكيل")}</button>}
        {run.limitations.length > 0 && <ul>{run.limitations.map(item => <li key={item}>{t(item)}</li>)}</ul>}
      </section>)}
    </div>
  );
}

export function FinancialCloseCenter() {
  const t = useDemoText();
  const { state } = useDemo();
  const periods = state.financialPeriods.filter(item => item.organizationId === state.currentOrganizationId);
  const pending = state.journals.filter(item => item.organizationId === state.currentOrganizationId && !["POSTED", "REVERSED", "REJECTED"].includes(item.status));
  const closeFindings = state.findings.filter(item => item.organizationId === state.currentOrganizationId && item.ruleId.startsWith("CLS-"));
  return <div className="demo-stack"><div className="demo-grid-3">{periods.map(period => <section className="demo-panel" key={period.id}><header><div><h2>{t(period.name)}</h2><p>{t(period.startsAt)} → {t(period.endsAt)}</p></div><span className={`demo-status ${period.status === "CLOSED" ? "is-approved" : "is-in_review"}`}>{t(period.status)}</span></header><p className="demo-copy">{t("إعادة فتح الفترة المقفلة تتطلب موافقة منفصلة في التكامل الخلفي المستقبلي.")}</p></section>)}<section className="demo-panel"><header><div><h2>{t("جاهزية الإقفال")}</h2><p>{t("مقاييس حتمية من حالة القيود والضوابط.")}</p></div></header><div className="demo-stat-matrix"><div><span>{t("قيود معلقة")}</span><strong>{pending.length}</strong></div><div><span>{t("ملاحظات إقفال")}</span><strong>{closeFindings.length}</strong></div></div></section></div></div>;
}

const forecastCases: Array<{ id: ForecastCase; title: string }> = [
  { id: "BEST", title: "أفضل حالة" }, { id: "BASE", title: "الحالة الأساسية" }, { id: "WORST", title: "أسوأ حالة" },
];

const assumptionFields = [
  { key: "expectedSalesMinor", label: "الإيرادات المتوقعة", unit: "money" },
  { key: "costOfSalesPercent", label: "تكلفة المبيعات (%)", unit: "percent" },
  { key: "operatingExpensesMinor", label: "مصروفات التشغيل", unit: "money" },
  { key: "collectionDays", label: "أيام التحصيل", unit: "days" },
  { key: "supplierPaymentDays", label: "أيام سداد الموردين", unit: "days" },
  { key: "futureCapitalExpenditureMinor", label: "إنفاق رأسمالي", unit: "money" },
] as const;

export function ForecastingWorkspace() {
  const { state } = useDemo();
  const base = state.forecastScenarios.find(item => item.organizationId === state.currentOrganizationId);
  return base ? <ForecastEditor key={base.id} base={base} /> : null;
}

function ForecastEditor({ base }: { base: ForecastAssumptions }) {
  const t = useDemoText();
  const { money } = useDemoFormats();
  const [activeCase, setActiveCase] = useState<ForecastCase>("BASE");
  const [edits, setEdits] = useState<Partial<Record<ForecastCase, Partial<Record<keyof ForecastAssumptions, string>>>>>({});
  const preset = makeForecastPreset(base, activeCase);
  const values = edits[activeCase] ?? {};
  const displayed = (field: typeof assumptionFields[number]) =>
    values[field.key] ?? (field.unit === "money" ? (preset[field.key] / 100).toFixed(2) : String(preset[field.key]));
  const read = (field: typeof assumptionFields[number]) => {
    const value = displayed(field);
    if (field.unit === "money") return parseForecastMoney(value);
    return parseForecastInteger(value, field.unit === "percent" ? 100 : 365);
  };
  const parsed = assumptionFields.map(field => ({ ...field, value: read(field) }));
  const valid = parsed.every(field => field.value !== undefined);
  const result = valid ? previewForecast(Object.fromEntries(parsed.map(field => [field.key, field.value])) as ForecastAssumptions) : undefined;
  return (
    <div className="demo-stack">
      <section className="demo-intelligence-hero">
        <div><span>{t("DETERMINISTIC FORECAST")}</span><h2>{t("جرّب افتراضات سنة مالية")}</h2>
          <p>{t("محاكاة سنوية لربح التشغيل والتدفق النقدي. افتراضاتك لا تغيّر القيود أو القوائم المالية.")}</p></div>
      </section>
      <section className="demo-panel">
        <header><div><h2>{t("افتراضات السيناريو")}</h2><p>{t("قدّر التحصيل والسداد بتوزيع المبيعات وتكلفة الموردين على 365 يومًا.")}</p></div></header>
        <div className="demo-tabs" role="tablist" aria-label={t("حالات التوقع")}>
          {forecastCases.map((option, index) => <button key={option.id} type="button" role="tab"
            className={activeCase === option.id ? "is-active" : ""} aria-selected={activeCase === option.id}
            id={`forecast-tab-${option.id}`} aria-controls="forecast-case-panel" tabIndex={activeCase === option.id ? 0 : -1}
            onKeyDown={event => handleDemoTabKey(event, index, next => setActiveCase(forecastCases[next].id))}
            onClick={() => setActiveCase(option.id)}>{t(option.title)}</button>)}
        </div>
        <div role="tabpanel" id="forecast-case-panel" aria-labelledby={`forecast-tab-${activeCase}`}>
        <div className="demo-form forecast-fields">
          {parsed.map(field => <label key={field.key}>{t(field.label)}
            <input inputMode={field.unit === "money" ? "decimal" : "numeric"} aria-invalid={field.value === undefined} value={displayed(field)}
              onChange={event => { const value = event.target.value; setEdits(current => ({ ...current, [activeCase]: { ...current[activeCase], [field.key]: value } })); }} />
          </label>)}
        </div>
        <button className="demo-secondary" type="button" onClick={() => setEdits(current => ({ ...current, [activeCase]: {} }))}>{t("إعادة الافتراضات الأساسية للحالة")}</button>
        {!valid && <p className="demo-validation-error" role="alert">{t("أدخل مبلغًا موجبًا أو صفرًا بما يصل إلى منزلتين عشريتين، ونسبًا من 0 إلى 100 وأيامًا من 0 إلى 365.")}</p>}
        </div>
      </section>
      {result && <section className="demo-kpi-grid" aria-live="polite" data-testid="forecast-results">
        <Kpi label={t("المبيعات المتوقعة")} value={money(result.revenueMinor)} />
        <Kpi label={t("تكلفة النشاط")} value={money(result.costOfSalesMinor)} />
        <Kpi label={t("ربح التشغيل")} value={money(result.operatingProfitMinor)} />
        <Kpi label={t("الأثر النقدي")} value={money(result.projectedCashImpactMinor)} />
      </section>}
    </div>
  );
}

export function IntegrationHub() {
  const t = useDemoText();
  const { state } = useDemo();
  return <div className="demo-stack"><section className="demo-callout"><Link2 /><div><strong>{t("لا توجد اتصالات حقيقية")}</strong><p>{t("هذه بطاقات قدرات وتسليم هندسي فقط؛ جميع بيانات الاعتماد غائبة عمدًا.")}</p></div></section><div className="integration-grid">{state.integrations.map(item => <article className="demo-panel" key={item.id}><header><div><h2>{t(item.name)}</h2><p>{t(item.description)}</p></div><span className={`demo-status is-${item.status === "DEMO_AVAILABLE" ? "approved" : "in_review"}`}>{t(item.status)}</span></header><dl className="demo-definition"><div><dt>{t("Credential mode")}</dt><dd>{t(item.credentialMode)}</dd></div><div><dt>{t("Mapping templates")}</dt><dd>{item.mappingTemplateCount}</dd></div></dl></article>)}</div></div>;
}

export function CommercialValueCenter() {
  const t = useDemoText();
  const { money } = useDemoFormats();
  const { state } = useDemo();
  const metrics = guardianMetrics(state, state.currentOrganizationId);
  return <div className="demo-stack"><section className="demo-intelligence-hero"><div><span>{t("VALUE PREVIEW — NOT BILLING")}</span><h2>{t("قيمة قابلة للتفسير وليست ادعاء عائد مالي")}</h2><p>{t("تعرض الأرقام نشاط المحاكاة فقط. لا أسعار، لا مدفوعات، ولا تقدير وفورات غير قابل للتحقق.")}</p></div></section><div className="demo-kpi-grid"><Kpi label={t("سجلات مستوردة")} value={String(state.usagePreview.importedTransactions)} /><Kpi label={t("تنفيذات رقابية")} value={String(state.usagePreview.controlExecutions)} /><Kpi label={t("تشغيلات Agent")} value={String(state.usagePreview.agentRuns)} /><Kpi label={t("تعافٍ موثّق")} value={money(metrics.verifiedRecoveryMinor)} /></div></div>;
}

function Kpi({ label, value }: { label: string; value: string }) {
  const t = useDemoText();
  return <article className="demo-kpi is-teal"><span><Activity /></span><div><small>{t(label)}</small><strong>{t(value)}</strong></div></article>;
}

function agentForRule(ruleId: string): AgentType {
  if (ruleId.startsWith("BNK-")) return "BANK_AGENT";
  if (ruleId.startsWith("AR-")) return "RECEIVABLES_AGENT";
  if (ruleId.startsWith("EXP-")) return "EXPENSE_AGENT";
  if (ruleId.startsWith("CLS-")) return "FINANCIAL_CLOSE_AGENT";
  return "ACCOUNTING_AGENT";
}
