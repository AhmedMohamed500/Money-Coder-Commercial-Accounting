"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, BookOpen, Building2, ChartNoAxesCombined, CircleAlert, CircleCheck, FileText, Layers3, Printer, ShieldCheck } from "lucide-react";
import { acknowledge, activeCompany, addDocument, closePeriod, createCompany, decimal, draftReversal, emptyTrial, findings,
  removeDocument, saveAccount, saveDraft, selectCompany, transition, TrialError, type Trial } from "@/application/public-trial/ledger";
import { asCsv, reportViews, sandboxReports, type ReportView } from "@/application/public-trial/reports";
import { readTrial, updateTrial } from "@/application/public-trial/storage";
import { AccountEditor, attachmentLabel, DraftEditor, onForm, TemplateEditor, value, type DraftValues } from "./editor";
import { classNames, localized, messages, statusNames, warning, type Translate } from "./labels";
import type { Account, JournalEntry } from "@/domain/demo/types";

type Section = "overview" | "accounts" | "entries" | "reports" | "documents" | "checks";
const navigation = [
  ["overview", ["نظرة عامة", "Overview"], Building2], ["accounts", ["دليل الحسابات", "Chart of accounts"], Layers3],
  ["entries", ["القيود والعمليات", "Entries and transactions"], BookOpen], ["reports", ["التقارير", "Reports"], ChartNoAxesCombined],
  ["documents", ["مستندات العيّنة", "Sample documents"], FileText], ["checks", ["التحقق المحاسبي", "Accounting checks"], ShieldCheck],
] as const;
const reportNames: Record<ReportView, [string, string]> = { dashboard: ["المؤشرات", "KPIs"], journal: ["اليومية", "Journal"],
  ledger: ["الأستاذ العام", "General ledger"], trial: ["ميزان المراجعة", "Trial balance"], income: ["قائمة الدخل", "Income statement"], position: ["المركز المالي", "Financial position"] };
const guide = [
  ["accounts", "جهّز دليل الحسابات", "Set up the chart"],
  ["opening", "أدخل قيد الافتتاح", "Enter opening balances"],
  ["manual", "أضف قيدًا ورحّله", "Record and post an entry"],
  ["ledger", "راجع الأستاذ العام", "Check the general ledger"],
  ["trial", "طابق ميزان المراجعة", "Check the trial balance"],
  ["position", "استعرض القوائم المالية", "View the statements"],
] as const;
const channelName = "money-coder-public-trial-v1";

function treeOrder(accounts: Account[]) {
  const groups = new Map<string | undefined, Account[]>();
  for (const account of [...accounts].sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }))) {
    const siblings = groups.get(account.parentId) ?? [];
    siblings.push(account);
    groups.set(account.parentId, siblings);
  }
  const children = (parent?: string): Account[] => (groups.get(parent) ?? []).flatMap(account => [account, ...children(account.id)]);
  return children();
}

export function TrialWorkspace() {
  const [state, setState] = useState<Trial>(() => emptyTrial());
  const [ready, setReady] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [section, setSection] = useState<Section>("overview");
  const [report, setReport] = useState<ReportView>("dashboard");
  const [period, setPeriod] = useState("");
  const [accountFilter, setAccountFilter] = useState("");
  const [query, setQuery] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [accountEdit, setAccountEdit] = useState("");
  const [entryId, setEntryId] = useState("");
  const [mode, setMode] = useState<"manual" | "opening" | "simple">("manual");
  const [showCompany, setShowCompany] = useState(false);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const broadcast = useRef<BroadcastChannel | null>(null);
  const main = useRef<HTMLDivElement>(null);
  const english = state.locale === "en";
  const t: Translate = (ar, en) => english ? en : ar;
  const company = activeCompany(state);
  const accounts = state.accounts.filter(item => item.organizationId === state.companyId);
  const entries = state.journals.filter(item => item.organizationId === state.companyId);
  const periods = state.financialPeriods.filter(item => item.organizationId === state.companyId);
  const documents = state.documents.filter(item => item.organizationId === state.companyId);
  const opened = entries.find(item => item.id === entryId);
  const data = sandboxReports(state, period, accountFilter, report, english);
  const ledgerAccounts = accounts.filter(account => account.postingAllowed);
  const status = (key: string) => statusNames[key] ? t(...statusNames[key]) : key;
  const label = (account?: Account) => account ? account.code + " · " + account.name : "—";
  const filteredAccounts = treeOrder(accounts).filter(account => (!classFilter || account.type === classFilter) && (account.code + " " + account.name).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const isOpeningExisting = entries.some(entry => entry.source === "OPENING");

  useEffect(() => {
    let active = true;
    const reload = () => readTrial().then(result => { if (active) { setState(result); setReady(true); setStorageFailed(false); } })
      .catch(() => { if (active) { setReady(true); setStorageFailed(true); } });
    void reload();
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(channelName);
    broadcast.current = channel;
    if (channel) channel.onmessage = () => void reload();
    return () => { active = false; channel?.close(); broadcast.current = null; };
  }, []);

  function go(next: Section) {
    setSection(next);
    setError("");
    setUpdated(false);
    requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
  }
  function clearSelection() {
    setPeriod(""); setAccountFilter(""); setQuery(""); setClassFilter(""); setAccountEdit(""); setEntryId(""); setMode("manual");
  }
  async function apply(change: (trial: Trial) => void, done?: () => void, reset = false) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(""); setUpdated(false);
    try {
      const next = await updateTrial(state.revision, change, reset);
      setState(next);
      broadcast.current?.postMessage("changed");
      done?.();
      setUpdated(true);
    } catch (cause) {
      const code = cause instanceof TrialError ? cause.message : "STORAGE";
      if (code === "STALE") await readTrial().then(setState).catch(() => undefined);
      setError(code);
    } finally { lock.current = false; setBusy(false); }
  }
  function addEntry(draft: DraftValues) {
    let next = "";
    void apply(trial => { next = saveDraft(trial, draft).id; }, () => { setEntryId(next); go("entries"); });
  }
  function openReport(next: ReportView, filter = "") { setReport(next); setAccountFilter(filter); go("reports"); }
  function openJournal(entry: JournalEntry | string) { setEntryId(typeof entry === "string" ? entry : entry.id); go("entries"); }
  function download() {
    const blob = new Blob([asCsv(data.report, english)], { type: "text/csv;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = "money-coder-" + report + ".csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  function companyForm() {
    return <form className="trial-fields" onSubmit={event => onForm(event, form => void apply(trial => createCompany(trial, {
      name: value(form, "company"), activity: value(form, "activity"), year: Number(value(form, "year")),
      openingDate: value(form, "opening"), preset: form.has("preset"),
    }), () => { clearSelection(); setShowCompany(false); go("overview"); }))}>
      <label>{t("اسم الشركة التجريبية", "Example company name")}<input name="company" required maxLength={80} autoComplete="off" /></label>
      <label>{t("النشاط", "Activity")}<input name="activity" required maxLength={100} autoComplete="off" /></label>
      <label>{t("السنة المالية", "Financial year")}<input name="year" defaultValue={2026} type="number" min={2000} max={2099} required /></label>
      <label>{t("تاريخ الافتتاح", "Opening date")}<input name="opening" type="date" defaultValue="2026-01-01" required /></label>
      <label>{t("العملة", "Currency")}<input value="EGP" readOnly /></label>
      <label className="trial-check"><input type="checkbox" name="preset" />{t("أضف دليل حسابات جاهز", "Include a sample chart of accounts")}</label>
      <button disabled={busy}>{t("إنشاء الشركة", "Create company")}</button>
    </form>;
  }
  function openGuide(step: typeof guide[number][0]) {
    if (step === "accounts") go("accounts");
    else if (step === "opening" || step === "manual") {
      setEntryId("");
      setMode(step);
      go("entries");
    } else openReport(step, step === "ledger" ? ledgerAccounts[0]?.id : undefined);
  }

  return <main className="trial-shell" dir={english ? "ltr" : "rtl"} lang={english ? "en" : "ar"}>
    <header className="trial-top">
      {/* This standalone export uses document navigation so the browser never requests RSC payloads. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className="trial-brand" href="/"><ChartNoAxesCombined aria-hidden /><span>Money Coder<small>ACCOUNTING SANDBOX</small></span></a>
      <button className="trial-secondary" disabled={!ready || busy || storageFailed} onClick={() => void apply(trial => { trial.locale = english ? "ar" : "en"; })}>{english ? "العربية" : "English"}</button>
    </header>
    <aside className="trial-warning"><CircleAlert aria-hidden /><span>{english ? "Trial version — data is stored only on this device. Never enter real financial data or documents." : warning}</span></aside>
    {!ready ? <p role="status">{t("جارٍ فتح التخزين المحلي…", "Opening local storage…")}</p> : storageFailed && <p role="alert">{t(...messages.STORAGE)}</p>}
    {error && <p role="alert" className="trial-feedback trial-error">{t(...(messages[error] ?? messages.STORAGE))}</p>}
    {updated && <p role="status" className="trial-feedback">{t("تم الحفظ على هذا الجهاز.", "Saved on this device.")}</p>}
    {ready && !storageFailed && !company && <section className="trial-welcome">
      <p className="trial-kicker">{t("دفتر تدريب مجاني", "Free practice book")}</p>
      <h1>{t("ابدأ تجربتك المحاسبية مجانًا", "Start your free accounting trial")}</h1>
      <p>{t("جرّب دورة محاسبية كاملة وراقب التقارير وهي تتغير عند الترحيل.", "Try a full accounting cycle and watch reports update as you post.")}</p>
      <div className="trial-choices">
        <article className="trial-card"><BookOpen aria-hidden /><h2>{t("تجربة سريعة ببيانات جاهزة", "Quick trial with sample data")}</h2>
          <p>{t("افتح دفترًا فيه قيد افتتاح وبيع ومصروف افتراضي. يمكنك إضافة قيودك التجريبية فورًا.", "Start with posted sample opening, sale and expense entries. Add your own examples immediately.")}</p>
          <button disabled={busy} onClick={() => void apply(trial => createCompany(trial, { name: t("شركة النور التجريبية", "Al Nour Example Company"),
            activity: t("خدمات افتراضية", "Fictional services"), year: 2026, openingDate: "2026-01-01", preset: true, quick: true }),
          () => { clearSelection(); go("overview"); })}>{t("ابدأ تجربة سريعة", "Start quick trial")}</button></article>
        <article className="trial-card"><Building2 aria-hidden /><h2>{t("إنشاء شركة تجريبية من البداية", "Create an example company from scratch")}</h2>
          <p>{t("اختر السنة وتاريخ الافتتاح، ثم ابنِ دليل حساباتك وأدخل أول قيد.", "Choose a year and opening date, build your accounts and record the first entry.")}</p>
          <button className="trial-secondary" onClick={() => setShowCompany(!showCompany)} aria-expanded={showCompany}>{t("إعداد شركة جديدة", "Set up a new company")}</button></article>
      </div>
      {showCompany && <section className="trial-card">{companyForm()}</section>}
    </section>}
    {ready && !storageFailed && company && <>
      <div className="trial-company">
        <div><p className="trial-kicker">{t("مساحة عمل محلية", "Local workspace")} · {company.year} · EGP</p><h1>{company.name}</h1><p>{company.activity}</p></div>
        <div className="trial-actions">
          <label>{t("اختيار الشركة", "Select company")}<select value={company.id} disabled={busy} onChange={event => {
            const selected = event.target.value;
            void apply(trial => selectCompany(trial, selected), () => { clearSelection(); setShowCompany(false); go("overview"); });
          }}>{state.companies.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <button className="trial-secondary" onClick={() => setShowCompany(!showCompany)} aria-expanded={showCompany}>{t("إضافة شركة", "Add company")}</button>
        </div>
      </div>
      {showCompany && <section className="trial-card"><h2>{t("إضافة شركة تجريبية", "Add an example company")}</h2>{companyForm()}</section>}
      <nav className="trial-nav" aria-label={t("التنقل", "Workspace navigation")}>{navigation.map(([id, name, Icon]) =>
        <button type="button" key={id} aria-current={section === id ? "page" : undefined} onClick={() => go(id)}><Icon aria-hidden />{localized(t, name)}</button>)}</nav>
      <div className="trial-content" ref={main} tabIndex={-1}>
        {section === "overview" && <>
          <section className="trial-card">
            <header><div><h2>{t("المؤشرات المالية", "Financial KPIs")}</h2><p>{t("محسوبة من القيود المرحّلة في هذه الشركة.", "Calculated from this company’s posted entries.")}</p></div>
              <button className="trial-secondary" onClick={() => openReport("dashboard")}>{t("فتح التقارير", "Open reports")}</button></header>
            <div className="trial-metrics">{sandboxReports(state, "", "", "dashboard", english).metrics.map(([name, amount]) =>
              <div key={name}><span>{name}</span><strong dir="ltr">{decimal(amount)}</strong></div>)}</div>
          </section>
          <section className="trial-card"><h2>{t("جولة العمل المحاسبي", "Accounting walkthrough")}</h2>
            <ol className="trial-guide">{guide.map(([step, ar, en]) => <li key={step}><button type="button" className="trial-secondary" onClick={() => openGuide(step)}>{t(ar, en)}</button></li>)}</ol>
          </section>
          <section className="trial-card"><h2>{t("النشاط المحلي", "Local activity")}</h2>
            <ul className="trial-list">{state.history.filter(item => item.organizationId === company.id).slice(-10).reverse().map(item =>
              <li key={item.id}><span>{status(item.action)}</span><time dir="ltr" dateTime={item.at}>{item.at.slice(0, 10)}</time>
                {item.entryId && <button className="trial-text" onClick={() => openJournal(item.entryId!)}>{t("فتح القيد", "Open entry")}</button>}</li>)}</ul>
          </section>
        </>}
        {section === "accounts" && <section className="trial-card">
          <h2>{t("دليل الحسابات", "Chart of accounts")}</h2>
          <div className="trial-fields"><label>{t("بحث بالكود أو الاسم", "Search by code or name")}<input value={query} onChange={event => setQuery(event.target.value)} /></label>
            <label>{t("فلترة التصنيف", "Filter class")}<select value={classFilter} onChange={event => setClassFilter(event.target.value)}>
              <option value="">{t("كل التصنيفات", "All classes")}</option>{Object.entries(classNames).map(([key, name]) => <option key={key} value={key}>{localized(t, name)}</option>)}
            </select></label></div>
          {filteredAccounts.length ? <ul className="trial-list">{filteredAccounts.map(account => <li key={account.id} style={{ paddingInlineStart: account.level * 16 }}>
            <div><strong>{label(account)}</strong><small>{localized(t, classNames[account.type])} · {account.active ? t("نشط", "Active") : t("غير نشط", "Inactive")} · {account.postingAllowed ? t("ترحيل", "Posting") : t("مجموعة", "Group")}</small></div>
            <div className="trial-actions"><button className="trial-text" onClick={() => setAccountEdit(account.id)}>{t("تعديل", "Edit")}</button>
              {account.postingAllowed && <button className="trial-text" onClick={() => openReport("ledger", account.id)}>{t("الأستاذ", "Ledger")}</button>}</div>
          </li>)}</ul> : <p className="trial-empty">{t("لا توجد حسابات مطابقة. أضف حسابك الأول أدناه.", "No matching accounts. Add your first account below.")}</p>}
          {accountEdit && <div className="trial-actions"><strong>{t("تعديل حساب", "Edit account")}</strong><button className="trial-text" onClick={() => setAccountEdit("")}>{t("إلغاء", "Cancel")}</button></div>}
          <AccountEditor key={company.id + ":" + accountEdit} original={accounts.find(account => account.id === accountEdit)} accounts={accounts} t={t} busy={busy}
            save={input => void apply(trial => { saveAccount(trial, input); }, () => setAccountEdit(""))} />
        </section>}
        {section === "entries" && <>
          <section className="trial-card"><h2>{t("القيود اليومية", "Journal entries")}</h2>
            <p>{t("الاعتماد هنا محاكاة لسير العمل، ولا يثبت هوية أو صلاحية مراجع.", "Approval simulates workflow. It does not verify a reviewer’s identity or authority.")}</p>
            <div className="trial-actions"><button className="trial-secondary" aria-pressed={mode === "manual" && !opened} onClick={() => { setMode("manual"); setEntryId(""); }}>{t("قيد جديد", "New entry")}</button>
              <button className="trial-secondary" aria-pressed={mode === "opening" && !opened} onClick={() => { setMode("opening"); setEntryId(""); }}>{t("قيد افتتاحي", "Opening entry")}</button>
              <button className="trial-secondary" aria-pressed={mode === "simple" && !opened} onClick={() => { setMode("simple"); setEntryId(""); }}>{t("عملية مبسطة", "Quick transaction")}</button></div>
            {entries.length ? <ul className="trial-list">{[...entries].reverse().map(entry => <li key={entry.id}>
              <button type="button" className="trial-text" aria-pressed={entry.id === entryId} onClick={() => setEntryId(entry.id)}>{entry.reference} · {entry.memo}</button><span>{entry.date} · {status(entry.status)}</span></li>)}</ul>
              : <p className="trial-empty">{t("لا توجد قيود حتى الآن.", "No entries yet.")}</p>}
          </section>
          {opened ? <section className="trial-card" data-entry="detail" key={opened.id}>
            <header><div><h2>{opened.reference} · {status(opened.status)}</h2><p>{opened.date} · {opened.memo}</p></div>
              <button className="trial-secondary" onClick={() => setEntryId("")}>{t("إغلاق التفاصيل", "Close details")}</button></header>
            <ul className="trial-list">{opened.lines.map(line => <li key={line.id}><span>{label(accounts.find(item => item.id === line.accountId))}</span>
              <code dir="ltr">{decimal(line.debitMinor)} / {decimal(line.creditMinor)}</code>
              <button className="trial-text" onClick={() => openReport("ledger", line.accountId)}>{t("الأستاذ", "Ledger")}</button></li>)}</ul>
            <div className="trial-actions">
              {opened.reversalOfId && <button className="trial-secondary" onClick={() => openJournal(opened.reversalOfId!)}>{t("القيد الأصلي", "Original entry")}</button>}
              {entries.find(entry => entry.reversalOfId === opened.id) && <button className="trial-secondary" onClick={() => openJournal(entries.find(entry => entry.reversalOfId === opened.id)!.id)}>{t("القيد العكسي", "Reversal entry")}</button>}
              {opened.sourceDocumentId && <button className="trial-secondary" onClick={() => go("documents")}>{t("عرض مرفق العينة", "Show sample attachment")}</button>}
              {opened.status === "DRAFT" && <button disabled={busy} onClick={() => void apply(trial => transition(trial, opened.id, "submit"))}>{t("إرسال للمراجعة", "Submit for review")}</button>}
              {opened.status === "PENDING_APPROVAL" && <>
                <button disabled={busy} onClick={() => void apply(trial => transition(trial, opened.id, "approve"))}>{t("محاكاة الاعتماد", "Simulate approval")}</button>
                <button className="trial-secondary" disabled={busy} onClick={() => void apply(trial => transition(trial, opened.id, "return"))}>{t("إرجاع لمسودة", "Return to draft")}</button></>}
              {opened.status === "APPROVED" && <button disabled={busy} onClick={() => void apply(trial => transition(trial, opened.id, "post"))}>{t("ترحيل القيد", "Post entry")}</button>}
            </div>
            {opened.status === "DRAFT" && opened.source !== "REVERSAL" && <DraftEditor key={opened.id + ":" + opened.revision} original={opened}
              opening={opened.source === "OPENING"} {...{ accounts, documents, company, busy, t }} save={addEntry} />}
            {opened.status === "POSTED" && opened.source !== "REVERSAL" && !entries.some(entry => entry.reversalOfId === opened.id) &&
              <form className="trial-fields" onSubmit={event => onForm(event, form => {
                let reversal = "";
                void apply(trial => { reversal = draftReversal(trial, opened.id, value(form, "date"), value(form, "reason")).id; }, () => setEntryId(reversal));
              })}><label>{t("تاريخ العكس", "Reversal date")}<input name="date" type="date" required defaultValue={opened.date} /></label>
                <label>{t("سبب العكس", "Reversal reason")}<input name="reason" required maxLength={240} /></label>
                <button className="trial-secondary" disabled={busy}>{t("مسودة قيد عكسي", "Draft reversal")}</button></form>}
          </section> : <section className="trial-card" key={company.id + mode}>
            <h2>{mode === "simple" ? t("عملية مبسطة", "Quick transaction") : mode === "opening" ? t("قيد افتتاحي", "Opening entry") : t("قيد يومية جديد", "New journal entry")}</h2>
            {mode === "opening" && isOpeningExisting ? <p>{t("يوجد قيد افتتاحي بالفعل. افتحه من القائمة.", "An opening entry already exists. Open it from the list.")}</p>
              : mode === "simple" ? <><p>{t("اختر الطرفين صراحةً. المسودة لا تحسب ضريبة أو تُرحَّل تلقائيًا.", "Choose both accounts explicitly. The draft does not calculate tax or post itself.")}</p>
                <TemplateEditor {...{ accounts, company, busy, t }} save={addEntry} /></>
              : <DraftEditor opening={mode === "opening"} {...{ accounts, documents, company, busy, t }} save={addEntry} />}
          </section>}
          <section className="trial-card"><h2>{t("الفترات المالية", "Financial periods")}</h2>
            <form className="trial-fields" onSubmit={event => onForm(event, form => {
              if (window.confirm(t("إقفال الفترة يمنع الترحيل إليها. هل تريد المتابعة؟", "Closing prevents new postings in the period. Continue?")))
                void apply(trial => closePeriod(trial, value(form, "period")));
            })}><label>{t("فترة للإقفال", "Period to close")}<select name="period" required>
              <option value="">{t("اختر فترة مفتوحة", "Choose an open period")}</option>{periods.filter(item => item.status === "OPEN").map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <button className="trial-secondary" disabled={busy}>{t("إقفال الفترة", "Close period")}</button></form>
            <p>{t("الفترات المقفلة", "Closed periods")}: {periods.filter(item => item.status === "CLOSED").map(item => item.name).join("، ") || "—"}</p>
          </section>
        </>}
        {section === "reports" && <>
          <section className="trial-card trial-report-controls">
            <div className="trial-actions" aria-label={t("اختيار التقرير", "Choose a report")}>{reportViews.map(view => <button key={view} aria-pressed={view === report} className="trial-secondary"
              onClick={() => { setReport(view); if (view === "ledger" && !accountFilter) setAccountFilter(ledgerAccounts[0]?.id ?? ""); }}>{t(...reportNames[view])}</button>)}</div>
            <div className="trial-fields"><label>{t("فترة التقرير", "Report period")}<select value={period} onChange={event => setPeriod(event.target.value)}>
              <option value="">{t("السنة كاملة", "Full year")}</option>{periods.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              {["journal", "ledger", "trial"].includes(report) && <label>{t("حساب التقرير", "Report account")}<select value={accountFilter} onChange={event => setAccountFilter(event.target.value)}>
                <option value="">{report === "ledger" ? t("اختر حسابًا", "Choose an account") : t("كل الحسابات", "All accounts")}</option>
                {ledgerAccounts.map(item => <option key={item.id} value={item.id}>{label(item)}</option>)}</select></label>}</div>
            <div className="trial-actions"><button className="trial-secondary" onClick={download}><ArrowDownToLine aria-hidden />{t("تنزيل CSV", "Download CSV")}</button>
              <button className="trial-secondary" onClick={() => window.print()}><Printer aria-hidden />{t("طباعة / PDF", "Print / PDF")}</button>
              {report !== "journal" && <button className="trial-text" onClick={() => openReport("journal", accountFilter)}>{t("عرض القيود المرحّلة", "Show posted journal entries")}</button>}</div>
          </section>
          <section className="trial-card trial-report">
            <div><h2>{t(...reportNames[report])}</h2><p>{company.name} · {periods.find(item => item.id === period)?.name ?? company.year} · EGP · {t("قيود مرحّلة فقط", "Posted entries only")}</p></div>
            <div className="trial-metrics">{data.metrics.map(([name, amount]) => <div key={name}><span>{name}</span><strong dir="ltr">{decimal(amount)}</strong></div>)}</div>
            <p className="trial-reconcile" data-valid={data.checks.trial && data.checks.position}><CircleCheck aria-hidden />
              {data.checks.trial && data.checks.position ? t("ميزان المراجعة متوازن، والأصول = الالتزامات + حقوق الملكية.", "Trial balance reconciles. Assets = liabilities + equity.")
                : t("تحتاج الأرصدة إلى مراجعة.", "The balances need review.")}
              <span dir="ltr">{decimal(data.checks.debit)} = {decimal(data.checks.credit)}</span></p>
            {data.report.rows.length ? <div className="trial-table" tabIndex={0} aria-label={t("جدول التقرير", "Report table")}><table>
              <thead><tr>{data.report.columns.map((name, i) => <th key={i} scope="col">{t(...name)}</th>)}<th scope="col">{t("التفاصيل", "Details")}</th></tr></thead>
              <tbody>{data.report.rows.map((row, index) => <tr key={index}>{row.cells.map((cell, i) => <td key={i} dir={typeof cell === "number" ? "ltr" : undefined}>
                {typeof cell === "number" ? decimal(cell) : cell}</td>)}
                <td><div className="trial-actions">{row.entryId && <button className="trial-text" onClick={() => openJournal(row.entryId!)}>{t("القيد", "Entry")}</button>}
                  {row.accountId && <button className="trial-text" onClick={() => openReport("ledger", row.accountId)}>{t("الأستاذ", "Ledger")}</button>}
                  {row.documentId && <button className="trial-text" onClick={() => go("documents")}>{t("المرفق", "Attachment")}</button>}</div></td>
              </tr>)}</tbody></table></div> : <p className="trial-empty">{t("لا توجد حركة مرحّلة للاختيار الحالي.", "No posted activity for the current selection.")}</p>}
          </section>
        </>}
        {section === "documents" && <section className="trial-card"><h2>{t("مستندات العيّنة", "Sample documents")}</h2>
          <p>{t("يمكن ربط النسخ المضمّنة بالقيود. لا يوجد رفع أو اختيار ملفات من جهازك.", "Attach the bundled samples to entries. There is no upload or local file picker.")}</p>
          <div className="trial-actions">{(["invoice", "receipt"] as const).map(kind => <button key={kind} className="trial-secondary" disabled={busy}
            onClick={() => void apply(trial => addDocument(trial, kind))}>{t("إضافة", "Add")} {attachmentLabel(kind, t)}</button>)}</div>
          {documents.length ? <ul className="trial-list">{documents.map(document => <li key={document.id}><div><a href={`/sample-${document.kind}.svg`} target="_blank" rel="noreferrer">{attachmentLabel(document.kind, t)}</a>
            <small>SVG · {document.createdAt.slice(0, 10)} · {document.id.slice(0, 6)}</small></div>
            <button className="trial-text" disabled={busy} onClick={() => void apply(trial => removeDocument(trial, document.id))}>{t("إزالة المرفق", "Remove attachment")}</button>
          </li>)}</ul> : <p className="trial-empty">{t("لا توجد مرفقات مضافة.", "No attachments added.")}</p>}
        </section>}
        {section === "checks" && <section className="trial-card"><h2>Guardian · {t("فحوص محلية", "Local checks")}</h2>
          <p>{t("تعرض الشاشة نتائج قواعد التوازن والحسابات والفترات على القيود الموجودة هنا. المراجعة لا تزيل الخطأ، وتصحيح القيد يتم يدويًا.", "Rules check balance, accounts and periods for local entries. Acknowledging a finding does not clear it. Corrections are manual.")}</p>
          <p>{t("المحاكاة لا تشغّل ذكاءً اصطناعيًا أو تدقيقًا فعليًا.", "The simulation performs no AI or live audit.")}</p>
          {findings(state).length ? <ul className="trial-list">{findings(state).map(({ entry, rule, acknowledged }) => <li key={entry.id + rule}>
            <div><strong>{entry.reference}</strong><small>{t(...messages[rule])}</small></div>
            <div className="trial-actions"><button className="trial-text" onClick={() => openJournal(entry.id)}>{t("فتح القيد", "Open entry")}</button>
              <button className="trial-secondary" disabled={busy || acknowledged} onClick={() => void apply(trial => acknowledge(trial, entry.id, rule))}>
                {acknowledged ? t("تمت المراجعة · الملاحظة قائمة", "Acknowledged · issue remains") : t("محاكاة المراجعة", "Acknowledge finding")}</button></div>
          </li>)}</ul> : <p className="trial-empty">{t("لا توجد ملاحظات من الفحوص الحالية.", "No findings from the current checks.")}</p>}
        </section>}
      </div>
    </>}
    <footer className="trial-footer"><p>{t("الحفظ مرتبط بملف المتصفح. مسح بيانات الموقع، أو إغلاق التصفح الخاص، قد يمحو التجربة. مفيش نسخ احتياطي تلقائي.", "Data belongs to this browser profile. Clearing site data or closing private browsing can erase the trial. There are no automatic backups.")}</p>
      {company && <button className="trial-secondary" disabled={busy} onClick={() => {
        if (window.confirm(t("هيتم مسح كل الشركات والقيود والمرفقات التجريبية من هذا المتصفح. متابعة؟", "Remove every local example company, entry and attachment?")))
          void apply(() => {}, () => { clearSelection(); setShowCompany(false); go("overview"); }, true);
      }}>{t("إعادة ضبط التجربة", "Reset trial")}</button>}</footer>
  </main>;
}
