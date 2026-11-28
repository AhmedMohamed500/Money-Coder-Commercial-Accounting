"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft, BarChart3, BookOpenCheck, BriefcaseBusiness, Building2, Check,
  CheckCircle2, ChevronLeft, ChevronRight, Cloud, Factory, Gauge, HardHat, Menu,
  MonitorSmartphone, Network,
  NotebookTabs, ReceiptText, ScanSearch, ShieldCheck, Sparkles,
  Store, UsersRound, UtensilsCrossed, X, Zap,
} from "lucide-react";
import "./final-landing.css";
import {
  DocumentJourney,
  FinancialTwinShowcase,
  MobileReportingShowcase,
  ProductFaq,
  SecurityApprovals,
  StartPaths,
} from "./enterprise-showcases";
import { ShowcaseTabs } from "./showcase-tabs";

type OfficeMode = "single" | "multi";
type IndustryId = "contracting" | "trade" | "manufacturing" | "hospitality" | "services";

const features = [
  { icon: ScanSearch, title: "سجل الأحداث", note: "ضمن مساحة العمل" },
  { icon: ShieldCheck, title: "الرقابة المالية", note: "Guardian · عرض تجريبي" },
  { icon: Sparkles, title: "التحليل الذكي", note: "محاكاة في العرض" },
  { icon: NotebookTabs, title: "القيود والترحيل", note: "عرض تجريبي" },
  { icon: BookOpenCheck, title: "دفتر الأستاذ", note: "عرض تجريبي" },
  { icon: BarChart3, title: "التقارير والقوائم", note: "عرض تجريبي" },
] as const;

const industries: Array<{ id: IndustryId; label: string; icon: typeof HardHat; image: string; copy: string }> = [
  { id: "contracting", label: "المقاولات", icon: HardHat, image: "/landing/global-skyline-v10.webp", copy: "مشروعات وعهد ومستخلصات" },
  { id: "trade", label: "التجارة والتوزيع", icon: Store, image: "/landing/commercial-warehouse-v5.webp", copy: "موردون وتحصيلات وتشغيل" },
  { id: "manufacturing", label: "التصنيع والإنتاج", icon: Factory, image: "/landing/factory-cutaway-v2.webp", copy: "تشغيل ومخزون وتكاليف" },
  { id: "hospitality", label: "المطاعم والكافيهات", icon: UtensilsCrossed, image: "/landing/industry-restaurants-v1.png", copy: "مبيعات ومشتريات وتشغيل" },
  { id: "services", label: "الخدمات", icon: BriefcaseBusiness, image: "/landing/global-office-v10.webp", copy: "عقود وفواتير ومصروفات" },
];

const roles = [
  { image: "/landing/role-owner-executive-v1.png", title: "مالك الشركة", icon: Building2, points: ["إعداد ملف الشركة", "إدارة أعضاء الفريق", "إدارة تفويض مكتب المحاسبة"] },
  { image: "/landing/role-accountant-v5.webp", title: "المحاسب", icon: ReceiptText, points: ["العمل وفق صلاحيات العضوية", "عرض الملفات المصرح بها", "تجربة القيود في العرض"] },
  { image: "/landing/role-finance-v5.webp", title: "مدير المالية", icon: Gauge, points: ["تجربة مؤشرات الأداء في العرض", "مراجعة تقارير افتراضية", "متابعة ملاحظات Guardian التجريبية"] },
] as const;

const sectorExamples = [
  { icon: HardHat, label: "المقاولات", use: "ملف الشركة" },
  { icon: Store, label: "التجارة", use: "عضويات الفريق" },
  { icon: UtensilsCrossed, label: "الأغذية", use: "تفويض المكتب" },
  { icon: Factory, label: "التصنيع", use: "الصلاحيات" },
] as const;

function BrandMark() {
  return <svg className="mcf-brand-symbol" viewBox="0 0 48 40" aria-hidden="true"><path d="M5 31h7V20H5zm10 0h7V14h-7zm10 0h7V8h-7zm10 0h7V3h-7z" fill="currentColor" /><path d="M4 35c12-5 25-7 40-7v5c-14 0-27 2-40 6z" fill="#f2b83f" /></svg>;
}

function Brand() {
  return <Link className="mcf-brand" href="/" aria-label="Money Coder — الصفحة الرئيسية"><BrandMark /><span><strong>Money Coder</strong><small>Commercial Accounting</small></span></Link>;
}

function Header({ signedIn }: { signedIn: boolean }) {
  const startHref = signedIn ? "/dashboard" : "/auth/register";
  const startLabel = signedIn ? "افتح لوحتك" : "إنشاء حساب";
  const menu = useRef<HTMLDetailsElement>(null);
  const closeMenu = () => menu.current?.removeAttribute("open");
  const sections = [
    ["المنتج", "#financial-twin"], ["مكاتب المحاسبة", "#offices"], ["رحلة المستند", "#workflow"],
    ["الأمان", "#security"], ["البدء", "#plans"],
  ] as const;

  return (
    <header className="mcf-header">
      <div className="mcf-shell mcf-header-inner">
        <Brand />
        <span className="mcf-brand-tag">مساحات عمل للشركات<br />ومكاتب المحاسبة</span>
        <nav className="mcf-nav" aria-label="التنقل الرئيسي">
          <a className="is-active" href="#top">الرئيسية</a>
          {sections.map(([label, href]) => <a key={href} href={href}>{label}</a>)}
        </nav>
        <div className="mcf-header-actions">
          <Link className="mcf-button mcf-button-ghost" href="/demo"><Gauge size={15} /> جرّب العرض</Link>
          <Link className="mcf-button mcf-button-gold" href={startHref}>{startLabel}</Link>
        </div>
        <details className="mcf-menu" ref={menu} onKeyDown={event => {
          if (event.key !== "Escape" || !menu.current?.open) return;
          closeMenu();
          menu.current.querySelector("summary")?.focus();
        }}>
          <summary aria-label="قائمة التنقل"><Menu size={23} aria-hidden="true" /><X className="mcf-menu-close" size={23} aria-hidden="true" /></summary>
          <nav aria-label="قائمة الموبايل">
            <Link href="/demo" onClick={closeMenu}>العرض التفاعلي</Link>
            {sections.map(([label, href]) => <a key={href} href={href} onClick={closeMenu}>{label}</a>)}
            <a href="#faq" onClick={closeMenu}>الأسئلة الشائعة</a>
            {!signedIn && <Link href="/auth/login" onClick={closeMenu}>تسجيل الدخول</Link>}
            <Link className="mcf-menu-cta" href={startHref} onClick={closeMenu}>{startLabel}</Link>
          </nav>
        </details>
      </div>
    </header>
  );
}

function Hero({ signedIn }: { signedIn: boolean }) {
  const startHref = signedIn ? "/dashboard" : "/auth/register";
  return (
    <section id="top" className="mcf-hero" aria-labelledby="mcf-title">
      <div className="mcf-shell mcf-hero-grid">
        <div className="mcf-hero-copy">
          <span className="mcf-eyebrow"><i /> MONEY CODER <i /></span>
          <h1 id="mcf-title">من المستند اليومي<br /><em>إلى صورة مالية قابلة للفهم</em></h1>
          <p>نظّم ملف شركتك أو مكتبك والفريق والصلاحيات والتفويضات. جرّب القيود والتقارير وFinancial Twin وGuardian في عرض تفاعلي ببيانات افتراضية.</p>
          <div className="mcf-hero-actions">
            <Link className="mcf-button mcf-button-gold mcf-button-lg" href={startHref}>
              {signedIn ? "افتح مساحة العمل" : "إنشاء حساب"}<ArrowLeft size={18} />
            </Link>
            <Link className="mcf-button mcf-button-ghost mcf-button-lg" href="/demo">جرّب العرض التفاعلي</Link>
          </div>
          <div className="mcf-hero-trust" aria-label="مزايا المنصة الحالية">
            <span><ShieldCheck /> صلاحيات الأعضاء</span><span><MonitorSmartphone /> متعدد الأجهزة</span>
            <span><Cloud /> مساحات للشركات والمكاتب</span><span><Zap /> واجهة عربية</span>
          </div>
        </div>
        <div className="mcf-hero-visual">
          <Image src="/landing/financial-twin-hero-devices-v1.png" alt="معاينة لوحة Money Coder ببيانات افتراضية على عدة أجهزة"
            width={1774} height={887} priority sizes="(max-width: 820px) 100vw, 58vw" />
          <small><CheckCircle2 /> بيانات افتراضية للعرض فقط</small>
        </div>
      </div>
      <div id="product" className="mcf-shell mcf-feature-rail">
        {features.map(({ icon: Icon, title, note }) => <article key={title}><Icon /><strong>{title}</strong><small>{note}</small></article>)}
      </div>
    </section>
  );
}

function Offices() {
  const [mode, setMode] = useState<OfficeMode>("multi");
  const companies = [["شركة النيل التجارية", "جاهزة للمراجعة", "good"], ["دلتا للصناعات", "مستندات جديدة", "warn"], ["أفق للتوزيع", "التفويض نشط", "good"], ["رؤية للخدمات", "بانتظار الموافقة", "wait"]] as const;
  const singleItems = [["عرض مستندات الشركة", "حسب الجاهزية والصلاحية", false], ["مراجعة القيود", "عرض تجريبي", false], ["اعتماد المعاملات", "عرض تجريبي", false], ["ميزان المراجعة", "عرض تجريبي", false], ["القوائم المالية", "عرض تجريبي", false]] as const;
  const multiItems = [["ملفات شركات العملاء", "بطلب تفويض", true], ["صلاحيات فريق العمل", "ضمن مساحة العمل", true], ["التقارير المالية", "عرض تجريبي", false], ["مراجعة واعتماد القيود", "عرض تجريبي", false], ["إدارة تفويضات الشركات", "ضمن مساحة العمل", true]] as const;
  const items = mode === "single" ? singleItems : multiItems;
  const summary = mode === "single"
    ? [["المستندات المتاحة", "18"], ["أعضاء الفريق", "4"], ["حالة الملف", "نشط"]]
    : [["شركات العرض", "4"], ["تعيينات الموظفين", "9"], ["تفويضات نشطة", "3"]];
  return (
    <section id="offices" className="mcf-office-section" aria-labelledby="mcf-office-title">
      <div className="mcf-shell mcf-office-card">
        <div className="mcf-office-media">
          <Image src="/landing/accounting-office-team-v1.png" alt="محاسبان يراجعان التقارير على حاسوب في مكتب احترافي، مشهد توضيحي" fill sizes="(max-width: 820px) 100vw, 44vw" />
          <span>مشهد توضيحي</span>
          <div className="mcf-company-panel" aria-label="معاينة إدارة شركات العملاء">
            <header><span><UsersRound size={16} /> مركز إدارة العملاء</span><small>بيانات افتراضية</small></header>
            {companies.map(([name, status, tone]) => <div key={name}><span><b>{name}</b><small>{status}</small></span><i className={tone}><Check size={11} /></i></div>)}
          </div>
          <div className="mcf-office-device" aria-hidden="true"><div /><span /><i /></div>
        </div>
        <div className="mcf-office-copy">
          <span className="mcf-section-kicker">ACCOUNTING OFFICE COMMAND CENTER</span>
          <h2 id="mcf-office-title">مركز قيادة لمكتبك وشركات عملائك</h2>
          <p>يصل المكتب إلى ملف كل شركة بعد قبول تفويضها، ويعيّن الموظفين ضمن الصلاحيات الممنوحة. القيود والتقارير المحاسبية جزء من الديمو.</p>
          <ShowcaseTabs id="office-mode" label="طريقة عمل مكتب المحاسبة" className="mcf-office-tabs" value={mode} onChange={setMode}
            tabs={[["single", "شركة واحدة"], ["multi", "عدة شركات"]]} />
          <div id="office-mode-panel" role="tabpanel" aria-labelledby={`office-mode-${mode}`} tabIndex={0}>
            <div className="mcf-office-context">
              <header><span><strong>{mode === "single" ? "ملف شركة واحدة" : "محفظة شركات العملاء"}</strong><small>{mode === "single" ? "مستندات وفريق وحالة مراجعة" : "تبديل، تعيينات، صلاحيات وعزل بيانات"}</small></span><em>بيانات عرض</em></header>
              <div>{summary.map(([label, value]) => <article key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
            </div>
            <div className="mcf-office-capabilities">{items.map(([title, status, ready]) => <article className={ready ? "is-ready" : ""} key={title}><span>{ready ? <CheckCircle2 /> : <Gauge />}</span><strong>{title}</strong><small>{status}</small></article>)}</div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Industries() {
  const [active, setActive] = useState<IndustryId>("trade");
  const cards = useRef<HTMLDivElement>(null);
  const shift = (direction: -1 | 1) => {
    const index = industries.findIndex(industry => industry.id === active);
    const next = industries[(index + direction + industries.length) % industries.length].id;
    setActive(next);
    cards.current?.querySelector(`[data-industry="${next}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  };
  return <section id="industries" className="mcf-section mcf-industries" aria-labelledby="mcf-industries-title"><div className="mcf-shell"><div className="mcf-section-heading"><h2 id="mcf-industries-title">أمثلة من قطاعات مختلفة</h2></div><div className="mcf-industry-stage"><button className="mcf-industry-arrow is-right" type="button" aria-label="القطاع السابق" onClick={() => shift(-1)}><ChevronRight /></button><div className="mcf-industry-grid" role="group" aria-label="أمثلة القطاعات" ref={cards}>{industries.map(({ id, label, icon: Icon, image, copy }) => <button type="button" key={id} data-industry={id} className={active === id ? "is-active" : ""} onClick={() => setActive(id)} aria-pressed={active === id}><Image src={image} alt="" fill sizes="(max-width: 700px) 74vw, 20vw" /><span><Icon /><strong>{label}</strong><small>{copy}</small></span></button>)}</div><button className="mcf-industry-arrow is-left" type="button" aria-label="القطاع التالي" onClick={() => shift(1)}><ChevronLeft /></button></div></div></section>;
}

function Roles() {
  return <section id="roles" className="mcf-section mcf-roles" aria-labelledby="mcf-roles-title"><div className="mcf-shell"><div className="mcf-section-heading"><h2 id="mcf-roles-title">حل متكامل لكل فريق داخل شركتك</h2></div><div className="mcf-role-grid">{roles.map(({ image, title, icon: Icon, points }) => <article key={title}><div className="mcf-role-image"><Image src={image} alt={`مشهد توضيحي لدور ${title}`} fill sizes="(max-width: 700px) 100vw, 16vw" /></div><div><span className="mcf-role-title"><Icon /><strong>{title}</strong></span><ul>{points.map(point => <li key={point}><Check />{point}</li>)}</ul></div></article>)}</div></div></section>;
}

function Benefits() {
  return <section className="mcf-section mcf-benefits" aria-labelledby="mcf-benefits-title"><div className="mcf-shell"><div className="mcf-section-heading"><h2 id="mcf-benefits-title">لماذا Money Coder؟</h2></div><div className="mcf-benefit-layout"><div className="mcf-benefit-cards"><article><Zap /><strong>ملف شركة موحّد</strong><p>بيانات الشركة وإعداداتها وفريقها في مساحة واحدة.</p></article><article><Network /><strong>تفويضات قابلة للإدارة</strong><p>توافق الشركة على وصول المكتب وتستطيع إلغاء التفويض.</p></article><article><Sparkles /><strong>تجربة محاسبية</strong><p>استكشف القيود والتقارير والرقابة بأمثلة افتراضية.</p></article><article><ShieldCheck /><strong>صلاحيات محددة</strong><p>يختلف الوصول حسب العضوية والدور والتفويض.</p></article></div><div className="mcf-benefit-visual"><Image src="/landing/financial-twin-benefits-tablet-v1.png" alt="جهاز لوحي يعرض مثالًا للتحليل المالي في Money Coder" width={1774} height={887} sizes="(max-width: 820px) 100vw, 48vw" /></div></div><div className="mcf-use-cases"><div className="mcf-sector-examples"><div className="mcf-proof-heading"><strong>استخدامات لمساحة العمل</strong><span>أمثلة حسب القطاع</span></div>{sectorExamples.map(({ icon: Icon, label, use }) => <article key={label}><Icon aria-hidden="true" /><span><strong>{label}</strong><small>{use}</small></span></article>)}</div><article className="mcf-scenario"><div className="mcf-scenario-copy"><BookOpenCheck aria-hidden="true" /><p>توافق الشركة على التفويض، ثم يوزّع المكتب صلاحيات العمل على فريقه.</p><small>مثال لمسار تفويض مكتب المحاسبة</small></div><div className="mcf-scenario-avatar"><Image src="/landing/role-owner-v5.webp" alt="" fill sizes="72px" /></div></article></div></div></section>;
}

function FinalCta() {
  return <section id="final-cta" className="mcf-final" aria-labelledby="mcf-final-title"><div className="mcf-shell mcf-final-grid"><div className="mcf-final-visual"><Image src="/landing/financial-twin-cta-devices-v1.png" alt="حاسوب وهاتف واقعيان يعرضان لوحة Money Coder" width={2172} height={724} sizes="(max-width: 820px) 100vw, 57vw" /></div><div><h2 id="mcf-final-title">ابدأ الآن وجرّب المنصة بنفسك</h2><p>استكشف رحلة المنتج ببيانات افتراضية، دون تسجيل أو اتصال ببيانات الإنتاج.</p><ul><li><Check /> ثلاث شركات افتراضية</li><li><Check /> مراجعة وقيود وتقارير مترابطة</li><li><Check /> إعادة فورية لنقطة البداية</li></ul><Link className="mcf-button mcf-button-gold mcf-button-xl" href="/demo">فتح العرض التفاعلي<ArrowLeft /></Link></div></div></section>;
}

function Footer({ signedIn }: { signedIn: boolean }) {
  return <footer className="mcf-footer"><div className="mcf-shell mcf-footer-grid"><div className="mcf-footer-brand"><Brand /><p>مساحات عمل للشركات ومكاتب المحاسبة، وعرض تفاعلي للمحاسبة وFinancial Twin وGuardian.</p></div><nav aria-label="روابط المنتج"><strong>المنتج</strong><a href="#financial-twin">Financial Twin وGuardian</a><a href="#offices">مكاتب المحاسبة</a><a href="#mobile-reporting">معاينة تقارير الهاتف</a></nav><nav aria-label="روابط الموارد"><strong>الموارد</strong><a href="#workflow">رحلة المستند</a><a href="#security">الأمان والتفويضات</a><Link href="/demo">العرض التفاعلي</Link></nav><nav aria-label="روابط الحساب"><strong>الحساب</strong><Link href={signedIn ? "/dashboard" : "/auth/register"}>{signedIn ? "لوحة التحكم" : "إنشاء حساب"}</Link>{!signedIn && <Link href="/auth/login">تسجيل الدخول</Link>}<a href="#plans">مسارات البداية</a></nav><nav className="mcf-footer-social" aria-label="مساعدة"><strong>المساعدة</strong><a href="#faq">الأسئلة الشائعة</a>{!signedIn && <Link href="/auth/forgot-password">استعادة كلمة المرور</Link>}</nav></div><div className="mcf-shell mcf-footer-bottom"><span>© 2026 Money Coder. جميع الحقوق محفوظة.</span><span>Commercial Accounting</span></div></footer>;
}

export function FinalLanding({ signedIn }: { signedIn: boolean }) {
  return <div className="mcf" dir="rtl"><a href="#main-content" className="mcf-skip-link">تجاوز إلى المحتوى</a><Header signedIn={signedIn} /><main id="main-content" tabIndex={-1}><Hero signedIn={signedIn} /><FinancialTwinShowcase /><Offices /><DocumentJourney /><MobileReportingShowcase /><Industries /><Roles /><Benefits /><SecurityApprovals /><StartPaths signedIn={signedIn} /><ProductFaq /><FinalCta /></main><Footer signedIn={signedIn} /></div>;
}
