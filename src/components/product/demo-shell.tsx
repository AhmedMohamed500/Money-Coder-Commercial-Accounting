"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Activity, ArrowDownToLine, BadgeCheck, Banknote, BarChart3, Bell, BookOpenCheck,
  BriefcaseBusiness, Building2, CheckCircle2, ChevronLeft, CirclePlay, ClipboardCheck,
  Database, FileCheck2, FileClock, FileText, Gauge, Landmark, LayoutDashboard, Menu,
  MessageSquarePlus, NotebookTabs, RefreshCcw, Save, Search, Settings, ShieldCheck,
  Trash2, Upload, Users, WalletCards, X,
} from "lucide-react";
import { useDemo } from "@/demo/state/demo-provider";
import { useDemoFormats, useDemoText } from "@/demo/state/use-demo-text";
import { handleDemoTabKey } from "./demo-tab-keyboard";
import { buildAccountBalances, buildDemoReport } from "@/application/demo/reporting";
import { isBalanced, sumJournalSide, type DemoReport, type DemoRole, type DemoSection, type JournalLine, type ReviewStatus } from "@/domain/demo/types";
import { isExternalErpSource } from "@/domain/financial-twin/types";
import { formatFinancialTerm, type FinancialTermKey } from "@/i18n/terminology/registry";
import { AgentCenter, CommercialValueCenter, DataQualityCenter, FinancialCloseCenter, FinancialTwinWorkspace, ForecastingWorkspace, GuardianControlCenter, IntegrationHub } from "@/components/product/financial-intelligence";

const sectionItems: Array<{ id: DemoSection; term: FinancialTermKey; icon: typeof LayoutDashboard }> = [
  { id: "overview", term: "overview", icon: LayoutDashboard },
  { id: "company", term: "companySetup", icon: Building2 },
  { id: "office", term: "accountingOffice", icon: BriefcaseBusiness },
  { id: "documents", term: "documents", icon: FileText },
  { id: "reviews", term: "reviews", icon: ClipboardCheck },
  { id: "accounting", term: "accounting", icon: NotebookTabs },
  { id: "banking", term: "banking", icon: Landmark },
  { id: "reports", term: "financialReports", icon: BarChart3 },
  { id: "financial-close", term: "financialClose", icon: FileCheck2 },
  { id: "financial-twin", term: "financialTwin", icon: Database },
  { id: "data-quality", term: "dataQuality", icon: Gauge },
  { id: "guardian", term: "guardian", icon: ShieldCheck },
  { id: "agents", term: "aiAgents", icon: Activity },
  { id: "forecasting", term: "forecasting", icon: BarChart3 },
  { id: "integrations", term: "integrations", icon: ArrowDownToLine },
  { id: "roi", term: "commercialValue", icon: WalletCards },
  { id: "plans", term: "plans", icon: WalletCards },
  { id: "settings", term: "settings", icon: Settings },
];

const roleLabels: Record<DemoRole, string> = {
  COMPANY_OWNER: "مالك شركة",
  COMPANY_ACCOUNTANT: "محاسب شركة",
  SENIOR_ACCOUNTANT: "محاسب أول",
  OFFICE_OWNER: "مالك مكتب محاسبة",
  OFFICE_ACCOUNTANT: "محاسب مكتب",
  REVIEWER: "مراجع",
  FINANCE_MANAGER: "مدير مالية",
};

type DemoJourney = "owner" | "office" | "accountant" | "finance" | "erp";

function journeyForRole(role: DemoRole): DemoJourney {
  if (role === "COMPANY_ACCOUNTANT" || role === "SENIOR_ACCOUNTANT") return "accountant";
  if (role === "FINANCE_MANAGER") return "finance";
  if ((["OFFICE_OWNER", "OFFICE_ACCOUNTANT", "REVIEWER"] as DemoRole[]).includes(role)) return "office";
  return "owner";
}

const statusLabels: Record<ReviewStatus, string> = {
  READY_FOR_REVIEW: "جاهز للمراجعة",
  IN_REVIEW: "قيد المراجعة",
  CORRECTION_REQUESTED: "مطلوب تصحيح",
  RESUBMITTED: "أعيد التقديم",
  APPROVED: "معتمد",
  REJECTED: "مرفوض",
};

function decimalMoney(value: number) {
  return (value / 100).toFixed(2);
}

const auditLabels: Record<string, string> = {
  DEMO_BASELINE_CREATED: "تهيئة بيانات العرض",
  DEMO_ORGANIZATION_SWITCHED: "تبديل الشركة الحالية",
  DEMO_COMPANY_PROFILE_UPDATED: "تحديث ملف الشركة",
  DEMO_DOCUMENT_STAGED: "إضافة مستند تجريبي",
  DEMO_REVIEW_ASSIGNED: "تعيين المراجع",
  DEMO_REVIEW_STARTED: "بدء المراجعة البشرية",
  DEMO_REVIEW_CORRECTION_REQUESTED: "طلب تصحيح مستند",
  DEMO_REVIEW_RESUBMITTED: "إعادة تقديم المستند",
  DEMO_REVIEW_APPROVED: "اعتماد المستند",
  DEMO_REVIEW_REJECTED: "رفض المستند",
  DEMO_JOURNAL_POSTED: "ترحيل قيد تجريبي",
  DEMO_BANK_ROW_MAPPED: "ربط حركة بنكية بحساب",
  DEMO_BANK_DRAFT_CREATED: "إنشاء مسودة من كشف البنك",
  DEMO_BANK_DRAFT_POSTED: "ترحيل مسودة كشف البنك",
};

export function DemoShell() {
  const t = useDemoText();
  const { state, service, operation, execute, retry, clearFeedback } = useDemo();
  const [menuOpen, setMenuOpen] = useState(false);
  const organization = state.organizations.find(item => item.id === state.currentOrganizationId)!;
  const currentSection = sectionItems.find(item => item.id === state.currentSection)!;

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  const navigate = (section: DemoSection) => {
    void execute("navigate", () => service.navigate(section));
    setMenuOpen(false);
  };

  return (
    <div className="demo-app" lang={state.displayMode === "EN" ? "en" : "ar"} dir={state.displayMode === "EN" ? "ltr" : "rtl"}>
      <a href="#demo-main" className="demo-skip">{t("انتقل إلى المحتوى")}</a>
      <header className="demo-topbar">
        <div className="demo-brand"><span className="demo-brand-mark">▥</span><span><strong>{t("Money Coder")}</strong><small>{t("Interactive Product Demo")}</small></span></div>
        <div className="demo-mode-badge"><span />{t(" وضع تجريبي — بيانات افتراضية")}</div>
        <div className="demo-top-actions">
          <label><span>{t("لغة المصطلحات")}</span><select data-testid="demo-language-desktop" value={state.displayMode} onChange={event => void execute("settings", () => service.setDisplayMode(event.target.value as "BILINGUAL" | "AR" | "EN"), "تم تحديث لغة المصطلحات المالية.")}><option value="BILINGUAL">{t("AR / EN")}</option><option value="AR">{t("العربية")}</option><option value="EN">{t("English")}</option></select></label>
          <label><span>{t("الدور التجريبي")}</span><select value={state.currentRole} onChange={event => void execute("switch-context", () => service.switchRole(event.target.value as DemoRole), "تم تبديل الدور التجريبي.")}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
          <label><span>{t("الشركة")}</span><select value={state.currentOrganizationId} onChange={event => void execute("switch-context", () => service.switchOrganization(event.target.value), "تم تبديل الشركة مع عزل بياناتها.")}>{state.organizations.map(item => <option value={item.id} key={item.id}>{t(item.tradeName)}</option>)}</select></label>
          <button className="demo-reset" type="button" onClick={() => { if (window.confirm(t("إعادة جميع بيانات العرض إلى خط البداية؟"))) void execute("settings", () => service.reset(), "عادت بيانات العرض إلى نقطة البداية."); }}><RefreshCcw />{t(" إعادة العرض")}</button>
          <button className="demo-menu-button" type="button" aria-label={t("فتح قائمة العرض")} aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>{menuOpen ? <X /> : <Menu />}</button>
        </div>
      </header>

      {menuOpen && <button type="button" className="demo-menu-backdrop" aria-label={t("إغلاق قائمة العرض")} onClick={() => setMenuOpen(false)} />}
      <aside className={`demo-sidebar ${menuOpen ? "is-open" : ""}`} aria-label={t("وحدات العرض")}>
        <div className="demo-mobile-context">
          <label>{t("الدور التجريبي")}<select value={state.currentRole} onChange={event => void execute("switch-context", () => service.switchRole(event.target.value as DemoRole), "تم تبديل الدور التجريبي.")}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
          <label>{t("الشركة")}<select value={state.currentOrganizationId} onChange={event => void execute("switch-context", () => service.switchOrganization(event.target.value), "تم تبديل الشركة مع عزل بياناتها.")}>{state.organizations.map(item => <option value={item.id} key={item.id}>{t(item.tradeName)}</option>)}</select></label>
          <label><span>{t("لغة المصطلحات")}</span><select data-testid="demo-language-mobile" value={state.displayMode} onChange={event => void execute("settings", () => service.setDisplayMode(event.target.value as "BILINGUAL" | "AR" | "EN"), "تم تحديث لغة المصطلحات المالية.")}><option value="BILINGUAL">{t("AR / EN")}</option><option value="AR">{t("العربية")}</option><option value="EN">{t("English")}</option></select></label>
        </div>
        <nav>{sectionItems.map(({ id, term, icon: Icon }) => <button type="button" key={id} aria-current={state.currentSection === id ? "page" : undefined} className={state.currentSection === id ? "is-active" : ""} onClick={() => navigate(id)}><Icon /><span>{t(formatFinancialTerm(term, state.displayMode, true))}</span>{state.currentSection === id && <ChevronLeft />}</button>)}</nav>
        <div className="demo-safety"><ShieldCheck /><div><strong>{t("معزول عن الإنتاج")}</strong><small>{t("لا قاعدة بيانات، لا رفع حقيقي، لا مدفوعات.")}</small></div></div>
        <Link href="/">{t("العودة إلى الموقع")}</Link>
      </aside>

      <main id="demo-main" className="demo-main">
        <div className="demo-page-heading"><div><span>{t(formatFinancialTerm(currentSection.term, state.displayMode))}</span><h1>{t(organization.tradeName)}</h1><p>{t("أنت تستعرض دور: ")}{t(roleLabels[state.currentRole])}{t(" — جميع الأسماء والأرقام افتراضية.")}</p></div><div className="demo-heading-actions"><DemoNotifications key={organization.id} /><span><Activity /> {state.audit.filter(item => !item.organizationId || item.organizationId === organization.id).length}{t(" نشاط")}</span></div></div>
        <div className="demo-data-warning" role="note"><ShieldCheck /><p><strong>{t("بيئة محاكاة آمنة:")}</strong>{t(" استخدم بيانات العرض فقط. لا تُدخل معلومات مالية أو شخصية حقيقية.")}</p></div>
        {operation.status !== "idle" && <div className={`demo-operation is-${operation.status}`} role={operation.status === "error" ? "alert" : "status"} aria-live="polite"><span className="demo-operation-dot" /> <p>{t(operation.status === "loading" ? operation.message : operation.status === "error" ? operation.error : operation.message)}</p>{operation.status === "error" && operation.retryable && <button type="button" onClick={() => void retry()}><RefreshCcw />{t(" إعادة المحاولة")}</button>}<button type="button" aria-label={t("إغلاق الرسالة")} onClick={clearFeedback}><X /></button></div>}
        <ScenarioGuide />
        {state.currentSection === "overview" && <Overview />}
        {state.currentSection === "company" && <CompanySetup key={organization.id} />}
        {state.currentSection === "office" && <OfficeCenter />}
        {state.currentSection === "documents" && <DocumentCenter key={organization.id} />}
        {state.currentSection === "reviews" && <ReviewCenter key={organization.id} />}
        {state.currentSection === "accounting" && <AccountingCore key={organization.id} />}
        {state.currentSection === "banking" && <BankWorkflow key={organization.id} />}
        {state.currentSection === "reports" && <Reports key={organization.id} />}
        {state.currentSection === "financial-close" && <FinancialCloseCenter />}
        {state.currentSection === "financial-twin" && <FinancialTwinWorkspace key={`${organization.id}-${state.importBatches.filter(item => item.organizationId === organization.id).length}`} />}
        {state.currentSection === "data-quality" && <DataQualityCenter />}
        {state.currentSection === "guardian" && <GuardianControlCenter />}
        {state.currentSection === "agents" && <AgentCenter />}
        {state.currentSection === "forecasting" && <ForecastingWorkspace />}
        {state.currentSection === "integrations" && <IntegrationHub />}
        {state.currentSection === "roi" && <CommercialValueCenter />}
        {state.currentSection === "plans" && <Plans />}
        {state.currentSection === "settings" && <SettingsHelp />}
      </main>
      <footer className="demo-footer-mobile">{t("وضع تجريبي — لا توجد اتصالات بخدمات الإنتاج")}</footer>
    </div>
  );
}

function DemoNotifications() {
  const t = useDemoText();
  const { dateTime } = useDemoFormats();
  const { state } = useDemo();
  const notifications = state.notifications.filter(note => !note.organizationId || note.organizationId === state.currentOrganizationId);
  const unread = notifications.filter(note => !note.read).length;
  return (
    <details className="demo-notifications">
      <summary aria-label={t("الإشعارات")}>
        <Bell aria-hidden="true" />
        <span>{unread}</span>
      </summary>
      <section className="demo-notification-list" aria-labelledby="demo-notification-heading">
        <h2 id="demo-notification-heading">{t("الإشعارات")}</h2>
        {notifications.length ? (
          <ul>{notifications.slice(0, 8).map(note => (
            <li key={note.id}>
              <p>{note.review
                ? <>{t(note.review.documentTitle)} · {t(statusLabels[note.review.status])}</>
                : t(note.text)}</p>
              <time dateTime={note.createdAt}>{dateTime(note.createdAt)}</time>
            </li>
          ))}</ul>
        ) : <p>{t("لا توجد إشعارات بعد.")}</p>}
      </section>
    </details>
  );
}

const journeyOptions = [
  { id: "owner", role: "COMPANY_OWNER", label: "مالك الشركة", intro: "تابع دليل الملاحظة واعرف أثرها المالي." },
  { id: "accountant", role: "COMPANY_ACCOUNTANT", label: "المحاسب", intro: "اربط الحسابات وجهّز التصحيح للمراجعة." },
  { id: "finance", role: "FINANCE_MANAGER", label: "مدير المالية", intro: "راجع الأدلة واعتمد المسودة قبل ترحيلها." },
  { id: "office", role: "OFFICE_OWNER", label: "مكتب المحاسبة", intro: "راجع نتائج العميل بعد اختيار الشركة الصحيحة." },
  { id: "erp", role: "COMPANY_ACCOUNTANT", label: "عميل رقابة ERP", intro: "أثبت التصحيح من لقطة خارجية من دون قيد داخلي." },
] as const satisfies ReadonlyArray<{ id: DemoJourney; role: DemoRole; label: string; intro: string }>;

function ScenarioGuide() {
  const t = useDemoText();
  const { state, service, execute } = useDemo();
  const [chosenJourney, setChosenJourney] = useState<DemoJourney>();
  const journey = chosenJourney ?? journeyForRole(state.currentRole);
  const selectedJourney = journeyOptions.find(option => option.id === journey)!;
  const org = state.currentOrganizationId;
  const external = journey === "erp";
  const imported = state.importBatches.filter(batch => batch.organizationId === org && batch.status !== "ROLLED_BACK"
    && !batch.correctionOfFindingId && isExternalErpSource(batch.sourceType) === external);
  const batch = imported[0];
  const snapshot = state.financialSnapshots.find(item => item.batchId === batch?.id);
  const findings = state.findings.filter(item => item.organizationId === org && item.ruleId === "BNK-001" && item.snapshotId === snapshot?.id);
  const finding = findings.find(item => item.id === state.selectedFindingId) ?? findings[0];
  const correctionReady = Boolean(finding && (external
    ? state.importBatches.some(item => item.correctionOfFindingId === finding.id && item.status === "CONFIRMED")
    : state.journals.some(item => item.id === finding.correctionJournalId && item.status === "POSTED")));
  const steps: Array<{ label: string; detail: string; section: DemoSection; done: boolean }> = [
    { label: "المصدر", detail: external ? "حمّل عينة Odoo" : "حمّل عينة Excel", section: "financial-twin", done: Boolean(batch) },
    { label: "التحقق", detail: "اقترح الربط وراجع أخطاء الدفعة", section: "financial-twin", done: ["VALIDATED", "CONFIRMED"].includes(batch?.status ?? "") },
    { label: "التوأم المالي", detail: "أكّد اللقطة للاحتفاظ بالأدلة", section: "financial-twin", done: Boolean(snapshot) },
    { label: "الملاحظات الرقابية", detail: "شغّل الضوابط وافتح الملاحظة البنكية", section: "guardian", done: Boolean(finding) },
    { label: "طلب التصحيح", detail: external ? "حمّل لقطة التصحيح وأكّدها" : "أرسل المسودة للاعتماد ثم الترحيل", section: "guardian", done: correctionReady },
    { label: "إعادة تحقق", detail: "تحقق من زوال المخالفة", section: "guardian", done: finding?.status === "RESOLVED" },
  ];
  const selectJourney = (option: typeof journeyOptions[number]) => {
    setChosenJourney(option.id);
    void execute("switch-context", () => service.switchRole(option.role));
  };
  const openStep = (index: number, section: DemoSection) => void execute("navigate", async () => {
    if (index === 0 && !batch) await service.loadSyntheticImport(external ? "ODOO" : "EXCEL");
    if (index === 3 && snapshot && !findings.length) await service.runControlSnapshot(snapshot.id);
    if (section === "guardian" && finding) await service.selectFinding(finding.id);
    await service.navigate(section);
  });
  const completed = steps.filter(step => step.done).length;
  return (
    <section className="demo-scenario" aria-labelledby="demo-scenario-title">
      <div className="demo-scenario-copy">
        <span>{t("عرض موجّه للعميل")}</span><h2 id="demo-scenario-title">{t("اختر دورك واتبع قصة العمل")}</h2>
        <p>{t(selectedJourney.intro)}</p>
        {journey === "office" && <button type="button" className="demo-secondary" onClick={() => void execute("navigate", () => service.navigate("office"))}>{t("محفظة العملاء")}</button>}
      </div>
      <div className="demo-scenario-tabs" role="tablist" aria-label={t("سيناريوهات العرض")}>
        {journeyOptions.map((option, index) => <button type="button" role="tab" key={option.id} aria-selected={journey === option.id}
          id={`journey-tab-${option.id}`} aria-controls="journey-steps" tabIndex={journey === option.id ? 0 : -1}
          onKeyDown={event => handleDemoTabKey(event, index, next => selectJourney(journeyOptions[next]))}
          className={journey === option.id ? "is-active" : ""} onClick={() => selectJourney(option)}>{t(option.label)}</button>)}
      </div>
      <div className="demo-scenario-progress"><span style={{ width: `${completed / steps.length * 100}%` }} /><small>{t(`${completed} من ${steps.length} مكتملة`)}</small></div>
      <div role="tabpanel" id="journey-steps" aria-labelledby={`journey-tab-${journey}`}><ol>{steps.map((step, index) => <li key={step.label} className={step.done ? "is-done" : ""}>
        <button type="button" onClick={() => openStep(index, step.section)}>
          <span>{step.done ? <CheckCircle2 /> : index + 1}</span>
          <span className="demo-scenario-step"><strong>{t(step.label)}</strong><small>{t(step.detail)}</small></span><ChevronLeft />
        </button>
      </li>)}</ol></div>
    </section>
  );
}

function Overview() {
  const t = useDemoText();
  const { money } = useDemoFormats();
  const { state, service } = useDemo();
  const organization = state.organizations.find(item => item.id === state.currentOrganizationId)!;
  const report = buildDemoReport(state, state.currentOrganizationId);
  const documents = state.documents.filter(item => item.organizationId === organization.id);
  const reviews = state.reviews.filter(item => item.organizationId === organization.id);
  const posted = state.journals.filter(item => item.organizationId === organization.id && item.status === "POSTED");
  const max = Math.max(report.revenueMinor, report.expenseMinor, 1);
  return <div className="demo-stack">
    <section className="demo-kpi-grid" aria-label={t("مؤشرات العرض")}><Kpi icon={<Banknote />} label={t("الإيرادات التجريبية")} value={money(report.revenueMinor, organization.currency)} tone="teal"/><Kpi icon={<BarChart3 />} label={t("الربح التجريبي")} value={money(report.profitMinor, organization.currency)} tone="gold"/><Kpi icon={<FileClock />} label={t("بانتظار المراجعة")} value={String(reviews.filter(item => !["APPROVED", "REJECTED"].includes(item.status)).length)} tone="blue"/><Kpi icon={<BookOpenCheck />} label={t("قيود مرحلة")} value={String(posted.length)} tone="navy"/></section>
    <div className="demo-grid-2">
      <Panel title={t("مؤشر الأداء المالي")} subtitle={t("محسوب من القيود التجريبية المرحلة")}><div className="demo-bar-chart"><div><span>{t("الإيرادات")}</span><i style={{ width: `${report.revenueMinor / max * 100}%` }}/><b>{t(money(report.revenueMinor, organization.currency))}</b></div><div><span>{t("المصروفات")}</span><i className="expense" style={{ width: `${report.expenseMinor / max * 100}%` }}/><b>{t(money(report.expenseMinor, organization.currency))}</b></div><div><span>{t("صافي الربح")}</span><i className="profit" style={{ width: `${Math.max(report.profitMinor, 0) / max * 100}%` }}/><b>{t(money(report.profitMinor, organization.currency))}</b></div></div></Panel>
      <Panel title={t("المهام الحالية")} subtitle={t("تتغير فور تنفيذ خطوات المراجعة")}><div className="demo-task-list">{reviews.slice(0, 4).map(review => { const document = documents.find(item => item.id === review.documentId)!; return <button type="button" key={review.id} onClick={() => service.navigate("reviews")}><span className={`demo-status is-${review.status.toLowerCase()}`}>{t(statusLabels[review.status])}</span><strong>{t(document?.title)}</strong><small>{t(review.assignedTo)}</small></button>; })}</div></Panel>
    </div>
    <div className="demo-grid-3"><Panel title={t("نشاط مترابط")}><ActivityFeed /></Panel><Panel title={t("حالة الملف")}><ul className="demo-check-list"><li><CheckCircle2 />{t(" ملف الشركة مكتمل للعرض")}</li><li><CheckCircle2 /> {organization.staff.length}{t(" أعضاء افتراضيون")}</li><li><CheckCircle2 /> {organization.bankProfiles.length}{t(" ملف بنكي تجريبي")}</li></ul></Panel><Panel title={t("اختصارات")}><div className="demo-quick"><button onClick={() => service.navigate("documents")}><Upload />{t(" إضافة مستند تجريبي")}</button><button onClick={() => service.navigate("accounting")}><NotebookTabs />{t(" إنشاء قيد متوازن")}</button><button onClick={() => service.navigate("reports")}><BarChart3 />{t(" فتح التقارير")}</button></div></Panel></div>
  </div>;
}

function CompanySetup() {
  const t = useDemoText();
  const { state, service, execute } = useDemo();
  const organization = state.organizations.find(item => item.id === state.currentOrganizationId)!;
  const [saved, setSaved] = useState(false);
  return <div className="demo-grid-2 demo-align-start">
    <Panel title={t("ملف الشركة التجريبي")} subtitle={t("التعديل يخص جلسة العرض فقط")}><form className="demo-form" onSubmit={async event => { event.preventDefault(); const form = new FormData(event.currentTarget); const result = await execute("settings", () => service.saveCompanyProfile({ tradeName: form.get("tradeName") === t(organization.tradeName) ? organization.tradeName : String(form.get("tradeName")), industry: form.get("industry") === t(organization.industry) ? organization.industry : String(form.get("industry")), currency: form.get("currency") as "EGP" | "USD" }), "تم تحديث ملف الشركة التجريبي."); setSaved(result.ok); }}><Field label={t("الاسم التجاري")} name="tradeName" minLength={3} required key={`trade-${state.displayMode}`} defaultValue={t(organization.tradeName)}/><Field label={t("النشاط")} name="industry" minLength={3} required key={`industry-${state.displayMode}`} defaultValue={t(organization.industry)}/><label>{t("العملة الأساسية")}<select name="currency" defaultValue={organization.currency}><option value="EGP">{t("EGP — جنيه مصري")}</option><option value="USD">{t("USD — دولار أمريكي")}</option></select></label><div className="demo-form-row"><Field label={t("بداية السنة المالية")} name="start" defaultValue={organization.fiscalYearStart} readOnly/><Field label={t("نهاية السنة المالية")} name="end" defaultValue={organization.fiscalYearEnd} readOnly/></div><button className="demo-primary" type="submit"><Save />{t(" حفظ داخل العرض")}</button>{saved && <p className="demo-success" role="status"><CheckCircle2 />{t(" تم تحديث بيانات العرض.")}</p>}</form></Panel>
    <div className="demo-stack"><Panel title={t("الفريق والصلاحيات")} subtitle={t("معاينة فقط — ليست مصادقة حقيقية")}><div className="demo-people">{organization.staff.map(member => <article key={member.id}><span>{t(member.name).slice(0, 1)}</span><div><strong>{t(member.name)}</strong><small>{t(member.role)}</small><p>{t(member.permissions.join(" · "))}</p></div></article>)}</div></Panel><Panel title={t("الملفات البنكية")}><div className="demo-bank-cards">{organization.bankProfiles.map(bank => <article key={bank.id}><Landmark /><div><strong>{t(bank.bankName)}</strong><p>{t(bank.accountLabel)}</p><small>{t(bank.currency)}{t(" · عرض فقط")}</small></div></article>)}</div></Panel><Panel title={t("بيانات قانونية افتراضية")}><dl className="demo-definition"><div><dt>{t("السجل التجاري")}</dt><dd>{t(organization.commercialRegister)}</dd></div><div><dt>{t("الرقم الضريبي")}</dt><dd>{t(organization.taxNumber)}</dd></div><div><dt>{t("حجم الشركة")}</dt><dd>{t(organization.size)}</dd></div></dl></Panel></div>
  </div>;
}

function OfficeCenter() {
  const t = useDemoText();
  const { state, service, execute } = useDemo();
  const [mode, setMode] = useState<"portfolio" | "assignments">("portfolio");
  return <div className="demo-stack"><div className="demo-callout"><BriefcaseBusiness /><div><strong>{t(state.office.name)}</strong><p>{t("مكتب واحد يدير ثلاث شركات افتراضية مع عزل كامل للسياق داخل العرض.")}</p></div><div className="demo-segment" role="tablist" aria-label={t("شاشات مكتب المحاسبة")}><button type="button" role="tab" aria-selected={mode === "portfolio"} className={mode === "portfolio" ? "is-active" : ""} onClick={() => setMode("portfolio")}>{t("محفظة العملاء")}</button><button type="button" role="tab" aria-selected={mode === "assignments"} className={mode === "assignments" ? "is-active" : ""} onClick={() => setMode("assignments")}>{t("التعيينات")}</button></div></div>
    {mode === "portfolio" ? <div className="demo-portfolio">{state.organizations.map(organization => { const reviews = state.reviews.filter(item => item.organizationId === organization.id); const active = organization.id === state.currentOrganizationId; return <button type="button" key={organization.id} className={active ? "is-active" : ""} onClick={() => void execute("switch-context", () => service.switchOrganization(organization.id), `تم فتح ${organization.tradeName} ببيانات معزولة.`)}><header><Building2 /><span className="demo-status is-approved">{t("تفويض نشط")}</span></header><h2>{t(organization.tradeName)}</h2><p>{t(organization.industry)} · {t(organization.size)}</p><dl><div><dt>{t("قيد المراجعة")}</dt><dd>{reviews.filter(item => !["APPROVED", "REJECTED"].includes(item.status)).length}</dd></div><div><dt>{t("الفريق")}</dt><dd>{organization.staff.length}</dd></div></dl><span className="demo-card-action">{t(active ? "الشركة الحالية" : "التبديل لهذه الشركة")}</span></button>; })}</div> : <div className="demo-grid-2"><Panel title={t("فريق المكتب")}><div className="demo-people">{state.office.staff.map(member => <article key={member.id}><span>{t(member.name).slice(0, 1)}</span><div><strong>{t(member.name)}</strong><small>{t(member.role)}</small><p>{t(member.assignedOrganizationIds.map(id => state.organizations.find(item => item.id === id)?.tradeName).join("، "))}</p></div></article>)}</div></Panel><Panel title={t("نطاقات التفويض")}><div className="demo-permissions">{state.office.engagements.map(engagement => <article key={engagement.organizationId}><div><strong>{t(state.organizations.find(item => item.id === engagement.organizationId)?.tradeName)}</strong><small>{t(engagement.status === "ACTIVE" ? "نشط" : "معلق")}</small></div><p>{t(engagement.permissions.join(" · "))}</p></article>)}</div></Panel></div>}
    <Panel title={t("سجل نشاط المكتب")}><ActivityFeed global /></Panel>
  </div>;
}

function DocumentCenter() {
  const t = useDemoText();
  const { state, service, execute } = useDemo();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ALL");
  const [uploadOpen, setUploadOpen] = useState(false);
  const locale = state.displayMode === "EN" ? "en" : "ar";
  const normalizedQuery = query.trim().toLocaleLowerCase(locale);
  const documents = state.documents.filter(item => item.organizationId === state.currentOrganizationId).filter(item => (status === "ALL" || item.status === status) && t(item.title).toLocaleLowerCase(locale).includes(normalizedQuery));
  return <div className="demo-stack"><div className="demo-toolbar"><label className="demo-search"><span className="demo-visually-hidden">{t("بحث المستندات")}</span><Search /><input value={query} onChange={event => setQuery(event.target.value)} placeholder={t("ابحث في المستندات")}/></label><select value={status} onChange={event => setStatus(event.target.value)} aria-label={t("تصفية حالة المستند")}><option value="ALL">{t("كل الحالات")}</option>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{t(label)}</option>)}</select><button className="demo-primary" type="button" aria-expanded={uploadOpen} onClick={() => setUploadOpen(value => !value)}><Upload />{t(" إضافة عينة")}</button></div>
    {uploadOpen && <Panel title={t("إضافة مستند مصطنع")} subtitle={t("لا يوجد حقل ملفات: العرض ينشئ سجلًا آمنًا من قوالب مصطنعة فقط")}><form className="demo-inline-form" onSubmit={async event => { event.preventDefault(); const form = new FormData(event.currentTarget); const result = await execute("documents", () => service.simulateUpload({ title: String(form.get("title")), category: form.get("category") as "BANK_STATEMENT" | "INVOICE" | "CONTRACT" | "TAX" | "OTHER" }), "تمت إضافة عينة مصطنعة إلى مسار المراجعة."); if (result.ok) setUploadOpen(false); }}><Field label={t("عنوان العينة")} name="title" minLength={3} required defaultValue="مستند جديد — عينة"/><label>{t("التصنيف")}<select name="category"><option value="INVOICE">{t("فاتورة")}</option><option value="BANK_STATEMENT">{t("كشف حساب")}</option><option value="CONTRACT">{t("عقد")}</option><option value="TAX">{t("ضريبي")}</option><option value="OTHER">{t("أخرى")}</option></select></label><label>{t("قالب البيانات")}<select disabled><option>{t("قالب مصطنع آمن — بدون رفع")}</option></select></label><p>{t("لا تُدخل أسماء عملاء أو أرقامًا أو ملفات حقيقية.")}</p><button className="demo-primary">{t("إنشاء سجل العينة")}</button></form></Panel>}
    <div className="demo-table-wrap"><table className="demo-table"><thead><tr><th>{t("المستند")}</th><th>{t("التصنيف")}</th><th>{t("الإصدار")}</th><th>{t("الحالة")}</th><th>{t("المسند إليه")}</th><th>{t("إجراء")}</th></tr></thead><tbody>{documents.map(document => { const review = state.reviews.find(item => item.documentId === document.id); return <tr key={document.id}><td><strong>{t(document.title)}</strong><small>{t(document.versions.at(-1)?.fileLabel)}</small></td><td>{t(categoryLabel(document.category))}</td><td>{t("v")}{document.versions.at(-1)?.version}</td><td><span className={`demo-status is-${document.status.toLowerCase()}`}>{t(statusLabels[document.status])}</span></td><td>{t(document.assignedTo || "غير معيّن")}</td><td><button className="demo-text-button" disabled={!review} onClick={() => review && void execute("navigate", () => service.openReview(review.id))}>{t("فتح المراجعة")}</button></td></tr>; })}</tbody></table>{!documents.length && <EmptyState icon={<FileText />} text={t("لا توجد نتائج مطابقة.")}/>}</div>
  </div>;
}

function ReviewCenter() {
  const t = useDemoText();
  const { dateTime } = useDemoFormats();
  const { state, service, execute } = useDemo();
  const reviews = state.reviews.filter(item => item.organizationId === state.currentOrganizationId);
  const selected = reviews.find(item => item.id === state.selectedReviewId) ?? reviews[0];
  const document = selected && state.documents.find(item => item.id === selected.documentId);
  const [comment, setComment] = useState("");
  const [message, setMessage] = useState("");
  const [validationError, setValidationError] = useState("");
  const clearReviewFeedback = () => {
    setComment("");
    setMessage("");
    setValidationError("");
  };
  if (!selected || !document) return <EmptyState icon={<ClipboardCheck />} text={t("لا توجد حالات مراجعة لهذه الشركة.")}/>;
  const authorizedStaff = state.office.staff.filter(member => member.assignedOrganizationIds.includes(state.currentOrganizationId));
  const canBegin = ["READY_FOR_REVIEW", "RESUBMITTED"].includes(selected.status);
  const canDecide = selected.status === "IN_REVIEW";
  const canResubmit = selected.status === "CORRECTION_REQUESTED";
  const workflowHint = selected.status === "READY_FOR_REVIEW"
    ? "عيّن مراجعًا ثم ابدأ المراجعة البشرية."
    : selected.status === "IN_REVIEW"
      ? "راجع المستند ثم اختر طلب تصحيح أو اعتماد أو رفض."
      : selected.status === "CORRECTION_REQUESTED"
        ? "أعد تقديم نسخة تجريبية مصححة للعودة إلى المراجعة."
        : selected.status === "RESUBMITTED"
          ? "ابدأ دورة المراجعة الجديدة للنسخة المصححة."
          : "انتهت دورة المراجعة الحالية. أنشئ عينة جديدة لتجربة دورة أخرى.";
  const transition = async (status: "CORRECTION_REQUESTED" | "RESUBMITTED" | "APPROVED" | "REJECTED", fallback: string) => {
    const reasonRequired = status === "CORRECTION_REQUESTED" || status === "REJECTED";
    if (reasonRequired && comment.trim().length < 2) {
      setValidationError("اكتب سببًا واضحًا قبل طلب التصحيح أو الرفض.");
      return;
    }
    setValidationError("");
    const result = await execute("reviews", () => service.transitionReview(selected.id, status, comment.trim() || fallback), `تم تنفيذ: ${statusLabels[status]}`);
    if (result.ok) {
      setComment("");
      setMessage(`تم تنفيذ: ${statusLabels[status]}`);
    }
  };
  const addComment = async () => {
    if (comment.trim().length < 2) {
      setValidationError("اكتب تعليقًا من حرفين على الأقل.");
      return;
    }
    setValidationError("");
    const result = await execute("reviews", () => service.addReviewComment(selected.id, comment), "تمت إضافة التعليق إلى سجل المراجعة.");
    if (result.ok) {
      setComment("");
      setMessage("تمت إضافة التعليق إلى سجل المراجعة.");
    }
  };
  const assignedReviewerIsAuthorized = authorizedStaff.some(member => member.name === selected.assignedTo);
  return <div className="demo-review-layout"><aside className="demo-review-list" aria-label={t("قائمة المراجعات")}>{reviews.map(review => { const doc = state.documents.find(item => item.id === review.documentId)!; return <button type="button" key={review.id} className={selected.id === review.id ? "is-active" : ""} aria-pressed={selected.id === review.id} onClick={() => { clearReviewFeedback(); void execute("navigate", () => service.openReview(review.id)); }}><span className={`demo-status is-${review.status.toLowerCase()}`}>{t(statusLabels[review.status])}</span><strong>{t(doc.title)}</strong><small>{t(review.assignedTo)}</small></button>; })}</aside><div className="demo-stack"><Panel title={t(document.title)} subtitle={t(`نسخة ${document.versions.at(-1)?.version} · ${categoryLabel(document.category)}`)}><div className="demo-review-summary"><div className="demo-document-preview"><FileCheck2 /><strong>{t("معاينة مستند تجريبي")}</strong><span>{t(document.versions.at(-1)?.fileLabel)}</span><small>{t("لا يوجد ملف حقيقي أو رابط تخزين")}</small></div><div className="demo-review-controls"><div className={`demo-workflow-hint is-${selected.status.toLowerCase()}`}><ClipboardCheck /><div><strong>{t(statusLabels[selected.status])}</strong><p>{t(workflowHint)}</p></div></div><label>{t("إسناد المراجع")}<select value={selected.assignedTo} onChange={event => void execute("reviews", () => service.assignReview(selected.id, event.target.value), "تم تعيين المراجع داخل العرض.")}><option value="غير معيّن">{t("غير معيّن")}</option>{!assignedReviewerIsAuthorized && selected.assignedTo !== "غير معيّن" && <option value={selected.assignedTo} disabled>{t(selected.assignedTo)}{t(" — خارج نطاق الشركة")}</option>}{authorizedStaff.map(member => <option key={member.id} value={member.name}>{t(member.name)}</option>)}</select></label><label>{t("تعليق أو سبب")}<textarea value={comment} maxLength={500} onChange={event => { setComment(event.target.value); setValidationError(""); }} placeholder={t("اكتب ملاحظة واضحة")}/></label><div className="demo-comment-action"><button type="button" className="demo-secondary" onClick={() => void addComment()}><MessageSquarePlus />{t(" إضافة تعليق فقط")}</button><small>{comment.length}/500</small></div>{validationError && <p className="demo-validation-error" role="alert">{t(validationError)}</p>}<div className="demo-action-grid"><button type="button" className="start" disabled={!canBegin || !assignedReviewerIsAuthorized} onClick={() => void execute("reviews", () => service.beginReview(selected.id), "بدأت المراجعة البشرية.")}><CirclePlay />{t(" بدء المراجعة")}</button><button type="button" disabled={!canDecide} onClick={() => void transition("CORRECTION_REQUESTED", "يرجى تصحيح المستند وإعادة تقديمه.")}>{t("طلب تصحيح")}</button><button type="button" disabled={!canResubmit} onClick={() => void transition("RESUBMITTED", "تم رفع نسخة تجريبية مصححة.")}>{t("إعادة تقديم")}</button><button type="button" className="approve" disabled={!canDecide} onClick={() => void transition("APPROVED", "تمت مراجعة العينة واعتمادها تجريبيًا.")}>{t("اعتماد")}</button><button type="button" className="reject" disabled={!canDecide} onClick={() => void transition("REJECTED", "رُفضت العينة في وضع العرض.")}>{t("رفض")}</button></div>{message && <p className="demo-success" role="status">{t(message)}</p>}</div></div></Panel><div className="demo-grid-2"><Panel title={t("التعليقات")}><div className="demo-comments">{selected.comments.map(item => <article key={item.id}><span>{t(item.author).slice(0, 1)}</span><div><strong>{t(item.author)}</strong><p>{t(item.body)}</p><small>{dateTime(item.createdAt)}</small></div></article>)}{!selected.comments.length && <p>{t("لا توجد تعليقات بعد.")}</p>}</div></Panel><Panel title={t("مسار الحالة")}><ol className="demo-timeline">{selected.timeline.map(item => <li key={item.id}><span/><div><strong>{t(item.label)}</strong><p>{t(item.actor)}</p><small>{dateTime(item.at)}</small></div></li>)}</ol></Panel></div></div></div>;
}

function AccountingCore() {
  const t = useDemoText();
  const { money } = useDemoFormats();
  const { state, service, execute } = useDemo();
  const organization = state.organizations.find(item => item.id === state.currentOrganizationId)!;
  const accounts = state.accounts.filter(item => item.organizationId === organization.id);
  const balances = buildAccountBalances(state, organization.id);
  const report = buildDemoReport(state, state.currentOrganizationId);
  const [tab, setTab] = useState<"chart" | "journal" | "ledger" | "trial">("chart");
  const [ledgerAccountId, setLedgerAccountId] = useState(accounts[0]?.id ?? "");
  const [journalMeta, setJournalMeta] = useState({ date: "2026-11-20", reference: `DEMO-${state.journals.length + 1}`, memo: "قيد يدوي تجريبي" });
  const [lines, setLines] = useState<JournalLine[]>([
    { id: "new-line-1", accountId: accounts[0]?.id ?? "", description: "", debitMinor: 0, creditMinor: 0 },
    { id: "new-line-2", accountId: accounts[5]?.id ?? "", description: "", debitMinor: 0, creditMinor: 0 },
  ]);
  const [notice, setNotice] = useState("");
  const bankDrafts = state.journals.filter(item => item.organizationId === organization.id && item.source === "BANK_DEMO" && item.status === "DRAFT");
  const debit = sumJournalSide(lines, "DEBIT"); const credit = sumJournalSide(lines, "CREDIT");
  const updateLine = (index: number, patch: Partial<JournalLine>) => setLines(current => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
  const removeLine = (index: number) => setLines(current => current.length > 2 ? current.filter((_, lineIndex) => lineIndex !== index) : current);
  const postedEntries = state.journals.filter(item => item.organizationId === organization.id && item.status === "POSTED").slice().sort((left, right) => left.date.localeCompare(right.date) || left.reference.localeCompare(right.reference));
  const ledgerLines = postedEntries.flatMap(entry => entry.lines.filter(line => line.accountId === ledgerAccountId).map(line => ({ entry, line })));
  const ledgerRows = ledgerLines.reduce<Array<(typeof ledgerLines)[number] & { runningMinor: number }>>((rows, item) => {
    const previous = rows.at(-1)?.runningMinor ?? 0;
    return [...rows, { ...item, runningMinor: previous + item.line.debitMinor - item.line.creditMinor }];
  }, []);
  const selectedAccount = accounts.find(item => item.id === ledgerAccountId);
  const selectedBalance = balances.find(item => item.account.id === ledgerAccountId);
  const postJournal = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = await execute("accounting", () => service.createAndPostJournal({ ...journalMeta, lines }), "تم ترحيل القيد وتحديث الأستاذ والتقارير.");
    if (result.ok) {
      setNotice("تم ترحيل القيد التجريبي وتحديث الأستاذ والتقارير.");
      setJournalMeta(current => ({ ...current, reference: `DEMO-${state.journals.length + 2}`, memo: "قيد يدوي تجريبي" }));
      setLines([
        { id: crypto.randomUUID(), accountId: accounts[0]?.id ?? "", description: "", debitMinor: 0, creditMinor: 0 },
        { id: crypto.randomUUID(), accountId: accounts[5]?.id ?? accounts[0]?.id ?? "", description: "", debitMinor: 0, creditMinor: 0 },
      ]);
    } else {
      setNotice("");
    }
  };
  return <div className="demo-stack">{bankDrafts.length > 0 && <Panel title={t("مسودات كشف البنك — مراجعة بشرية")} subtitle={t("تحقق من طرفي كل قيد قبل الترحيل التجريبي")}><div className="demo-bank-drafts">{bankDrafts.map(entry => <article key={entry.id}><div><span className="demo-status is-in_review">{t("مسودة")}</span><strong>{t(entry.memo)}</strong><small>{t(entry.reference)} · {t(entry.date)}</small></div><dl>{entry.lines.map(line => { const account = accounts.find(item => item.id === line.accountId); return <div key={line.id}><dt>{t(account?.code)} — {t(account?.name)}</dt><dd>{t(line.debitMinor ? `مدين ${money(line.debitMinor, organization.currency)}` : `دائن ${money(line.creditMinor, organization.currency)}`)}</dd></div>; })}</dl><button type="button" className="demo-primary" onClick={() => void execute("accounting", () => service.postDraftJournal(entry.id), "تمت الموافقة البشرية وترحيل القيد التجريبي.")}><BookOpenCheck />{t(" اعتماد وترحيل تجريبي")}</button></article>)}</div></Panel>}<div className="demo-tabs demo-accounting-tabs" role="tablist" aria-label={t("شاشات المحاسبة")}><button type="button" role="tab" aria-selected={tab === "chart"} className={tab === "chart" ? "is-active" : ""} onClick={() => setTab("chart")}>{t("دليل الحسابات")}</button><button type="button" role="tab" aria-selected={tab === "journal"} className={tab === "journal" ? "is-active" : ""} onClick={() => setTab("journal")}>{t("قيد يومية")}</button><button type="button" role="tab" aria-selected={tab === "ledger"} className={tab === "ledger" ? "is-active" : ""} onClick={() => setTab("ledger")}>{t("الأستاذ العام")}</button><button type="button" role="tab" aria-selected={tab === "trial"} className={tab === "trial" ? "is-active" : ""} onClick={() => setTab("trial")}>{t("ميزان المراجعة")}</button></div>
    {tab === "chart" && <Panel title={t("دليل الحسابات")} subtitle={t("تصنيف وأرصدة الحسابات الخاصة بالشركة الحالية فقط")}><div className="demo-table-wrap"><table className="demo-table"><thead><tr><th>{t("الكود")}</th><th>{t("اسم الحساب")}</th><th>{t("التصنيف")}</th><th>{t("الرصيد الحالي")}</th></tr></thead><tbody>{balances.map(balance => <tr key={balance.account.id}><td><strong>{t(balance.account.code)}</strong></td><td>{t(balance.account.name)}</td><td><span className={`demo-account-type is-${balance.account.type.toLowerCase()}`}>{t(accountTypeLabel(balance.account.type))}</span></td><td>{t(money(Math.abs(balance.balanceMinor), organization.currency))}</td></tr>)}</tbody></table></div></Panel>}
    {tab === "journal" && <Panel title={t("إنشاء وترحيل قيد تجريبي")} subtitle={t("القيم تحفظ كأعداد صحيحة بوحدة القرش داخل العرض، ولا توجد كتابة في قاعدة بيانات")}><form className="demo-form" onSubmit={postJournal}><div className="demo-form-row"><Field name="date" label={t("التاريخ")} type="date" required value={journalMeta.date} onChange={event => setJournalMeta(current => ({ ...current, date: event.target.value }))}/><Field name="reference" label={t("المرجع")} required minLength={2} maxLength={40} value={journalMeta.reference} onChange={event => setJournalMeta(current => ({ ...current, reference: event.target.value }))}/></div><Field name="memo" label={t("البيان")} required minLength={3} maxLength={240} value={journalMeta.memo} onChange={event => setJournalMeta(current => ({ ...current, memo: event.target.value }))}/><div className="demo-journal-lines"><div className="demo-journal-head"><span>{t("الحساب")}</span><span>{t("الوصف")}</span><span>{t("مدين")}</span><span>{t("دائن")}</span><span>{t("إزالة")}</span></div>{lines.map((line, index) => <div className="demo-journal-row" key={line.id}><select aria-label={t(`حساب السطر ${index + 1}`)} value={line.accountId} onChange={event => updateLine(index, { accountId: event.target.value })}>{accounts.map(account => <option key={account.id} value={account.id}>{t(account.code)} — {t(account.name)}</option>)}</select><input aria-label={t(`وصف السطر ${index + 1}`)} maxLength={180} value={line.description} onChange={event => updateLine(index, { description: event.target.value })} placeholder={t("وصف السطر")}/><input aria-label={t(`مدين السطر ${index + 1}`)} type="number" min="0" step="0.01" value={line.debitMinor / 100 || ""} onChange={event => updateLine(index, { debitMinor: Math.round(Number(event.target.value || 0) * 100), creditMinor: 0 })}/><input aria-label={t(`دائن السطر ${index + 1}`)} type="number" min="0" step="0.01" value={line.creditMinor / 100 || ""} onChange={event => updateLine(index, { creditMinor: Math.round(Number(event.target.value || 0) * 100), debitMinor: 0 })}/><button type="button" className="demo-line-remove" aria-label={t(`حذف السطر ${index + 1}`)} disabled={lines.length <= 2} onClick={() => removeLine(index)}><Trash2 /></button></div>)}</div><button type="button" className="demo-secondary" onClick={() => setLines(current => [...current, { id: crypto.randomUUID(), accountId: accounts[0]?.id ?? "", description: "", debitMinor: 0, creditMinor: 0 }])}>{t("إضافة سطر")}</button><div className={`demo-journal-total ${isBalanced(lines) ? "is-balanced" : ""}`}><span>{t("إجمالي المدين: ")}{t(money(debit, organization.currency))}</span><span>{t("إجمالي الدائن: ")}{t(money(credit, organization.currency))}</span><strong>{t(isBalanced(lines) ? "القيد متوازن وجاهز للترحيل" : `الفرق: ${money(Math.abs(debit - credit), organization.currency)}`)}</strong></div><button type="submit" className="demo-primary" disabled={!isBalanced(lines)}><BookOpenCheck />{t(" ترحيل إلى الأستاذ التجريبي")}</button>{notice && <p className="demo-success" role="status"><CheckCircle2 /> {t(notice)}</p>}</form></Panel>}
    {tab === "ledger" && <Panel title={t("الأستاذ العام")} subtitle={t("حركات الحساب المحدد من القيود المرحلة فقط")}><div className="demo-ledger-toolbar"><label>{t("الحساب")}<select value={ledgerAccountId} onChange={event => setLedgerAccountId(event.target.value)}>{accounts.map(account => <option key={account.id} value={account.id}>{t(account.code)} — {t(account.name)}</option>)}</select></label><div><span>{t("إجمالي المدين")}<strong>{t(money(selectedBalance?.debitTurnoverMinor ?? 0, organization.currency))}</strong></span><span>{t("إجمالي الدائن")}<strong>{t(money(selectedBalance?.creditTurnoverMinor ?? 0, organization.currency))}</strong></span><span>{t("الرصيد الختامي")}<strong>{t(money(Math.abs(selectedBalance?.balanceMinor ?? 0), organization.currency))}</strong></span></div></div><div className="demo-table-wrap"><table className="demo-table"><thead><tr><th>{t("التاريخ")}</th><th>{t("المرجع")}</th><th>{t("البيان")}</th><th>{t("مدين")}</th><th>{t("دائن")}</th><th>{t("الرصيد الجاري")}</th></tr></thead><tbody>{ledgerRows.map(({ entry, line, runningMinor: running }) => <tr key={line.id}><td>{t(entry.date)}</td><td>{t(entry.reference)}</td><td>{t(line.description || entry.memo)}</td><td>{t(line.debitMinor ? money(line.debitMinor, organization.currency) : "—")}</td><td>{t(line.creditMinor ? money(line.creditMinor, organization.currency) : "—")}</td><td><strong>{t(money(Math.abs(running), organization.currency))} {t(running >= 0 ? "مدين" : "دائن")}</strong></td></tr>)}</tbody></table>{!ledgerRows.length && <EmptyState icon={<NotebookTabs />} text={t(`لا توجد حركات للحساب ${selectedAccount?.name ?? "المحدد"}.`)}/>}</div></Panel>}
    {tab === "trial" && <TrialBalance report={report} currency={t(organization.currency)}/>}
  </div>;
}

function BankWorkflow() {
  const t = useDemoText();
  const { money } = useDemoFormats();
  const { state, service, execute } = useDemo();
  const organization = state.organizations.find(item => item.id === state.currentOrganizationId)!;
  const accounts = state.accounts.filter(item => item.organizationId === state.currentOrganizationId);
  const mappableAccounts = accounts.filter(item => item.code !== "1110");
  const rows = state.bankRows.filter(item => item.organizationId === state.currentOrganizationId);
  const drafts = state.journals.filter(item => item.organizationId === state.currentOrganizationId && item.source === "BANK_DEMO");
  const step = drafts.some(item => item.status === "POSTED") ? 6 : drafts.length ? 5 : rows.some(row => row.state === "SUGGESTED") ? 3 : 2;
  const createDraft = async (rowId: string) => {
    const result = await execute("banking", () => service.createBankDraft(rowId), "تم إنشاء مسودة قيد وتنتظر المراجعة البشرية.");
    if (result.ok) void execute("navigate", () => service.navigate("accounting"));
  };
  return <div className="demo-stack">
    <div className="demo-disclaimer"><ShieldCheck /><p><strong>{t("محاكاة ببيانات مصطنعة فقط.")}</strong>{t(" لم يتم رفع PDF أو Excel، ولا يوجد AI أو n8n أو بنك متصل.")}</p></div>
    <ol className="demo-steps">{["عينة جاهزة", "استخراج محاكى", "ربط الحساب", "اقتراح", "مراجعة بشرية", "ترحيل تجريبي", "تقارير"].map((label, index) => <li className={index <= step ? "is-active" : ""} key={label}><span>{index + 1}</span><strong>{t(label)}</strong></li>)}</ol>
    <Panel title={t("حركات كشف الحساب الافتراضي")} subtitle={t("اربط الحركة بحساب، ثم حوّل الاقتراح إلى مسودة تحتاج موافقة بشرية")}>
      <div className="demo-table-wrap"><table className="demo-table"><thead><tr><th>{t("التاريخ")}</th><th>{t("الوصف")}</th><th>{t("القيمة")}</th><th>{t("الحساب المقترح")}</th><th>{t("الحالة")}</th><th>{t("الإجراء")}</th></tr></thead><tbody>{rows.map(row => {
        const draft = drafts.find(item => item.reference === `BANK-${row.id}`);
        return <tr key={row.id}><td>{t(row.date)}</td><td>{t(row.description)}</td><td className={row.direction === "IN" ? "demo-positive" : "demo-negative"}>{t(row.direction === "IN" ? "+" : "-")}{t(money(row.amountMinor, organization.currency))}</td><td><select aria-label={t(`ربط ${row.description} بحساب`)} value={row.mappedAccountId || ""} onChange={event => { if (event.target.value) void execute("banking", () => service.createBankSuggestion(row.id, event.target.value), "تم ربط الصف وإنشاء اقتراح محلي."); }}><option value="">{t("اختر الحساب")}</option>{mappableAccounts.map(account => <option value={account.id} key={account.id}>{t(account.code)} — {t(account.name)}</option>)}</select></td><td><span className={`demo-status ${draft?.status === "POSTED" ? "is-approved" : "is-in_review"}`}>{t(draft?.status === "POSTED" ? "مُرحّل" : draft ? "مسودة للمراجعة" : row.state === "SUGGESTED" ? "اقتراح جاهز" : "بانتظار الربط")}</span></td><td><button type="button" className="demo-text-button" disabled={row.state !== "SUGGESTED" || Boolean(draft)} onClick={() => void createDraft(row.id)}>{t(draft ? "تم إنشاء المسودة" : "إنشاء مسودة")}</button></td></tr>;
      })}</tbody></table>{!rows.length && <EmptyState icon={<Landmark />} text={t("لا توجد عينة كشف حساب لهذه الشركة.")}/>}</div>
    </Panel>
    <Panel title={t("بوابة المراجعة البشرية")} subtitle={t("لا يرحّل العرض أي اقتراح تلقائيًا")}><div className="demo-suggestion"><NotebookTabs /><div><strong>{t(drafts.length ? `${drafts.length} مسودة مرتبطة بكشف البنك` : "اربط حركة وأنشئ مسودة أولًا")}</strong><p>{t("افتح شاشة القيود لمراجعة طرفي القيد، ثم وافق على الترحيل التجريبي. التكرار محمي.")}</p></div><button className="demo-secondary" disabled={!drafts.length} onClick={() => void execute("navigate", () => service.navigate("accounting"))}>{t("فتح المراجعة البشرية")}</button></div></Panel>
  </div>;
}

function Reports() {
  const t = useDemoText();
  const { money } = useDemoFormats();
  const { state } = useDemo();
  const organization = state.organizations.find(item => item.id === state.currentOrganizationId)!;
  const report = buildDemoReport(state, state.currentOrganizationId);
  const [view, setView] = useState<"income" | "position" | "trial">("income");
  const [downloaded, setDownloaded] = useState(false);
  const download = () => {
    const rows = [["Money Coder Demo Export"], ["Company", organization.tradeName], ["Currency", organization.currency], ["Revenue", decimalMoney(report.revenueMinor)], ["Expenses", decimalMoney(report.expenseMinor)], ["Profit", decimalMoney(report.profitMinor)], ["Assets", decimalMoney(report.assetsMinor)], ["Liabilities", decimalMoney(report.liabilitiesMinor)], ["Equity including current profit", decimalMoney(report.equityMinor)], ["Notice", "Synthetic demo data only"]];
    const escapeCsv = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const blob = new Blob(["\uFEFF" + rows.map(row => row.map(escapeCsv).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = "money-coder-demo-report.csv"; anchor.click(); URL.revokeObjectURL(url);
    setDownloaded(true);
  };
  return <div className="demo-stack"><div className="demo-toolbar"><div className="demo-tabs" role="tablist" aria-label={t("التقارير المالية")}><button type="button" role="tab" aria-selected={view === "income"} className={view === "income" ? "is-active" : ""} onClick={() => setView("income")}>{t("قائمة الدخل")}</button><button type="button" role="tab" aria-selected={view === "position"} className={view === "position" ? "is-active" : ""} onClick={() => setView("position")}>{t("المركز المالي")}</button><button type="button" role="tab" aria-selected={view === "trial"} className={view === "trial" ? "is-active" : ""} onClick={() => setView("trial")}>{t("ميزان المراجعة")}</button></div><button type="button" className="demo-secondary" onClick={download}><ArrowDownToLine />{t(" تنزيل CSV تجريبي")}</button></div>{downloaded && <p className="demo-success" role="status"><CheckCircle2 />{t(" تم تجهيز ملف CSV بقيم عشرية وبيانات مصطنعة فقط.")}</p>}{view === "income" && <div className="demo-stack"><div className="demo-grid-3"><Kpi icon={<BarChart3/>} label={t("الإيرادات")} value={money(report.revenueMinor, organization.currency)} tone="teal"/><Kpi icon={<Banknote/>} label={t("المصروفات")} value={money(report.expenseMinor, organization.currency)} tone="blue"/><Kpi icon={<BadgeCheck/>} label={t("صافي الربح")} value={money(report.profitMinor, organization.currency)} tone="gold"/></div><Panel title={t("قائمة دخل مختصرة")} subtitle={t("من القيود المرحلة للشركة الحالية فقط")}><dl className="demo-report-list"><div><dt>{t("إيرادات النشاط")}</dt><dd>{t(money(report.revenueMinor, organization.currency))}</dd></div><div><dt>{t("تكلفة ومصروفات النشاط")}</dt><dd>({t(money(report.expenseMinor, organization.currency))})</dd></div><div className="total"><dt>{t("صافي الربح التجريبي")}</dt><dd>{t(money(report.profitMinor, organization.currency))}</dd></div></dl></Panel></div>}{view === "position" && <div className="demo-stack"><div className="demo-grid-3"><Kpi icon={<Building2/>} label={t("الأصول")} value={money(report.assetsMinor, organization.currency)} tone="teal"/><Kpi icon={<WalletCards/>} label={t("الالتزامات")} value={money(report.liabilitiesMinor, organization.currency)} tone="blue"/><Kpi icon={<ShieldCheck/>} label={t("حقوق الملكية + الربح")} value={money(report.equityMinor, organization.currency)} tone="gold"/></div><Panel title={t("معادلة المركز المالي")} subtitle={t("حقوق الملكية المعروضة تشمل نتيجة الفترة الحالية")}><dl className="demo-report-list"><div><dt>{t("إجمالي الأصول")}</dt><dd>{t(money(report.assetsMinor, organization.currency))}</dd></div><div><dt>{t("إجمالي الالتزامات")}</dt><dd>{t(money(report.liabilitiesMinor, organization.currency))}</dd></div><div><dt>{t("حقوق الملكية شاملة نتيجة الفترة")}</dt><dd>{t(money(report.equityMinor, organization.currency))}</dd></div><div className="total"><dt>{t("الالتزامات + حقوق الملكية")}</dt><dd>{t(money(report.liabilitiesMinor + report.equityMinor, organization.currency))}</dd></div></dl><p className={`demo-equation ${report.assetsMinor === report.liabilitiesMinor + report.equityMinor ? "is-balanced" : "is-unbalanced"}`}><BadgeCheck /> {t(report.assetsMinor === report.liabilitiesMinor + report.equityMinor ? "المعادلة متوازنة" : "المعادلة تحتاج مراجعة")}</p></Panel></div>}{view === "trial" && <TrialBalance report={report} currency={t(organization.currency)}/>}<p className="demo-footnote">{t("تقارير العرض مبنية فقط على القيود الاصطناعية المرحلة، وليست قوائم مالية معتمدة أو نصيحة مالية.")}</p></div>;
}

function Plans() {
  const t = useDemoText();
  const plans = [
    { name: "شركة ناشئة", price: "سعر توضيحي", features: ["شركة واحدة", "فريق صغير", "مركز مستندات"] },
    { name: "شركة نامية", price: "سعر توضيحي", features: ["صلاحيات موسعة", "تقارير تجريبية", "سير مراجعة"] },
    { name: "مكتب محاسبة", price: "تواصل لاحقًا", features: ["عدة شركات", "تعيين الموظفين", "عزل سياق العملاء"] },
  ];
  return <div className="demo-stack"><div className="demo-disclaimer"><Banknote /><p><strong>{t("معاينة غير ملزمة.")}</strong>{t(" لا توجد بوابة دفع، ولا يتم جمع بطاقات أو إنشاء اشتراكات.")}</p></div><div className="demo-plan-grid">{plans.map((plan, index) => <article className={index === 1 ? "is-featured" : ""} key={plan.name}><span>{t(index === 1 ? "الأكثر ملاءمة للعرض" : "خطة توضيحية")}</span><h2>{t(plan.name)}</h2><strong>{t(plan.price)}</strong><ul>{plan.features.map(feature => <li key={feature}><CheckCircle2 /> {t(feature)}</li>)}</ul><button disabled>{t("الاشتراك غير متاح في وضع العرض")}</button></article>)}</div><Panel title={t("عقد التكامل المستقبلي")} subtitle={t("الفوترة ستُنفذ من خلال API محمي وبوابة دفع يختارها فريق الـBackend")}><p className="demo-copy">{t("تم توثيق plans، subscriptions، usage وinvoices كعقود مستقبلية. لا يتضمن هذا العرض أي منطق تحصيل أو بيانات دفع.")}</p></Panel></div>;
}

function SettingsHelp() {
  const t = useDemoText();
  const { state, service, execute } = useDemo();
  return <div className="demo-grid-2 demo-align-start"><div className="demo-stack"><Panel title={t("إعدادات جلسة العرض")}><label className="demo-toggle"><input type="checkbox" checked={state.persistenceEnabled} onChange={event => void execute("settings", () => service.setPersistence(event.target.checked), event.target.checked ? "تم تفعيل الحفظ المحلي للبيانات المصطنعة." : "تم إيقاف الحفظ المحلي وحذف نسخته.")}/><span/><div><strong>{t("حفظ محلي اختياري")}</strong><p>{t("يحفظ البيانات الاصطناعية فقط في هذا المتصفح. الوضع الافتراضي بلا حفظ.")}</p></div></label><button type="button" className="demo-danger" onClick={() => window.confirm(t("هل تريد حذف تغييرات العرض والعودة للبيانات الأساسية؟")) && void execute("settings", () => service.reset(), "عادت بيانات العرض إلى نقطة البداية.")}><RefreshCcw />{t(" إعادة بيانات العرض")}</button></Panel><Panel title={t("الأدوار المتاحة")}><div className="demo-role-list">{Object.entries(roleLabels).map(([role, label]) => <button type="button" key={role} className={state.currentRole === role ? "is-active" : ""} onClick={() => void execute("switch-context", () => service.switchRole(role as DemoRole), `تم تبديل الدور إلى ${label}.`)}><Users /><span><strong>{t(label)}</strong><small>{t("تبديل محاكاة فقط — ليس تسجيل دخول")}</small></span></button>)}</div></Panel></div><div className="demo-stack"><Panel title={t("دليل التجربة")}><ol className="demo-help-list"><li><span>1</span>{t("اختر رحلة مالك الشركة أو مكتب المحاسبة أو المحاسب.")}</li><li><span>2</span>{t("ابدأ المراجعة، واطلب تصحيحًا ثم أعد تقديم المستند واعتمده.")}</li><li><span>3</span>{t("أنشئ قيدًا متوازنًا وراقب الأستاذ والميزان والتقارير.")}</li><li><span>4</span>{t("نفّذ Reset للعودة إلى نقطة البداية.")}</li></ol></Panel><Panel title={t("حالة الوحدات")}><div className="demo-readiness"><p><CheckCircle2 /> <strong>{t("يعمل في العرض:")}</strong>{t(" البيانات، المستندات، المراجعة، القيود والتقارير.")}</p><p><FileClock /> <strong>{t("محاكاة معلّمة:")}</strong>{t(" الرفع، استخراج كشف البنك، الإشعارات.")}</p><p><X /> <strong>{t("غير متصل:")}</strong>{t(" Neon، SMTP، S3، n8n، الدفع.")}</p></div></Panel><Panel title={t("مساعدة")}><p className="demo-copy">{t("هذه التجربة مخصصة لشرح رحلة المنتج. راجع ملفات BACKEND_HANDOFF وINTEGRATION_CHECKLIST قبل توصيل أي خدمة حقيقية.")}</p><Link className="demo-secondary" href="/">{t("العودة إلى الموقع")}</Link></Panel></div></div>;
}

function TrialBalance({ report, currency }: { report: DemoReport; currency: string }) {
  const t = useDemoText();
  const { money } = useDemoFormats();
  const debit = report.trialBalance.reduce((sum, row) => sum + row.debitMinor, 0); const credit = report.trialBalance.reduce((sum, row) => sum + row.creditMinor, 0);
  const difference = debit - credit;
  return <div className="demo-stack"><section className={`demo-trial-summary ${difference === 0 ? "is-balanced" : "is-unbalanced"}`} aria-label={t("حالة ميزان المراجعة")}><div><span>{t("إجمالي المدين")}</span><strong>{t(money(debit, currency))}</strong></div><div><span>{t("إجمالي الدائن")}</span><strong>{t(money(credit, currency))}</strong></div><div><span>{t("الفرق")}</span><strong>{t(money(Math.abs(difference), currency))}</strong></div><p><BadgeCheck /> {t(difference === 0 ? "ميزان المراجعة متساوٍ" : "يوجد فرق يحتاج مراجعة")}</p></section><div className="demo-table-wrap"><table className="demo-table"><thead><tr><th>{t("الكود")}</th><th>{t("الحساب")}</th><th>{t("مدين")}</th><th>{t("دائن")}</th></tr></thead><tbody>{report.trialBalance.map(row => <tr key={row.account.id}><td>{t(row.account.code)}</td><td>{t(row.account.name)}</td><td>{t(row.debitMinor ? money(row.debitMinor, currency) : "—")}</td><td>{t(row.creditMinor ? money(row.creditMinor, currency) : "—")}</td></tr>)}</tbody><tfoot><tr><th colSpan={2}>{t("الإجمالي")}</th><th>{t(money(debit, currency))}</th><th>{t(money(credit, currency))}</th></tr></tfoot></table></div></div>;
}

function ActivityFeed({ global = false }: { global?: boolean }) {
  const t = useDemoText();
  const { dateTime } = useDemoFormats();
  const { state } = useDemo();
  const items = state.audit.filter(item => global || !item.organizationId || item.organizationId === state.currentOrganizationId).slice(0, 6);
  return <div className="demo-activity-list">{items.map(item => { const organization = state.organizations.find(organizationItem => organizationItem.id === item.organizationId); return <article key={item.id}><span><Activity /></span><div><strong>{t(auditLabels[item.action] ?? item.action.replaceAll("_", " "))}</strong><p>{t(item.actor)}{t(global && organization ? ` · ${organization.tradeName}` : "")}</p></div><small>{dateTime(item.at)}</small></article>; })}</div>;
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const t = useDemoText(); return <section className="demo-panel"><header><div><h2>{t(title)}</h2>{subtitle && <p>{t(subtitle)}</p>}</div></header>{children}</section>; }
function Kpi({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: string }) {
  const t = useDemoText(); return <article className={`demo-kpi is-${tone}`}><span>{icon}</span><div><small>{t(label)}</small><strong>{t(value)}</strong></div></article>; }
function Field({ label, name, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; name: string }) {
  const t = useDemoText(); return <label>{t(label)}<input name={name} {...props}/></label>; }
function EmptyState({ icon, text }: { icon: React.ReactNode; text: string }) {
  const t = useDemoText(); return <div className="demo-empty">{icon}<strong>{t(text)}</strong><small>{t("جرّب تغيير المرشحات أو الشركة الحالية.")}</small></div>; }
function categoryLabel(category: string) { return ({ BANK_STATEMENT: "كشف حساب", INVOICE: "فاتورة", CONTRACT: "عقد", TAX: "ضريبي", OTHER: "أخرى" } as Record<string, string>)[category] ?? category; }
function accountTypeLabel(type: string) { return ({ ASSET: "أصل", LIABILITY: "التزام", EQUITY: "حقوق ملكية", REVENUE: "إيراد", EXPENSE: "مصروف" } as Record<string, string>)[type] ?? type; }
