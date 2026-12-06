"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { readCommercialOffice } from "@/lib/pilot-commercial-office";
import { decimal } from "@/application/public-trial/ledger";
import { commercialRuleLabel } from "./public-trial/commercial-workspace";
import "./pilot-commercial.css";

type Office = Awaited<ReturnType<typeof readCommercialOffice>>;
type OfficeTask = NonNullable<Office["clients"][number]["pending"][number]["task"]>;
const tradeLabels: Record<string, [string, string]> = {
  "unmatched-receipt": ["استلام غير مفوتر", "Unmatched receipt"],
  "uninvoiced-delivery": ["تسليم غير مفوتر", "Uninvoiced delivery"],
  "price-variance": ["فرق سعر مورد", "Supplier price variance"],
  "clearing-difference": ["فرق حساب المقاصة", "Clearing account difference"],
};
const taskLabels: Record<string, [string, string]> = {
  NEW: ["جديدة", "New"], ASSIGNED: ["مُسندة", "Assigned"], UNDER_REVIEW: ["قيد المراجعة", "Under review"],
  CORRECTION_REQUIRED: ["تحتاج تصحيحًا", "Correction required"], RESOLVED: ["مكتملة", "Resolved"],
};

export function PilotCommercialOffice({ office, officeId, english }: { office: Office; officeId: string; english: boolean }) {
  const router = useRouter();
  const [companyId, select] = useState(office.clients[0]?.companyId ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"saved" | "failed" | null>(null);
  const [filter, setFilter] = useState({ status: "", assignee: "", priority: "" });
  const pending = useRef<{ key: string; id: string } | null>(null);
  const t = (ar: string, en: string) => english ? en : ar;
  const selected = office.clients.find(item => item.companyId === companyId) ?? office.clients[0];
  const lang = english ? "en" : "ar";

  async function review(event: FormEvent<HTMLFormElement>, documentId: string, task?: OfficeTask | null, guided = false) {
    event.preventDefault();
    if (!selected || busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const action = String(data.get("nextAction") ?? "");
    const workflow = guided && action === "assign" ? { action, version: task?.version ?? 0, assigneeId: data.get("assigneeId"),
      dueAt: data.get("dueAt"), priority: data.get("priority"), description: data.get("description") }
      : guided ? { action, version: task?.version ?? 0 } : undefined;
    const payload = { companyId: selected.companyId, documentId, note: String(data.get("note") ?? "").trim(), done: data.has("done"), workflow };
    const key = JSON.stringify(payload);
    const requestId = pending.current?.key === key ? pending.current.id : crypto.randomUUID();
    pending.current = { key, id: requestId };
    setBusy(true); setResult(null);
    try {
      const response = await fetch(`/api/offices/${officeId}/commercial-review`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload, requestId }) });
      if (!response.ok) throw new Error();
      form.reset(); pending.current = null; setResult("saved"); router.refresh();
    } catch { setResult("failed"); }
    finally { setBusy(false); }
  }
  const reviewed = selected?.pending.filter(row => (!filter.status || (row.task?.status ?? "NEW") === filter.status) &&
    (!filter.assignee || row.task?.assigneeId === filter.assignee) && (!filter.priority || (row.task?.priority ?? "NORMAL") === filter.priority)) ?? [];

  return <section className="pilot-commercial" lang={lang} dir={english ? "ltr" : "rtl"}>
    <header className="trial-card"><h1>{t("مركز رقابة مكتب المحاسبة", "Accounting office control center")}</h1><p>{office.name}</p>
      <div className="trial-actions"><Link className="trial-secondary" href={`/office/${officeId}`}>{t("ملف المكتب والتعيينات", "Office profile & assignments")}</Link>
        <Link className="trial-secondary" href={`/office/${officeId}/commercial?lang=${english ? "ar" : "en"}`}>{english ? "العربية" : "English"}</Link></div>
      <label>{t("الشركة المفوضة", "Authorized company")}<select value={selected?.companyId ?? ""} onChange={event => { select(event.target.value); setResult(null); setFilter({ status: "", assignee: "", priority: "" }); }}>
        {!office.clients.length && <option value="">{t("لا توجد شركات مفوضة ومُسندة", "No authorized and assigned companies")}</option>}
        {office.clients.map(item => <option key={item.companyId} value={item.companyId}>{item.name}</option>)}</select></label>
    </header>
    {office.clients.length > 0 && <section className="trial-card"><h2>{t("الشركات المفوضة", "Authorized portfolio")}</h2>
      <ul className="trial-list">{office.clients.map(client => <li key={client.companyId}>
        <button type="button" className="trial-secondary" aria-pressed={client.companyId === selected?.companyId} onClick={() => {
          select(client.companyId); setResult(null); setFilter({ status: "", assignee: "", priority: "" });
        }}>{client.name}</button>
        <span>{t("غير مرحّل", "Unposted")} {client.unposted} · {t("بانتظار المراجعة", "In review")} {client.pending.length}
          {client.inventory ? " · " + t("حسابات مخزون بفروق", "Inventory accounts with differences") + " " + client.inventory.differences : ""}</span>
      </li>)}</ul></section>}
    {selected && <>
      {selected.advancedFinance&&<section className="trial-card">
        <h2>{t("رقابة V6 لمكتب المحاسبة","V6 accounting office controls")}</h2>
        <div className="trial-metrics v4-kpis">
          {[[t("صافي الأصول","Net fixed assets"),decimal(selected.advancedFinance.fixedNet)+" EGP"],
            [t("دفعات إهلاك قيد المراجعة","Depreciation awaiting review"),selected.advancedFinance.depreciationPending],
            [t("مراكز التكلفة","Cost centers"),selected.advancedFinance.centers],
            [t("الفروع","Branches"),selected.advancedFinance.branches],
            [t("كشوف بنك مفتوحة","Open bank statements"),selected.advancedFinance.bankOpen],
            [t("نتائج Guardian","Guardian findings"),selected.advancedFinance.findings]].map(([label,value])=>
              <div key={label}>{label}<strong><bdi>{value}</bdi></strong></div>)}
        </div>
      </section>}
      <section className="trial-card"><h2>{t("ملخص الشركة", "Company summary")}</h2>
        <p>{t("المحاسبون المعيّنون", "Assigned accountants")} · {selected.staff.join("، ")}</p>
        {selected.currency && <div className="trial-metrics v4-kpis">{[[t("إيرادات", "Revenue"), selected.financial.revenue], [t("مصروفات", "Expenses"), selected.financial.expenses],
          [t("صافي النتيجة", "Net result"), selected.financial.profit], [t("أصول", "Assets"), selected.financial.assets], [t("التزامات", "Liabilities"), selected.financial.liabilities],
          ...(selected.balances ? [[t("مدينون", "Receivables"), decimal(selected.balances.receivable)], [t("دائنون", "Payables"), decimal(selected.balances.payable)]] : [])]
          .map(([label, amount]) => <div key={label}>{label}<strong><bdi>{amount} {selected.currency}</bdi></strong></div>)}</div>}
        {selected.balances?.through && <p>{t("الأرصدة المفتوحة حتى", "Outstanding through")} <bdi>{selected.balances.through}</bdi></p>}
        {selected.inventory && <p>{t("قيمة المخزون", "Inventory value")} <bdi>{decimal(selected.inventory.value)} EGP</bdi></p>}
        {selected.trade && <p>{t("استلام غير مفوتر", "Unmatched goods receipts")} {selected.trade.receipts.length} ·
          {" "}{t("تسليم غير مفوتر", "Uninvoiced deliveries")} {selected.trade.deliveries.length} ·
          {" "}{t("فروق المقاصة", "Clearing differences")} <bdi>{decimal(selected.trade.grni.difference)} / {decimal(selected.trade.delivered.difference)} EGP</bdi></p>}
        {selected.unreviewedImports !== null && <p><Link href={"/company/" + selected.companyId + "/accounting/commercial?panel=imports&lang=" + lang}>{t("دفعات Excel تنتظر المراجعة", "Excel batches awaiting review")}</Link>
          {" "}{selected.unreviewedImports}</p>}
        {selected.periods.length > 0 && <p>{t("فترات مفتوحة", "Open periods")} {selected.periods.filter(row => row.status === "OPEN").length} ·
          {" "}{t("فترات مقفلة", "Closed periods")} {selected.periods.filter(row => row.status === "CLOSED").length}</p>}
      </section>
      <section className="trial-card"><h2>{t("مهام مراجعة الفواتير والقيود", "Invoice and journal review tasks")}</h2>
        <p>{t("طلبات رد قيد المراجعة", "Refunds in review")} {selected.pending.filter(row => row.kind === "refund").length} ·
          {" "}{t("المهام المتأخرة في القائمة", "Overdue tasks in the queue")} {selected.pending.filter(row => !row.completed && row.task?.dueAt && row.task.dueAt < selected.today).length}</p>
        {result && <p role={result === "saved" ? "status" : "alert"}>{result === "saved" ? t("تم تسجيل ملاحظة المكتب.", "Office review note saved.") : t("تعذر تسجيل الملاحظة. تحقق من التفويض وحالة المستند.", "Could not save the note. Check delegation and document status.")}</p>}
        <div className="trial-fields">
          <label>{t("حالة المهمة", "Task status")}<select value={filter.status} onChange={event => setFilter({ ...filter, status: event.target.value })}>
            <option value="">{t("الكل", "All")}</option>{Object.entries(taskLabels).map(([id, label]) => <option key={id} value={id}>{t(...label)}</option>)}</select></label>
          <label>{t("المحاسب", "Assigned accountant")}<select value={filter.assignee} onChange={event => setFilter({ ...filter, assignee: event.target.value })}>
            <option value="">{t("الكل", "All")}</option>{selected.staffOptions.map(staff => <option key={staff.id} value={staff.id}>{staff.name}</option>)}</select></label>
          <label>{t("الأولوية", "Task priority")}<select value={filter.priority} onChange={event => setFilter({ ...filter, priority: event.target.value })}>
            <option value="">{t("الكل", "All")}</option><option value="LOW">{t("منخفضة", "Low")}</option><option value="NORMAL">{t("عادية", "Normal")}</option><option value="HIGH">{t("عالية", "High")}</option></select></label>
        </div>
        {reviewed.length ? <ul className="trial-list">{reviewed.map(item => <li key={item.id}>
          <div><strong>{item.reference}</strong><small><bdi>{item.date}</bdi> · {item.completed ? t("متابعة المكتب مكتملة", "Office review complete") : t("بانتظار متابعة المكتب", "Awaiting office review")}</small>
            {item.missing === true && <small>{t("لا يوجد مرفق مصدر مرتبط", "Source attachment missing")}</small>}</div>
          {item.task && <div><strong>{t(...(taskLabels[item.task.status] ?? taskLabels.NEW))}</strong>
            <small>{selected.staffOptions.find(staff => staff.id === item.task?.assigneeId)?.name} {item.task.dueAt}</small>
            {item.task.description && <small>{item.task.description}</small>}{item.task.resolution && <small>{item.task.resolution}</small>}</div>}
          <Link className="trial-secondary" href={item.commercialId ? `/company/${selected.companyId}/accounting/commercial?lang=${lang}&document=${item.commercialId}`
            : `/company/${selected.companyId}/accounting?lang=${lang}&journal=${item.id}`}>{t("افتح للمراجعة", "Open for review")}</Link>
          {item.commercialId && selected.review && !item.task?.version && <details><summary>{t("ملاحظة المحاسب", "Accountant note")}</summary>
            <form onSubmit={event => void review(event, item.commercialId!)} className="trial-fields">
              <label>{t("التعليق", "Comment")}<textarea name="note" required maxLength={600}/></label>
              <label><input type="checkbox" name="done" defaultChecked={item.completed}/> {t("متابعة المكتب مكتملة", "Office review complete")}</label>
              <button disabled={busy}>{t("حفظ الملاحظة", "Save note")}</button>
            </form></details>}
          {item.commercialId && selected.review && office.manages && item.task?.status !== "RESOLVED" && <details>
            <summary>{t("إسناد مهمة", "Assign task")}</summary>
            <form className="trial-fields" onSubmit={event => void review(event, item.commercialId!, item.task, true)}>
              <input type="hidden" name="nextAction" value="assign"/>
              <label>{t("تعيين إلى", "Assign to")}<select name="assigneeId" required>
                <option value="">{t("اختر محاسبًا", "Choose an accountant")}</option>{selected.staffOptions.map(staff => <option value={staff.id} key={staff.id}>{staff.name}</option>)}</select></label>
              <label>{t("استحقاق المهمة", "Task due date")}<input type="date" name="dueAt" required/></label>
              <label>{t("أولوية المهمة", "Priority")}<select name="priority" defaultValue="NORMAL">
                <option value="LOW">{t("منخفضة", "Low")}</option><option value="NORMAL">{t("عادية", "Normal")}</option><option value="HIGH">{t("عالية", "High")}</option></select></label>
              <label>{t("وصف المهمة", "Task description")}<input name="description" maxLength={240} required/></label>
              <label>{t("تعليق الإسناد", "Assignment note")}<textarea name="note" maxLength={600} required/></label>
              <button disabled={busy}>{t("حفظ الإسناد", "Save assignment")}</button>
            </form></details>}
          {item.commercialId && item.task && item.task.assigneeId === office.userId && item.task.status !== "RESOLVED" && <details>
            <summary>{t("تحديث المهمة", "Update task")}</summary>
            <form className="trial-fields" onSubmit={event => void review(event, item.commercialId!, item.task, true)}>
              <label>{t("الخطوة التالية", "Next step")}<select name="nextAction">
                {item.task.status === "UNDER_REVIEW" ? <>
                  <option value="request-correction">{t("طلب تصحيح", "Request correction")}</option><option value="resolve">{t("حل المهمة", "Resolve task")}</option>
                </> : <option value="start">{t("بدء المراجعة", "Start review")}</option>}
              </select></label>
              <label>{t("الدليل أو التعليق", "Evidence or comment")}<textarea name="note" maxLength={600} required/></label>
              <button disabled={busy}>{t("تسجيل التحديث", "Save update")}</button>
            </form></details>}
        </li>)}</ul> : <p>{t("لا توجد قيود بانتظار المراجعة.", "No journals are awaiting review.")}</p>}
        <p>{t("تعليق المكتب يوثّق المتابعة. الاعتماد والترحيل إجراءات منفصلة حسب الصلاحية.", "Office comments track review. Approval and posting are separate authorized actions.")}</p>
      </section>
      <section className="trial-card"><h2>{t("ملاحظات Guardian", "Guardian findings")}</h2>
        {!!selected.trade?.findings.length && <ul>{selected.trade.findings.map(issue => <li key={issue.rule + (issue.sourceId ?? issue.reference)}>
          <bdi>{issue.reference}</bdi> · {t(...tradeLabels[issue.rule])} · <bdi>{issue.evidence}</bdi></li>)}</ul>}
        {!!selected.inventory?.findings.length && <ul>{selected.inventory.findings.map((issue, index) => <li key={issue.rule + index}>
          <bdi>{issue.evidence}</bdi> · {t("ضابط المخزون", "Inventory control")} {issue.rule}</li>)}</ul>}
        {!!selected.overdue.length && <ul>{selected.overdue.map(issue => <li key={issue.id}>
          <Link href={`/company/${selected.companyId}/accounting/commercial?lang=${lang}&document=${issue.id}`}>{issue.reference}</Link>
          {" · "}{t("مستحق متأخر", "Overdue balance")} <bdi>{decimal(issue.open)} EGP</bdi> · <bdi>{issue.dueDate}</bdi></li>)}</ul>}
        {selected.findings.length ? <ul>{selected.findings.map(item => <li key={item.rule + (item.id ?? item.reference)}>
          {item.id ? <Link href={`/company/${selected.companyId}/accounting/commercial?lang=${lang}&document=${item.id}`}>{item.reference}</Link> : item.reference} · {commercialRuleLabel(item.rule, t)}</li>)}</ul>
          : <p>{t("لا توجد ملاحظات تجارية في التقرير الحالي.", "No commercial findings in the current report.")}</p>}
      </section>
      <section className="trial-card"><h2>{t("سجل مراجعات المكتب", "Office review history")}</h2>
        {selected.history.length ? <ol className="trial-list">{selected.history.map(item => <li key={item.id}><div><strong>{item.reference} · {item.by}</strong><small>{item.note}</small></div>
          <time dateTime={item.at}><bdi>{item.at.slice(0, 10)}</bdi></time></li>)}</ol> : <p>{t("لم تسجل ملاحظات بعد.", "No review notes yet.")}</p>}
      </section>
    </>}
  </section>;
}
