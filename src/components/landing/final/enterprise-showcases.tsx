"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpLeft,
  BadgeCheck,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Database,
  Eye,
  FileCheck2,
  FileSearch,
  FolderLock,
  Gauge,
  Landmark,
  LockKeyhole,
  PieChart,
  ReceiptText,
  ScanLine,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Upload,
  UserCheck,
  UsersRound,
  WalletCards,
} from "lucide-react";
import "./enterprise-showcases.css";
import { ShowcaseTabs } from "./showcase-tabs";

type TwinView = "overview" | "revenue" | "expenses" | "profit";

const twinViews = {
  overview: {
    label: "النظرة المالية",
    eyebrow: "صورة متوازنة للأداء",
    headline: "12,850,000",
    delta: "+12.4%",
    accent: "#26d7c4",
    bars: [42, 56, 49, 68, 62, 81, 76, 94],
    line: "12,70 55,58 98,63 141,39 184,46 227,25 270,34 313,12",
    kpis: [["إجمالي الإيرادات", "7,510,000", "+8.6%"], ["إجمالي المصروفات", "5,340,000", "-2.1%"], ["صافي الربح", "2,170,000", "+19.5%"]],
  },
  revenue: {
    label: "الإيرادات",
    eyebrow: "اتجاه الإيراد التجريبي",
    headline: "7,510,000",
    delta: "+8.6%",
    accent: "#22c8ae",
    bars: [35, 44, 58, 51, 72, 78, 86, 96],
    line: "12,74 55,67 98,53 141,58 184,35 227,29 270,20 313,10",
    kpis: [["مبيعات تشغيلية", "5,120,000", "+9.2%"], ["إيرادات خدمات", "1,430,000", "+5.1%"], ["إيرادات أخرى", "960,000", "+3.4%"]],
  },
  expenses: {
    label: "المصروفات",
    eyebrow: "توزيع المصروف التجريبي",
    headline: "5,340,000",
    delta: "-2.1%",
    accent: "#f6bd45",
    bars: [78, 71, 67, 73, 61, 57, 53, 49],
    line: "12,22 55,29 98,35 141,27 184,43 227,49 270,55 313,61",
    kpis: [["تكلفة التشغيل", "2,640,000", "49.4%"], ["مصروفات إدارية", "1,720,000", "32.2%"], ["مصروفات أخرى", "980,000", "18.4%"]],
  },
  profit: {
    label: "صافي الربح",
    eyebrow: "هامش الربح التجريبي",
    headline: "2,170,000",
    delta: "+19.5%",
    accent: "#52e1ce",
    bars: [28, 41, 37, 55, 60, 72, 79, 91],
    line: "12,77 55,62 98,68 141,50 184,44 227,31 270,23 313,11",
    kpis: [["الربح التشغيلي", "2,420,000", "+17.8%"], ["تعديلات تجريبية", "250,000", "عرض فقط"], ["هامش الربح", "28.9%", "+4.2%"]],
  },
} as const;

function DemoFlag({ future = true }: { future?: boolean }) {
  return <span className={future ? "mce-demo-flag is-future" : "mce-demo-flag is-live"}>{future ? "بيانات افتراضية" : "وظائف مساحة العمل"}</span>;
}

function FinancialChart({ view }: { view: TwinView }) {
  const data = twinViews[view];
  return (
    <div className="mce-chart" style={{ "--chart-accent": data.accent } as CSSProperties} aria-label={`رسم تجريبي لعرض ${data.label}`}>
      <div className="mce-chart-bars" aria-hidden="true">
        {data.bars.map((height, index) => <i key={`${view}-${index}`} style={{ height: `${height}%` }} />)}
      </div>
      <svg viewBox="0 0 325 90" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id={`area-${view}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={data.accent} stopOpacity=".32" /><stop offset="1" stopColor={data.accent} stopOpacity="0" /></linearGradient></defs>
        <path d={`M ${data.line} L313,90 L12,90 Z`} fill={`url(#area-${view})`} />
        <polyline points={data.line} fill="none" stroke={data.accent} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="mce-chart-axis" aria-hidden="true"><span>يناير</span><span>مارس</span><span>مايو</span><span>يوليو</span><span>سبتمبر</span><span>نوفمبر</span></div>
    </div>
  );
}

export function FinancialTwinShowcase() {
  const [view, setView] = useState<TwinView>("overview");
  const data = twinViews[view];
  const keys = Object.keys(twinViews) as TwinView[];
  return (
    <section id="financial-twin" className="mce-section mce-twin" aria-labelledby="mce-twin-title">
      <div className="mce-shell">
        <div className="mce-heading mce-heading-light">
          <DemoFlag />
          <h2 id="mce-twin-title">Financial Twin وGuardian</h2>
          <p>يربط Financial Twin الحركة المالية بالأدلة، ويعرض Guardian ملاحظات الرقابة ومسار المراجعة البشرية. استكشفهما في الديمو ببيانات افتراضية.</p>
        </div>
        <div className="mce-dashboard-frame">
          <aside className="mce-dashboard-side" aria-label="قائمة العرض التجريبي">
            <div className="mce-dashboard-brand"><BarChart3 /><span><strong>Money Coder</strong><small>Financial Twin</small></span></div>
            <div className="mce-dashboard-nav"><span className="is-active"><Gauge /> لوحة المؤشرات</span><span><ReceiptText /> الحركة المالية</span><span><FileSearch /> الأدلة والمستندات</span><span><ShieldCheck /> المراجعة والرقابة</span></div>
            <div className="mce-dashboard-trust"><LockKeyhole /><span><strong>بيانات عرض فقط</strong><small>لا تتصل ببيانات Production</small></span></div>
          </aside>
          <div className="mce-dashboard-main">
            <div className="mce-dashboard-top"><div><span>شركة النيل التجارية</span><small>الفترة: يناير — ديسمبر 2026</small></div><DemoFlag /></div>
            <ShowcaseTabs id="twin-view" label="مؤشرات العرض المالي" className="mce-view-tabs" value={view} onChange={setView}
              tabs={keys.map(key => [key, twinViews[key].label] as const)} />
            <div id="twin-view-panel" className="mce-dashboard-panel" role="tabpanel" aria-labelledby={`twin-view-${view}`} tabIndex={0}>
              <div className="mce-dashboard-summary">
                <div className="mce-main-kpi"><span>{data.eyebrow}</span><strong>{data.headline} <small>ج.م</small></strong><em><TrendingUp /> {data.delta} مقارنة بالفترة السابقة</em></div>
                <div className="mce-mini-gauge"><div><span>28.9%</span></div><small>هامش تجريبي</small></div>
                <div className="mce-evidence-score"><ShieldCheck /><span><strong>94%</strong><small>اكتمال مستندات العرض</small></span></div>
              </div>
              <FinancialChart view={view} />
              <div className="mce-kpi-grid">{data.kpis.map(([label, value, delta]) => <article key={label}><span>{label}</span><strong>{value} <small>ج.م</small></strong><em>{delta}</em></article>)}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const journeySteps = [
  { icon: Upload, title: "رفع PDF أو Excel", status: "بانتظار اعتماد التخزين", copy: "إتاحة الرفع الحقيقي تتطلب اعتماد التخزين الخاص وفحص الملفات.", panel: "يمكنك تجربة الرحلة بملفات افتراضية في الديمو. يُفتح رفع الملفات الحقيقية بعد اجتياز فحوص التخزين والصلاحيات." },
  { icon: ScanLine, title: "استخراج البيانات", status: "عينة تجريبية", copy: "توضح عينة جاهزة شكل الحقول المستخرجة.", panel: "تستخدم المعاينة كشف بنك افتراضيًا جاهزًا. استخراج البيانات من ملفات العملاء يحتاج تنفيذًا واعتمادًا منفصلين." },
  { icon: Database, title: "التحقق والمطابقة", status: "عرض تجريبي", copy: "فحص القيم والتواريخ والازدواجية والاستثناءات.", panel: "يعرض الديمو الاستثناءات للمراجع البشري قبل الاعتماد أو الترحيل التجريبي." },
  { icon: FileSearch, title: "المراجعة", status: "عرض تجريبي", copy: "تجربة مراجعة عينة وطلب تصحيحها.", panel: "يراجع عضو مخوّل العينة، ويطلب تصحيحًا ثم يعيد المراجعة بعد إرسال التعديل." },
  { icon: ClipboardCheck, title: "الاعتماد", status: "عرض تجريبي", copy: "خطوة اعتماد بشرية قبل الترحيل.", panel: "يختار المستخدم اعتماد القيد في الديمو وفق الدور التجريبي." },
  { icon: FileCheck2, title: "الترحيل المحاسبي", status: "عرض تجريبي", copy: "ترحيل قيد مزدوج داخل بيانات العرض.", panel: "يحدّث الترحيل الأرصدة التجريبية دون كتابة أي قيد في حساب عميل." },
  { icon: BarChart3, title: "التقارير المالية", status: "عرض تجريبي", copy: "ميزان مراجعة وقوائم مشتقة من القيود التجريبية.", panel: "تتغير تقارير الديمو بعد ترحيل القيد إلى البيانات الافتراضية." },
] as const;

export function DocumentJourney() {
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const manualSelection = useRef(false);
  const step = journeySteps[active];

  useEffect(() => {
    const root = listRef.current;
    if (!root || !("IntersectionObserver" in window)) return;
    const followScroll = () => { manualSelection.current = false; };
    const followScrollKey = (event: KeyboardEvent) => {
      if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) followScroll();
    };
    const observer = new IntersectionObserver(entries => {
      if (manualSelection.current) return;
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible) setActive(Number((visible.target as HTMLElement).dataset.journeyStep));
    }, { rootMargin: "-28% 0px -52% 0px", threshold: [0.2, 0.55, 0.8] });
    root.querySelectorAll<HTMLElement>("[data-journey-step]").forEach(element => observer.observe(element));
    window.addEventListener("wheel", followScroll, { passive: true });
    window.addEventListener("touchmove", followScroll, { passive: true });
    window.addEventListener("keydown", followScrollKey, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("wheel", followScroll);
      window.removeEventListener("touchmove", followScroll);
      window.removeEventListener("keydown", followScrollKey, true);
    };
  }, []);

  const select = (index: number, focus = false) => {
    const next = (index + journeySteps.length) % journeySteps.length;
    // Observer updates during programmatic scrolling must not override the selected step.
    manualSelection.current = true;
    setActive(next);
    const button = listRef.current?.querySelector<HTMLButtonElement>(`[data-journey-step="${next}"]`);
    if (focus) button?.focus();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    button?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
  };

  return (
    <section id="workflow" className="mce-section mce-journey" aria-labelledby="mce-journey-title">
      <div className="mce-shell">
        <div className="mce-heading"><span className="mce-kicker">رحلة المستند المحاسبي</span><h2 id="mce-journey-title">من عينة المستند إلى التقرير</h2><p>اختر مرحلة لاستكشاف سير العمل التجريبي. رفع مستندات العملاء ينتظر اعتماد التخزين الخاص وفحص الملفات.</p></div>
        <div className="mce-journey-layout">
          <div className="mce-journey-steps" ref={listRef} role="group" aria-label="مراحل رحلة المستند" onKeyDown={event => {
            if (event.key === "ArrowDown" || event.key === "ArrowLeft") { event.preventDefault(); select(active + 1, true); }
            if (event.key === "ArrowUp" || event.key === "ArrowRight") { event.preventDefault(); select(active - 1, true); }
            if (event.key === "Home") { event.preventDefault(); select(0, true); }
            if (event.key === "End") { event.preventDefault(); select(journeySteps.length - 1, true); }
          }}>
            {journeySteps.map(({ icon: Icon, title, status, copy }, index) => <button key={title} type="button" data-journey-step={index} className={active === index ? "is-active" : ""} aria-pressed={active === index} onClick={() => select(index)}><span className="mce-step-no">{String(index + 1).padStart(2, "0")}</span><span className="mce-step-icon"><Icon /></span><span className="mce-step-copy"><strong>{title}</strong><small>{copy}</small><em className="is-future">{status}</em></span><ChevronLeft /></button>)}
          </div>
          <aside className="mce-journey-panel" aria-live="polite">
            <div className="mce-panel-window"><div className="mce-panel-bar"><i /><i /><i /><span>مسار مستند تجريبي</span></div><div className="mce-panel-body"><span className="mce-panel-icon">{(() => { const Icon = step.icon; return <Icon />; })()}</span><span className="mce-demo-flag is-future">{step.status}</span><small>المرحلة {active + 1} من {journeySteps.length}</small><h3>{step.title}</h3><p>{step.panel}</p><div className="mce-progress"><i style={{ width: `${((active + 1) / journeySteps.length) * 100}%` }} /></div><div className="mce-panel-checks"><span><CheckCircle2 /> سجلات افتراضية</span><span><UserCheck /> أدوار تجريبية</span><span><ShieldCheck /> سجل خطوات العرض</span></div></div></div>
            <div className="mce-journey-controls"><button type="button" onClick={() => select(active - 1)} aria-label="المرحلة السابقة"><ChevronRight /></button><span>{active + 1} / {journeySteps.length}</span><button type="button" onClick={() => select(active + 1)} aria-label="المرحلة التالية"><ChevronLeft /></button></div>
          </aside>
        </div>
      </div>
    </section>
  );
}

type MobileView = "summary" | "flow" | "reports";
const mobileViews = {
  summary: { label: "الملخص المالي", value: "12.85M", sub: "إجمالي حركة العرض", cards: [["الإيرادات", "7.51M"], ["المصروفات", "5.34M"], ["صافي الربح", "2.17M"]], bars: [38, 51, 46, 68, 61, 79, 88] },
  flow: { label: "الإيراد والمصروف", value: "+28.9%", sub: "هامش تجريبي", cards: [["تحصيلات", "4.82M"], ["مدفوعات", "3.64M"], ["صافي الحركة", "1.18M"]], bars: [72, 45, 81, 57, 90, 63, 84] },
  reports: { label: "نظرة التقارير", value: "6", sub: "تقارير ضمن الرؤية", cards: [["ميزان المراجعة", "قادم"], ["قائمة الدخل", "قادم"], ["التدفقات", "قادم"]], bars: [45, 58, 66, 52, 74, 82, 91] },
} as const;

export function MobileReportingShowcase() {
  const [view, setView] = useState<MobileView>("summary");
  const data = mobileViews[view];
  const keys = Object.keys(mobileViews) as MobileView[];
  return (
    <section id="mobile-reporting" className="mce-section mce-mobile" aria-labelledby="mce-mobile-title">
      <div className="mce-shell mce-mobile-layout">
        <div className="mce-mobile-copy"><DemoFlag /><span className="mce-kicker">تجربة التقارير على الهاتف</span><h2 id="mce-mobile-title">الصورة المالية في واجهة واضحة أينما كنت</h2><p>جرّب التنقل بين المؤشرات المالية في نموذج الهاتف. جميع الأرقام افتراضية.</p><ShowcaseTabs id="mobile-view" label="عروض الهاتف" className="mce-mobile-tabs" value={view} onChange={setView} tabs={keys.map(key => [key, mobileViews[key].label] as const)} /><ul><li><Check /> واجهة عربية RTL</li><li><Check /> ملخصات سريعة قابلة للقراءة</li><li><Check /> بيانات افتراضية مخصصة للعرض</li></ul></div>
        <div className="mce-phone-stage" id="mobile-view-panel" role="tabpanel" aria-labelledby={`mobile-view-${view}`} tabIndex={0}><div className="mce-phone-glow" /><div className="mce-phone"><div className="mce-phone-speaker" /><div className="mce-phone-screen"><header><span><BarChart3 /> Money Coder</span><small>09:41</small></header><div className="mce-phone-welcome"><small>حساب افتراضي</small><strong>{data.label}</strong></div><div className="mce-phone-total"><span>{data.sub}</span><strong>{data.value}</strong><em>بيانات تجريبية</em></div><div className="mce-phone-chart">{data.bars.map((height, index) => <i key={`${view}-${index}`} style={{ height: `${height}%` }} />)}</div><div className="mce-phone-cards">{data.cards.map(([label, value]) => <article key={label}><span>{label}</span><strong>{value}</strong></article>)}</div><div className="mce-phone-nav" aria-hidden="true"><span className="is-active"><PieChart /> الملخص</span><span><BarChart3 /> التقارير</span><span><WalletCards /> الحسابات</span></div></div></div><div className="mce-phone-note"><Smartphone /> معاينة لواجهة التقارير على الهاتف</div></div>
      </div>
    </section>
  );
}

const securityFeatures = [
  { icon: FolderLock, title: "نطاق مستقل لكل شركة", copy: "يُربط الوصول للشركة بالعضوية أو بتفويض نشط.", proof: "ضمن مساحة العمل" },
  { icon: UserCheck, title: "صلاحيات حسب الدور", copy: "أدوار للمالك والمحاسب والمراجع والمشاهد مع صلاحيات محددة.", proof: "ضمن مساحة العمل" },
  { icon: LockKeyhole, title: "تخزين مستندات خاص", copy: "رفع مستندات العملاء يتطلب اعتماد التخزين وفحص الملفات والصلاحيات.", proof: "بانتظار اعتماد التخزين" },
  { icon: Eye, title: "سجل تدقيق", copy: "يسجّل النظام أحداثًا مهمة مثل الدعوات والتفويضات وتغييرات الصلاحيات.", proof: "ضمن مساحة العمل" },
] as const;

export function SecurityApprovals() {
  return (
    <section id="security" className="mce-section mce-security" aria-labelledby="mce-security-title">
      <div className="mce-shell"><div className="mce-heading mce-heading-light"><DemoFlag future={false} /><h2 id="mce-security-title">كيف تدير الوصول إلى مساحة العمل؟</h2><p>تحدد عضوية الشركة أو التفويض ما يمكن لكل عضو الوصول إليه.</p></div><div className="mce-security-grid"><div className="mce-security-cards">{securityFeatures.map(({ icon: Icon, title, copy, proof }) => <article key={title}><span><Icon /></span><div><strong>{title}</strong><p>{copy}</p><small>{proof === "بانتظار اعتماد التخزين" ? <LockKeyhole /> : <BadgeCheck />} {proof}</small></div></article>)}</div><div className="mce-approval-flow"><span className="mce-kicker">تفويض مكتب المحاسبة</span><h3>مسار موافقة واضح وقابل للإلغاء</h3><div className="mce-approval-track"><article><span>01</span><Building2 /><strong>المكتب يطلب التفويض</strong><small>صلاحيات أولية محددة</small></article><i /><article><span>02</span><ClipboardCheck /><strong>الشركة تقبل أو ترفض</strong><small>القبول مطلوب قبل الوصول</small></article><i /><article><span>03</span><UsersRound /><strong>تعيين الموظفين</strong><small>ضمن صلاحيات المكتب والتفويض</small></article><i /><article><span>04</span><ShieldCheck /><strong>تسجيل الأحداث</strong><small>وإمكانية إلغاء التفويض</small></article></div></div></div></div>
    </section>
  );
}

export function StartPaths({ signedIn }: { signedIn: boolean }) {
  const startHref = signedIn ? "/dashboard" : "/auth/register";
  const startLabel = signedIn ? "افتح مساحة العمل" : "افتح نموذج التسجيل";
  return (
    <section id="plans" className="mce-section mce-plans" aria-labelledby="mce-plans-title">
      <div className="mce-shell"><div className="mce-heading"><h2 id="mce-plans-title">اختر طريقة البدء</h2><p>أنشئ مساحة عمل لشركتك أو مكتبك، أو استكشف المحاسبة وGuardian في العرض.</p></div><div className="mce-plan-grid"><article><span><Building2 /></span><small>للشركات</small><h3>شركة تجارية</h3><p>اختر «شركة تجارية» في نموذج التسجيل لإعداد ملف الشركة وإدارة الفريق والصلاحيات.</p><Link href={startHref}>{startLabel} <ArrowLeft /></Link></article><article className="is-featured"><span><Landmark /></span><small>للمكاتب</small><h3>مكتب محاسبة</h3><p>اختر «مكتب محاسبة» لإعداد ملف المكتب وإدارة الموظفين وتفويضات شركات العملاء.</p><Link href={startHref}>{startLabel} <ArrowLeft /></Link></article><article><span><UsersRound /></span><small>للاستكشاف</small><h3>العرض التفاعلي</h3><p>جرّب القيود والتقارير وGuardian ببيانات افتراضية، دون إدخال بيانات عميل.</p><Link href="/demo">افتح العرض <ArrowUpLeft /></Link></article></div></div>
    </section>
  );
}

const faqs = [
  ["ما الفرق بين مساحة العمل والعرض التفاعلي؟", "مساحة العمل مخصصة لملفات الشركات والمكاتب والعضويات والتفويضات. القيود والقوائم المالية وFinancial Twin وGuardian موجودة في العرض ببيانات افتراضية فقط."],
  ["هل يمكن لمكتب المحاسبة إدارة أكثر من شركة؟", "نعم، يدعم النظام علاقات تفويض بين مكتب المحاسبة وشركات العملاء، مع تعيين موظفين وصلاحيات محكومة بالتفويض."],
  ["كيف يتم فصل بيانات الشركات؟", "يتم ربط المستندات والعضويات والتفويضات بمعرّف الشركة، وتُفحص صلاحية المستخدم قبل الوصول إلى الموارد المحمية."],
  ["متى يمكن رفع مستندات العملاء؟", "يُفتح رفع مستندات العملاء بعد اعتماد التخزين الخاص وفحص الملفات والصلاحيات. استخدم العينات الافتراضية لتجربة مسار المستند الآن."],
  ["كيف أبدأ أو أستعيد الوصول إلى حسابي؟", "اختر «إنشاء حساب» وسجّل نوع الكيان، ثم أكّد بريدك. لو نسيت كلمة المرور، افتح «استعادة كلمة المرور» من روابط المساعدة أسفل الصفحة."],
] as const;

export function ProductFaq() {
  return <section id="faq" className="mce-section mce-faq" aria-labelledby="mce-faq-title"><div className="mce-shell mce-faq-layout"><div><span className="mce-kicker">معلومات موثقة</span><h2 id="mce-faq-title">أسئلة شائعة قبل البدء</h2><p>إجابات مبنية على الوظائف الموجودة في المشروع الحالي.</p><ShieldCheck /></div><div className="mce-faq-list">{faqs.map(([question, answer], index) => <details key={question} open={index === 0}><summary>{question}<ChevronLeft /></summary><p>{answer}</p></details>)}</div></div></section>;
}
