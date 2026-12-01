import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, BookOpen, ChartColumnIncreasing, CirclePlay, Database, FileText, Info, Layers3, MonitorCheck, Scale, ShieldCheck, SquarePen, UserRound, UsersRound, Zap } from "lucide-react";
import { demoReportHref, demoTourHref } from "@/components/product/demo-entrypoints";
import { BrandMark, DashboardScreen, LayeredScreens } from "./financial-visuals";
import { LandingReveal, MobileNavigation } from "./navigation";
import { ReportsCenter } from "./reports";
import "./landing.css";

const architecture = "/landing/light-v3-architecture.webp";
const navigation = [
  ["#top", "الرئيسية"], ["#product", "المنتج"], ["#reports", "التقارير"],
  ["#guardian", "Guardian"], ["#solutions", "الحلول"], ["#about", "عن Money Coder"],
] as const;

const heroValues = [
  [ChartColumnIncreasing, "إدارة مالية متكاملة"], [ShieldCheck, "Guardian للمراجعة والرقابة"],
  [Layers3, "Financial Twin"], [UsersRound, "مكاتب المحاسبة"],
] as const;

const highlights = [
  [Zap, "سرعة ومرونة", "في متابعة أعمالك"], [Layers3, "منصة متكاملة", "للمحاسبة والتقارير"],
  [ShieldCheck, "دقة وموثوقية", "في المراجعة والرقابة"], [UsersRound, "مناسبة للشركات", "ومكاتب المحاسبة"],
] as const;

const capabilities = [
  [MonitorCheck, "إدارة الشركات والمستخدمين", "#offices"], [UsersRound, "الدورة المحاسبية المتكاملة", "#workflow"],
  [ChartColumnIncreasing, "التقارير المالية التفاعلية", "#reports"], [ShieldCheck, "المراجعة والرقابة Guardian", demoTourHref("guardian")],
] as const;

const workflow = [
  [FileText, "المستندات", demoTourHref()], [Database, "التحقق من البيانات", "#twin"],
  [SquarePen, "القيود اليومية", demoTourHref("journal")], [BookOpen, "دفتر الأستاذ", demoTourHref("ledger")],
  [Scale, "ميزان المراجعة", demoTourHref("trial")], [ChartColumnIncreasing, "القوائم المالية", demoTourHref("statements")],
  [ShieldCheck, "Guardian", demoTourHref("guardian")],
] as const;

const footerGroups = [
  ["المنتج", [["نظرة عامة", "#product"], ["الدورة المحاسبية", "#workflow"], ["التقارير المالية", "#reports"]]],
  ["الحلول", [["الشركات التجارية", "#solutions"], ["مكاتب المحاسبة", "#offices"], ["Financial Twin", "#twin"]]],
  ["عن Money Coder", [["عن المنصة", "#top"], ["رقابة Guardian", "#guardian"], ["تجربة المنتج", demoTourHref()]]],
] as const;

function Brand() {
  return <a href="#top" className="mc3-brand" dir="ltr" aria-label="Money Coder — الرئيسية">
    <BrandMark /><span><strong>Money Coder<sup>®</sup></strong><small>COMMERCIAL ACCOUNTING</small></span>
  </a>;
}

function ProductLink({ children = "تجربة المنتج" }: { children?: string }) {
  return <Link className="mc3-button mc3-gold" href={demoTourHref()} prefetch={false}>{children}<ArrowLeft aria-hidden /></Link>;
}

type LandingAccess = { signedIn: boolean; preview?: boolean };

function Header({ signedIn, preview }: LandingAccess) {
  const actions = <>
    <Link className="mc3-button mc3-outline" href={preview ? "#preview-notice" : signedIn ? "/dashboard" : "/auth/login"} prefetch={false}>
      <UserRound aria-hidden />{signedIn ? "مساحة العمل" : "تسجيل الدخول"}
    </Link>
    <ProductLink />
  </>;
  return <header className="mc3-header" aria-label="رأس الصفحة">
    <div className="mc3-shell mc3-header-inner">
      <Brand />
      <nav className="mc3-desktop-nav" aria-label="القائمة الرئيسية">
        {navigation.map(([href, label], index) => <a key={href} href={href} aria-current={index === 0 ? "page" : undefined}>{label}</a>)}
      </nav>
      <div className="mc3-desktop-actions">{actions}</div>
      <MobileNavigation links={navigation} actions={actions} />
    </div>
  </header>;
}

function Hero() {
  return <section className="mc3-hero" aria-labelledby="mc3-title">
    <Image src={architecture} alt="" fill preload sizes="100vw" unoptimized className="mc3-hero-background" />
    <div className="mc3-shell mc3-hero-grid">
      <div className="mc3-hero-copy">
        <div className="mc3-kicker" dir="ltr" lang="en">Financial Operations Platform</div>
        <h1 id="mc3-title">منصة متكاملة لإدارة<br className="mc3-desktop-break" /> <span className="mc3-hero-title-tail">الأعمال <em>المالية والمحاسبية</em></span></h1>
        <p>نظّم حسابات شركتك، وراقب الأداء المالي، وراجع العمليات بثقة مع التقارير التفاعلية و <bdi lang="en" dir="ltr">Guardian</bdi> و <bdi lang="en" dir="ltr">Financial Twin</bdi>.</p>
        <div className="mc3-hero-actions">
          <a className="mc3-button mc3-gold" href="#product">استكشف المنصة <ArrowLeft aria-hidden /></a>
          <Link className="mc3-button mc3-outline" href={demoTourHref()} prefetch={false}><CirclePlay aria-hidden />شاهد الجولة</Link>
        </div>
        <ul className="mc3-hero-values">{heroValues.map(([Icon, label]) => <li key={label}><Icon aria-hidden /><span>{label}</span></li>)}</ul>
      </div>
      <figure className="mc3-hero-device" aria-label="معاينة لوحة المؤشرات المالية عبر بيانات افتراضية">
        <div className="mc3-laptop" aria-hidden="true"><div className="mc3-laptop-lid"><DashboardScreen /></div><div className="mc3-laptop-base" /></div>
      </figure>
    </div>
  </section>;
}

function Highlights() {
  return <ul className="mc3-highlights" aria-label="مزايا المنصة">{highlights.map(([Icon, title, detail]) =>
    <li key={title}><span className="mc3-highlight-icon"><Icon aria-hidden /></span><div><strong>{title}</strong><span>{detail}</span></div></li>)}</ul>;
}

function Solutions() {
  return <section className="mc3-solutions" id="solutions" aria-labelledby="mc3-solutions-title" data-reveal>
    <div className="mc3-solutions-copy" id="product">
      <h2 id="mc3-solutions-title" className="mc3-section-title">حلول عملية لإدارة مالية أكثر كفاءة</h2>
      <p>مجموعة أدوات متكاملة تغطي دورة العمل المالي، من تسجيل العمليات إلى التقارير والتحليل.</p>
      <div className="mc3-capabilities">{capabilities.map(([Icon, label, href]) => <Link key={label} href={href} prefetch={false}>
        <Icon aria-hidden /><strong>{label}</strong></Link>)}</div>
    </div>
    <LayeredScreens />
  </section>;
}

function Workflow() {
  return <section className="mc3-workflow" id="workflow" aria-labelledby="mc3-workflow-title" data-reveal>
    <h2 id="mc3-workflow-title" className="mc3-section-title">رحلة العمل المحاسبي في Money Coder</h2>
    <ol>{workflow.map(([Icon, label, href], index) => <li key={label} id={index === workflow.length - 1 ? "guardian" : undefined}>
      <Link href={href} prefetch={false}><Icon aria-hidden /><strong>{label}</strong></Link>
      {index < workflow.length - 1 && <ArrowLeft className="mc3-workflow-arrow" aria-hidden />}
    </li>)}</ol>
  </section>;
}

function Audiences() {
  return <div className="mc3-audiences" data-reveal>
    <article className="mc3-audience mc3-twin" id="twin">
      <div className="mc3-twin-art" aria-hidden="true"><i /><i /><i /><i /></div>
      <div className="mc3-audience-copy"><Layers3 aria-hidden /><h2 lang="en">Financial Twin</h2>
        <p>نظّم بياناتك المالية واربطها في صورة واحدة، وتابع التغيّرات من خلال المؤشرات والتقارير.</p>
        <Link href={demoReportHref("kpi")} prefetch={false} className="mc3-button mc3-outline">اعرف المزيد <ArrowLeft aria-hidden /></Link>
      </div>
    </article>
    <article className="mc3-audience mc3-office" id="offices">
      <div className="mc3-audience-copy"><UsersRound aria-hidden /><h2>مكاتب المحاسبة</h2>
        <p>أدر عدة شركات في مكان واحد، بصلاحيات واضحة وتنظيم يسهّل التعاون مع العملاء والمراجعين.</p>
        <Link href={demoTourHref("guardian")} prefetch={false} className="mc3-button mc3-outline">اعرف المزيد <ArrowLeft aria-hidden /></Link>
      </div>
    </article>
  </div>;
}

function Footer({ preview }: { preview?: boolean }) {
  return <footer className="mc3-footer" id="about">
    <div className="mc3-shell mc3-footer-grid">
      <div className="mc3-footer-brand"><Brand /><p>منصة لإدارة الأعمال المالية والمحاسبية.</p></div>
      {footerGroups.map(([heading, links]) => <nav key={heading} aria-label={heading}>
        <h2>{heading}</h2>{links.map(([label, href]) => <Link href={href} key={label} prefetch={false}>{label}</Link>)}
      </nav>)}
      <aside className="mc3-notice" id="preview-notice" tabIndex={-1}><Info aria-hidden />
        <p>البيانات المعروضة في التجربة افتراضية ولأغراض العرض فقط.{preview && <small>تسجيل دخول مساحة العمل غير متاح في المعاينة.</small>}</p>
      </aside>
    </div>
  </footer>;
}

export function LightPremiumLanding({ signedIn, preview }: LandingAccess) {
  return <div className="mc3" id="top" dir="rtl">
    <a href="#mc3-main" className="mc3-skip">تخطّ إلى المحتوى</a>
    <Header signedIn={signedIn} preview={preview} />
    <main id="mc3-main">
      <Hero />
      <div className="mc3-shell mc3-content">
        <Highlights /><Solutions /><ReportsCenter /><Workflow /><Audiences />
        <section className="mc3-cta" aria-labelledby="mc3-cta-title" data-reveal>
          <div><h2 id="mc3-cta-title">ابدأ تجربة Money Coder الآن</h2>
            <p>استكشف المنصة وشاهد كيف تنظّم أعمال شركتك المالية بكفاءة ووضوح.</p></div>
          <ProductLink />
        </section>
      </div>
    </main>
    <Footer preview={preview} /><LandingReveal />
  </div>;
}
