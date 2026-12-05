"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { accountClasses, reportKinds, type ReportKind } from "@/application/pilot/contracts";
import type { readPilotWorkspace } from "@/lib/pilot-reporting";
import "./pilot-workspace.css";

type Data = Awaited<ReturnType<typeof readPilotWorkspace>>;
type Filter = { period?: string; account?: string; journal?: string; after?: string; report: ReportKind };
type Line = { accountId: string; debit: string; credit: string };
const blank = (): Line => ({ accountId: "", debit: "", credit: "" });
const field = (form: FormData, name: string) => String(form.get(name) ?? "");
const labels: Record<ReportKind, [string, string]> = {
  dashboard: ["لوحة التشغيل", "Dashboard"], journal: ["دفتر اليومية", "Journal report"],
  ledger: ["دفتر الأستاذ العام", "General ledger"], trial: ["ميزان المراجعة", "Trial balance"],
  income: ["قائمة الدخل", "Income statement"], position: ["المركز المالي", "Financial position"],
};
const classifications: Record<typeof accountClasses[number], string> = { ASSET: "أصل", LIABILITY: "التزام", EQUITY: "حقوق ملكية", REVENUE: "إيراد", EXPENSE: "مصروف" };
const statuses: Record<string, [string, string]> = {
  DRAFT: ["مسودة", "Draft"], SUBMITTED: ["قيد المراجعة", "In review"], APPROVED: ["معتمد", "Approved"],
  REJECTED: ["مرفوض", "Rejected"], POSTED: ["مرحّل", "Posted"], PENDING: ["بانتظار المراجعة", "Awaiting review"],
  REVIEWED: ["تمت المراجعة", "Reviewed"], NEEDS_CHANGES: ["يحتاج تعديلًا", "Needs changes"],
};
const errors: Record<string, [string, string]> = {
  CONFIGURE_CURRENCY: ["اضبط عملة مدعومة في ملف الشركة أولًا.", "Configure a supported base currency in the company profile first."],
  PERIOD_CLOSED: ["التاريخ خارج فترة مفتوحة.", "The date is outside an open period."],
  BEFORE_BOOK: ["التاريخ يسبق تاريخ افتتاح الدفتر.", "The date precedes the opening date."],
  DUPLICATE_REFERENCE: ["الكود أو المرجع موجود داخل الشركة.", "The code or reference already exists in this company."],
  UNBALANCED: ["لا يمكن المتابعة قبل توازن المدين والدائن على حسابين مختلفين.", "Balance debit and credit across at least two different accounts."],
  INVALID_LINE: ["اكتب مبلغًا موجبًا في طرف واحد لكل سطر.", "Enter a positive amount on one side of each line."],
  ACCOUNT_UNAVAILABLE: ["أحد الحسابات غير نشط أو غير قابل للترحيل.", "One account is inactive or cannot receive postings."],
  SELF_APPROVAL: ["يجب أن يراجع القيد شخص آخر.", "A different person must review this entry."],
  DOCUMENT_UNAVAILABLE: ["المستند غير متاح.", "This document is unavailable."],
  FORBIDDEN: ["الصلاحية غير متاحة لهذا الإجراء.", "You are not authorized to perform this action."],
  STALE_JOURNAL: ["تغيّر القيد. حدّث الصفحة وراجع الحالة.", "The entry changed. Refresh and review its status."],
  OVERLAPPING_PERIOD: ["الفترة تتداخل مع فترة موجودة.", "The period overlaps an existing period."],
  PENDING_JOURNALS: ["راجع القيود المقدمة والمعتمدة قبل الإقفال.", "Resolve submitted and approved journals before closing."],
  SESSION_REQUIRED: ["سجّل الدخول مرة أخرى.", "Sign in again."],
};

export function PilotWorkspace({ data, filter, english }: { data: Data; filter: Filter; english: boolean }) {
  const router = useRouter();
  const busyRef = useRef(false);
  const editing = data.detail && data.detail.isMine && !data.detail.commercialDocumentId && !data.detail.reversalOfId && !data.detail.hasRestrictedDocument && ["DRAFT", "REJECTED"].includes(data.detail.status);
  const [lines, setLines] = useState<Line[]>(() => editing ? data.detail!.lines : [blank(), blank()]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState({ error: false, message: "" });
  const t = (ar: string, en: string) => english ? en : ar;
  const translate = (pair: [string, string]) => t(...pair);
  const root = `/company/${data.grants.organization.id}`;
  const api = `/api/organizations/${data.grants.organization.id}/accounting`;
  const openPeriod = data.periods.find(period => !period.closed);
  const eligibleAccounts = data.accounts.filter(account => account.active && account.postable);
  const detail = data.detail;

  function url(values: Filter & { lang?: string }) {
    const params = new URLSearchParams();
    for (const [key, val] of Object.entries(values)) if (val) params.set(key, val);
    if (!params.has("lang") && english) params.set("lang", "en");
    if (params.get("lang") === "ar") params.delete("lang");
    return root + "/accounting?" + params.toString();
  }
  function exportUrl() {
    const params = new URLSearchParams({ report: filter.report, format: "csv" });
    if (data.periodId) params.set("period", data.periodId);
    if (filter.account) params.set("account", filter.account);
    if (filter.after) params.set("after", filter.after);
    return api + "?" + params.toString();
  }
  async function send(body: Record<string, unknown>, showJournal = false) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNotice({ error: false, message: "" });
    try {
      const response = await fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) {
        setNotice({ error: true, message: errors[result.code] ? translate(errors[result.code])
          : t("تعذر إكمال العملية. راجع البيانات والحالة ثم أعد المحاولة.", "Could not complete the operation. Check the data and current status.") });
        return;
      }
      setNotice({ error: false, message: t("تم الحفظ.", "Saved.") });
      if (showJournal && result.id) router.push(url({ ...filter, journal: result.id }));
      router.refresh();
    } catch { setNotice({ error: true, message: t("الاتصال غير متاح مؤقتًا.", "Connection temporarily unavailable.") }); }
    finally { busyRef.current = false; setBusy(false); }
  }
  function form(event: FormEvent<HTMLFormElement>, run: (values: FormData) => void) {
    event.preventDefault();
    run(new FormData(event.currentTarget));
  }
  function periodForm(action: "setup" | "period") {
    return <form className="pilot-fields" onSubmit={event => form(event, values => void send({
      action, name: field(values, "name"), start: field(values, "start"), end: field(values, "end"),
    }))}>
      <label>{t("اسم الفترة", "Period name")}<input name="name" required maxLength={100} /></label>
      <label>{t("تبدأ في", "Starts on")}<input name="start" type="date" required /></label>
      <label>{t("تنتهي في", "Ends on")}<input name="end" type="date" required /></label>
      <button disabled={busy}>{action === "setup" ? t("تهيئة الدفتر", "Set up the book") : t("إضافة فترة", "Add period")}</button>
    </form>;
  }
  const summary = data.report?.summary;
  const dashboards = summary ? [
    [t("الإيرادات", "Revenue"), summary.revenue], [t("المصروفات", "Expenses"), summary.expenses],
    [t("نتيجة الفترة", "Net result"), summary.net], [t("الأصول", "Assets"), summary.assets],
    [t("الالتزامات", "Liabilities"), summary.liabilities], [t("حقوق الملكية", "Equity"), summary.equity],
  ] : [];
  const status = (key: string) => statuses[key] ? translate(statuses[key]) : key;
  return <section className="pilot" dir={english ? "ltr" : "rtl"} lang={english ? "en" : "ar"}>
    <header className="pilot-header"><div><p>{t("مساحة تشغيل الشركة", "Company operations")}</p>
      <h1>{data.grants.organization.tradeName || data.grants.organization.legalName}</h1></div>
      <div className="pilot-actions"><Link href={root}>{t("ملف الشركة والمستندات", "Company profile and documents")}</Link>
        <Link href={`${root}/accounting/commercial?lang=${english ? "en" : "ar"}`}>{t("الدفتر التجاري", "Commercial books")}</Link>
        <Link href={url({ ...filter, lang: english ? "ar" : "en" })}>{english ? "العربية" : "English"}</Link></div>
    </header>
    <nav className="pilot-nav" aria-label={t("تقارير الشركة", "Company reports")}>
      {reportKinds.map(report => <Link key={report} aria-current={filter.report === report ? "page" : undefined}
        href={url({ report, period: data.periodId ?? undefined })}>{translate(labels[report])}</Link>)}
    </nav>
    {notice.message && <p className="pilot-notice" data-error={notice.error} role={notice.error ? "alert" : "status"}>{notice.message}</p>}
    {!data.book ? <section className="pilot-card"><h2>{t("تهيئة الدفتر المحاسبي", "Set up the accounting book")}</h2>
      <p>{t("أكمل العملة في ملف الشركة ثم أنشئ أول فترة. ستبقى النتائج فارغة حتى ترحيل القيود.", "Set the base currency in the company profile, then create the first period. Reports stay empty until journals are posted.")}</p>
      {data.grants.control && periodForm("setup")}
    </section> : <>
      <form className="pilot-card pilot-fields pilot-filters" onSubmit={event => form(event, values => router.push(url({
        report: filter.report, period: field(values, "period"), account: field(values, "account"),
      })))}>
        <label>{t("الفترة", "Period")}<select name="period" defaultValue={data.periodId ?? ""}>{data.periods.map(period =>
          <option key={period.id} value={period.id}>{period.name} · {period.start} – {period.end}</option>)}</select></label>
        <label>{t("الحساب", "Account")}<select name="account" defaultValue={filter.account ?? ""}>
          <option value="">{t("كل الحسابات", "All accounts")}</option>{data.accounts.map(account => <option value={account.id} key={account.id}>{account.code} · {account.name}</option>)}
        </select></label>
        <button>{t("تطبيق", "Apply")}</button>
      </form>
      {summary && <section className="pilot-card pilot-report">
        <header><div><h2>{translate(labels[filter.report])}</h2><p>{t("قيود مرحّلة فقط", "Posted entries only")} · {data.book.currency}</p></div>
          <div className="pilot-actions"><a className="pilot-secondary" href={exportUrl()}>{t("تنزيل CSV", "Download CSV")}</a>
            {filter.after && <Link href={url({ ...filter, after: undefined })}>{t("أول صفحة", "First page")}</Link>}
            {data.report?.next && <Link href={url({ ...filter, after: data.report.next })}>{t("الصفحة التالية", "Next page")}</Link>}
            <button type="button" onClick={() => window.print()}>{t("طباعة / PDF", "Print / PDF")}</button></div></header>
        <div className="pilot-metrics">{dashboards.map(([label, amount]) => <div key={label}><span>{label}</span><strong dir="ltr">{amount}</strong></div>)}</div>
        {summary.reconciled !== null && <p className="pilot-reconciliation" data-error={!summary.reconciled}>
          {summary.reconciled ? t("الميزان ومعادلة المركز المالي متوازنان.", "The trial balance and position equation reconcile.")
            : t("خلل في التسوية. راجع السجلات قبل الاعتماد.", "Reconciliation failed. Review the records before relying on the report.")}</p>}
        {filter.report !== "dashboard" && (data.report!.rows.length ? <div className="pilot-table" tabIndex={0}><table>
          <thead><tr>{data.report!.columns.map(([ar, en]) => <th key={en} scope="col">{t(ar, en)}</th>)}<th scope="col">{t("التفاصيل", "Details")}</th></tr></thead>
          <tbody>{data.report!.rows.map((row, index) => <tr key={index}>
            {row.cells.map((cell, index) => <td key={index} dir={cell.numeric ? "ltr" : undefined}>{cell.value}</td>)}
            <td><div className="pilot-actions">{row.journal && <Link href={url({ ...filter, journal: row.journal })}>{t("القيد", "Entry")}</Link>}
              {row.document && <a href={`/api/documents/${row.document}`}>{t("المستند", "Document")}</a>}</div></td>
          </tr>)}</tbody></table></div> : <p>{t("لا توجد قيود مرحّلة لهذا الاختيار.", "There are no posted entries for this selection.")}</p>)}
      </section>}
      {filter.report === "dashboard" && <>
        <section className="pilot-card"><h2>{t("القيود ومهام المراجعة", "Journals and review tasks")}</h2>
          {data.queue.length ? <ul className="pilot-list">{data.queue.map(row => <li key={row.id}>
            <Link href={url({ ...filter, journal: row.id })}>{row.reference} · {row.description}</Link><span>{row.date} · {status(row.status)}</span></li>)}</ul>
            : <p>{t("لا توجد قيود في هذه الفترة. أضف الحسابات ثم ابدأ أول مسودة.", "No entries in this period. Add accounts and start your first draft.")}</p>}
        </section>
        {data.grants.control && <section className="pilot-card"><h2>{t("دليل الحسابات والفترات", "Chart of accounts and periods")}</h2>
          <form className="pilot-fields" onSubmit={event => form(event, values => {
            const type = field(values, "class");
            void send({ action: "account", code: field(values, "code"), name: field(values, "name"), class: type,
              normalSide: field(values, "side") || (type === "ASSET" || type === "EXPENSE" ? "DEBIT" : "CREDIT"),
              parentId: field(values, "parent") || null, postable: !values.has("group") });
          })}>
            <label>{t("الكود", "Code")}<input name="code" required maxLength={24} /></label>
            <label>{t("اسم الحساب", "Account name")}<input name="name" required maxLength={120} /></label>
            <label>{t("التصنيف", "Class")}<select name="class">{accountClasses.map(item => <option key={item} value={item}>{t(classifications[item], item)}</option>)}</select></label>
            <label>{t("الطبيعة", "Normal side")}<select name="side"><option value="">{t("حسب التصنيف", "Class default")}</option><option value="DEBIT">{t("مدين", "Debit")}</option><option value="CREDIT">{t("دائن", "Credit")}</option></select></label>
            <label>{t("المجموعة الأم", "Parent group")}<select name="parent"><option value="">{t("بدون", "None")}</option>
              {data.accounts.filter(account => !account.postable && account.active).map(account => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></label>
            <label className="pilot-check"><input name="group" type="checkbox" />{t("مجموعة غير قابلة للترحيل", "Non-postable group")}</label>
            <button disabled={busy}>{t("إضافة حساب", "Add account")}</button>
          </form>
          {data.accounts.length > 0 && <ul className="pilot-list">{data.accounts.map(account => <li key={account.id}>
            <span>{account.code} · {account.name}</span><button disabled={busy} onClick={() => void send({ action: "accountState", accountId: account.id, active: !account.active })}>
              {account.active ? t("تعطيل", "Deactivate") : t("تفعيل", "Activate")}</button></li>)}</ul>}
          {periodForm("period")}<ul className="pilot-list">{data.periods.map(period => <li key={period.id}><span>{period.name} · {period.start} – {period.end}</span>
            {period.closed ? <span>{t("مقفلة", "Closed")}</span> : <button disabled={busy} onClick={() => {
              if (window.confirm(t("إقفال الفترة يمنع ترحيل أي قيد جديد فيها. تأكيد؟", "Closing prevents future posting in this period. Continue?"))) void send({ action: "close", periodId: period.id });
            }}>{t("إقفال الفترة", "Close period")}</button>}</li>)}</ul>
        </section>}
      </>}
      {detail && <section className="pilot-card" id="journal-detail">
        <h2>{detail.reference} · {status(detail.status)}</h2><p>{detail.date} · {detail.description}</p>
        {detail.commercialDocumentId && <Link href={`${root}/accounting/commercial?lang=${english ? "en" : "ar"}&document=${detail.commercialDocumentId}`}>{t("افتح المستند التجاري", "Open commercial document")}</Link>}
        {detail.documentId && <a href={`/api/documents/${detail.documentId}`}>{t("تنزيل المستند المرتبط", "Download supporting document")}</a>}
        {detail.reversalOfId && <Link href={url({ ...filter, journal: detail.reversalOfId })}>{t("القيد الأصلي", "Original journal")}</Link>}
        {detail.reversalId && <Link href={url({ ...filter, journal: detail.reversalId })}>{t("القيد العكسي", "Reversal journal")}</Link>}
        <ul className="pilot-list">{detail.lines.map((line, index) => <li key={index}>
          <span>{data.accounts.find(account => account.id === line.accountId)?.name}</span><code dir="ltr">{line.debit} / {line.credit}</code></li>)}</ul>
        <div className="pilot-actions">
          {!detail.commercialDocumentId && data.grants.draft && detail.isMine && detail.status === "DRAFT" && <button disabled={busy} onClick={() => void send({ action: "submit", journalId: detail.id, version: detail.version })}>{t("إرسال للمراجعة", "Submit for review")}</button>}
          {!detail.commercialDocumentId && data.grants.control && detail.status === "APPROVED" && <button disabled={busy} onClick={() => void send({ action: "post", journalId: detail.id, version: detail.version })}>{t("ترحيل القيد", "Post entry")}</button>}
        </div>
        {!detail.commercialDocumentId && data.grants.review && !detail.isMine && detail.status === "SUBMITTED" && <form className="pilot-fields" onSubmit={event => form(event, values => {
          const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          const action = button?.value === "reject" ? "reject" : "approve";
          const note = field(values, "note").trim();
          if (action === "reject" && !note) { setNotice({ error: true, message: t("اكتب سبب الرفض.", "Enter a reason for rejection.") }); return; }
          void send({ action, journalId: detail.id, version: detail.version, ...(note ? { note } : {}) });
        })}>
          <label>{t("ملاحظة المراجع", "Review comment")}<input name="note" maxLength={600} /></label>
          <button disabled={busy} value="approve">{t("اعتماد", "Approve")}</button><button disabled={busy} value="reject">{t("رفض", "Reject")}</button>
        </form>}
        {!detail.commercialDocumentId && data.grants.control && detail.status === "POSTED" && !detail.reversalOfId && !detail.reversalId && <form className="pilot-fields"
          onSubmit={event => form(event, values => void send({ action: "reverse", journalId: detail.id, date: field(values, "date"), description: field(values, "description") }, true))}>
          <label>{t("تاريخ العكس", "Reversal date")}<input type="date" name="date" required /></label>
          <label>{t("سبب العكس", "Reason for reversal")}<input name="description" maxLength={500} required /></label>
          <button disabled={busy}>{t("إنشاء مسودة قيد عكسي", "Draft reversal")}</button>
        </form>}
        <ul className="pilot-list">{detail.events.map((event, index) => <li key={index}><time dateTime={event.at}>{event.at.slice(0, 10)}</time><span>{event.note ?? event.action}</span></li>)}</ul>
      </section>}
      {data.grants.draft && (filter.report === "dashboard" || editing) && openPeriod && eligibleAccounts.length >= 2 && <section className="pilot-card">
        <h2>{editing ? t("تعديل المسودة", "Edit draft") : t("قيد يومية جديد", "New journal entry")}</h2>
        <form onSubmit={event => form(event, values => void send({
          action: editing ? "edit" : "draft", ...(editing && detail ? { journalId: detail.id, version: detail.version } : {}),
          reference: field(values, "reference"), date: field(values, "date"), description: field(values, "description"),
          documentId: field(values, "document") || null, lines: lines.map(line => ({ ...line, debit: line.debit || "0", credit: line.credit || "0" })),
        }, true))}>
          <div className="pilot-fields">
            <label>{t("المرجع", "Reference")}<input name="reference" maxLength={48} required defaultValue={editing ? detail?.reference : ""} /></label>
            <label>{t("التاريخ", "Date")}<input name="date" type="date" required defaultValue={editing ? detail?.date : openPeriod.start} /></label>
            <label>{t("البيان", "Description")}<input name="description" maxLength={500} required defaultValue={editing ? detail?.description : ""} /></label>
            {data.documents.length > 0 && <label>{t("مستند داعم", "Supporting document")}<select name="document" defaultValue={editing ? detail?.documentId ?? "" : ""}>
              <option value="">{t("بدون", "None")}</option>{data.documents.map(document => <option key={document.id} value={document.id}>{document.title}</option>)}</select></label>}
          </div>
          <div className="pilot-entry-lines">{lines.map((line, index) => {
            const update = (field: keyof Line, value: string) => setLines(current => current.map((row, i) => i === index ? { ...row, [field]: value } : row));
            return <div className="pilot-fields" key={index}>
              <label>{t("الحساب", "Account")} {index + 1}<select required value={line.accountId} onChange={event => update("accountId", event.target.value)}>
                <option value="">{t("اختر", "Select")}</option>{eligibleAccounts.map(account => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></label>
              <label>{t("مدين", "Debit")}<input dir="ltr" inputMode="decimal" value={line.debit} onChange={event => update("debit", event.target.value)} /></label>
              <label>{t("دائن", "Credit")}<input dir="ltr" inputMode="decimal" value={line.credit} onChange={event => update("credit", event.target.value)} /></label>
              {lines.length > 2 && <button type="button" onClick={() => setLines(current => current.filter((_, i) => i !== index))}>{t("حذف السطر", "Remove line")}</button>}
            </div>;
          })}</div>
          <div className="pilot-actions"><button type="button" disabled={lines.length >= 24} onClick={() => setLines(current => [...current, blank()])}>{t("إضافة سطر", "Add line")}</button>
            <button disabled={busy}>{t("حفظ مسودة", "Save draft")}</button></div>
        </form>
      </section>}
    </>}
    {filter.report === "dashboard" && data.grants.documents && <section className="pilot-card"><h2>{t("مراجعة المستندات", "Document review")}</h2>
      {data.documents.length ? <ul className="pilot-list pilot-documents">{data.documents.map(document => <li key={document.id}>
        <div><a href={`/api/documents/${document.id}`}>{document.title}</a> · {status(document.status)}
          {document.events.map((event, index) => <p key={index}>{event.at.slice(0, 10)} · {event.note}</p>)}</div>
        {data.grants.review && <form className="pilot-fields" onSubmit={event => form(event, values => void send({
          action: "documentReview", documentId: document.id, status: field(values, "status"), note: field(values, "note"),
        }))}><label>{t("الحالة", "Status")}<select name="status"><option value="REVIEWED">{status("REVIEWED")}</option><option value="NEEDS_CHANGES">{status("NEEDS_CHANGES")}</option></select></label>
          <label>{t("ملاحظة", "Note")}<input name="note" required maxLength={600} /></label><button disabled={busy}>{t("حفظ المراجعة", "Save review")}</button></form>}
      </li>)}</ul> : <p>{t("لا توجد مستندات متاحة. راجع تبويب المستندات في ملف الشركة.", "No documents are available. See the documents tab in the company profile.")}</p>}
    </section>}
  </section>;
}
