import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, Building2, ChartNoAxesCombined, ChevronDown, ClipboardCheck, FolderLock, Landmark, LayoutGrid, ShieldCheck, UserRoundCheck, UsersRound } from "lucide-react";
import { demoReportHref, demoTourHref } from "@/components/product/demo-entrypoints";
import { Brand, GuardianShowcase, Industries, LandingMotion, Navigation, OfficePreview, Workflow } from "./interactive";
import { HeroDashboard, ReportingShowcase } from "./reporting";
import "./premium-landing.css";

function Hero() {
  return <section id="top" className="mc2-hero" aria-labelledby="mc2-title">
    <div className="mc2-shell mc2-hero-grid">
      <div className="mc2-hero-copy">
        <span className="mc2-kicker">للشركات ومكاتب المحاسبة</span>
        <h1 id="mc2-title"><span>نظام محاسبي ذكي</span> <span>ينظّم أعمالك من البداية للنهاية</span></h1>
        <p className="mc2-hero-lead">من تسجيل العمليات اليومية إلى التقارير المالية والتحليل واتخاذ القرار.</p>
        <p>نظّم ملفات الكيانات، وحدّد مسؤوليات الفريق، وأدر تفويض المكتب من مساحة عمل واحدة. استكشف الدورة المحاسبية كاملة ببيانات افتراضية.</p>
        <div className="mc2-actions">
          <a className="mc2-btn mc2-btn-gold" href="#request-demo">اطلب عرضًا توضيحيًا</a>
          <Link className="mc2-btn mc2-btn-outline" href={demoTourHref()} prefetch={false}>شاهد تجربة المنتج</Link>
        </div>
      </div>
      <HeroDashboard />
    </div>
  </section>;
}

const availability = [
  { icon: Building2, title: "ضمن مساحة العمل", text: "ملفات الشركات والمكاتب، الحسابات البنكية التعريفية، الأدوار والتفويضات." },
  { icon: ChartNoAxesCombined, title: "عرض تجريبي", text: "القيود والتقارير وFinancial Twin وGuardian ببيانات افتراضية." },
  { icon: FolderLock, title: "بانتظار اعتماد التخزين", text: "رفع مستندات العملاء بعد اعتماد التخزين الخاص وفحص الملفات." },
] as const;

function Product() {
  return <section id="product" className="mc2-product" aria-labelledby="mc2-product-title">
    <div className="mc2-shell mc2-product-inner">
      <h2 id="mc2-product-title">ما الذي يمكنك استخدامه اليوم؟</h2>
      <div className="mc2-product-grid">
        {availability.map(({ icon: Icon, title, text }) => <div key={title}><Icon /><div><h3>{title}</h3><p>{text}</p></div></div>)}
      </div>
    </div>
  </section>;
}

const companyItems = [
  { icon: Building2, name: "ملف الشركة", meta: "بيانات الكيان والإعدادات" },
  { icon: UsersRound, name: "الفريق", meta: "عضويات وصلاحيات بحسب الدور" },
  { icon: Landmark, name: "الحسابات البنكية", meta: "بيانات الحساب التعريفية" },
] as const;

type LandingAccess = { signedIn: boolean; preview?: boolean };

function Audience({ signedIn, preview }: LandingAccess) {
  const workspace = signedIn ? "/dashboard" : "/auth/register";
  return <section id="audience" className="mc2-section mc2-audience" aria-labelledby="mc2-audience-title">
    <div className="mc2-shell">
      <div className="mc2-heading" data-reveal><span className="mc2-kicker">لمن يناسب</span><h2 id="mc2-audience-title">مساحة لكل طرف في العمل المحاسبي.</h2></div>
      <div className="mc2-audience-grid" data-reveal>
        <article className="mc2-audience-card">
          <div className="mc2-audience-image mc2-company-image"><Image src="/landing/global-office-v10.webp" alt="مساحة عمل مكتبية، مشهد توضيحي" fill sizes="(max-width: 760px) 100vw, 46vw" /></div>
          <div className="mc2-audience-body">
            <span className="mc2-kicker"><Building2 /> الشركات</span><h3>ملف شركتك وفريقك في مكان واحد.</h3>
            <p>اجمع إعدادات الشركة وبيانات الحسابات البنكية، وحدّد دور كل عضو. استكشف القوائم ومؤشرات الأداء في العرض التجريبي.</p>
            <ul className="mc2-company-list">{companyItems.map(({ icon: Icon, name, meta }) => <li key={name}><Icon /><span><strong>{name}</strong><small>{meta}</small></span></li>)}</ul>
            {preview
              ? <Link className="mc2-text-link" href={demoReportHref("income")} prefetch={false}>استكشف تقارير الشركة في العرض</Link>
              : <Link className="mc2-text-link" href={workspace}>{signedIn ? "افتح مساحة العمل" : "ابدأ إعداد شركة"}</Link>}
          </div>
        </article>
        <article id="offices" className="mc2-audience-card">
          <div className="mc2-audience-image mc2-office-image"><Image src="/landing/accounting-office-team-v1.png" alt="فريق محاسبة يراجع التقارير، مشهد توضيحي" fill sizes="(max-width: 760px) 100vw, 46vw" /></div>
          <div className="mc2-audience-body">
            <span className="mc2-kicker"><Landmark /> مكاتب المحاسبة</span><h3>أدر عدة شركات بتفويض واضح.</h3>
            <p>توافق الشركة على تفويض المكتب، ثم يعيّن المكتب الموظفين ضمن نطاقه. يمكن معاينة مسار المراجعة باستخدام بيانات العرض.</p>
            <OfficePreview />
            {preview
              ? <Link className="mc2-text-link" href={demoTourHref("guardian")} prefetch={false}>استكشف مراجعة الأدلة في العرض</Link>
              : <Link className="mc2-text-link" href={workspace}>{signedIn ? "افتح مساحة العمل" : "ابدأ إعداد مكتب محاسبة"}</Link>}
          </div>
        </article>
      </div>
    </div>
  </section>;
}

const values = [
  { icon: LayoutGrid, title: "أعمال إدارية أقل تكرارًا", text: "اجمع بيانات الكيان والفريق في ملف واحد يمكن الرجوع إليه." },
  { icon: UserRoundCheck, title: "مسؤوليات واضحة", text: "اضبط الوصول وفق العضوية والدور والتفويض." },
  { icon: ClipboardCheck, title: "مراجعة يمكن تتبعها", text: "يُسجّل النظام أحداث الدعوات والتفويضات. ويوضح العرض مراحل الاعتماد." },
  { icon: ChartNoAxesCombined, title: "قراءة تساعد على القرار", text: "استكشف أثر القيد على الأستاذ والقوائم في دورة مالية تجريبية." },
] as const;

function ValueAndTrust() {
  return <section id="benefits" className="mc2-section mc2-value" aria-labelledby="mc2-value-title">
    <div className="mc2-shell mc2-value-grid" data-reveal>
      <div className="mc2-heading"><span className="mc2-kicker">قيمة العمل</span><h2 id="mc2-value-title">لماذا تعتمد الشركات ومكاتب المحاسبة على Money Coder؟</h2>
        <p>ملف منظم، وصول مضبوط، ومسار مراجعة يمكن شرحه للفريق.</p>
        <div id="security" className="mc2-trust"><ShieldCheck /><div><strong>وصول بنطاق الشركة</strong><p>تُفحص العضوية أو صلاحية التفويض قبل الوصول إلى الموارد المحمية.</p></div></div>
      </div>
      <div className="mc2-value-items">{values.map(({ icon: Icon, title, text }) => <article key={title}><Icon /><div><h3>{title}</h3><p>{text}</p></div></article>)}</div>
    </div>
  </section>;
}

const faq = [
  ["ما الفرق بين مساحة العمل والعرض؟", "تدير مساحة العمل ملفات الكيانات والعضويات والتفويضات وبيانات الحسابات البنكية. القيود والتقارير وGuardian تُعرض ببيانات افتراضية."],
  ["كيف يصل مكتب المحاسبة إلى شركة عميلة؟", "توافق الشركة على تفويض المكتب، ثم يُسند المكتب العمل إلى الموظفين داخل حدود التفويض. يمكن للشركة إلغاء التفويض."],
  ["متى يمكن رفع مستندات العملاء؟", "يتطلب رفع الملفات الحقيقية اعتماد التخزين الخاص وفحص الملفات. استخدم العينات الافتراضية لتجربة المسار الآن."],
  ["هل أحتاج حسابًا لتجربة المنتج؟", "يمكنك فتح العرض التفاعلي من هذه الصفحة. إنشاء حساب منفصل متاح إذا أردت استخدام مساحات العمل."],
] as const;

function Resources({ signedIn, preview }: LandingAccess) {
  return <section id="resources" className="mc2-section mc2-resources" aria-labelledby="mc2-resources-title">
    <div className="mc2-shell mc2-resources-grid" data-reveal>
      <div className="mc2-heading"><span className="mc2-kicker">الموارد</span><h2 id="mc2-resources-title">أسئلة قبل البدء.</h2>
        <p>تعرّف على الوظائف المتاحة وكيف يعمل التعاون بين الشركة ومكتب المحاسبة.</p>
        {!signedIn && !preview && <Link className="mc2-text-link" href="/auth/forgot-password" prefetch={false}>استعادة كلمة المرور</Link>}
      </div>
      <div className="mc2-faq">{faq.map(([question, answer], index) => <details key={question}><summary>{question}<ChevronDown aria-hidden="true" /></summary>
        <p>{preview && index === faq.length - 1 ? "تفتح الجولة والتقارير من رابط المعاينة المخصص لك، وتستخدم بيانات افتراضية فقط." : answer}</p></details>)}</div>
    </div>
  </section>;
}

function Conversion({ signedIn, preview }: LandingAccess) {
  return <section id="request-demo" className="mc2-conversion" aria-labelledby="mc2-conversion-title">
    <div className="mc2-shell mc2-conversion-inner" data-reveal>
      <div><span className="mc2-kicker"><BadgeCheck /> تجربة المنتج</span><h2 id="mc2-conversion-title">ابدأ بتنظيم أعمالك المالية بصورة أوضح.</h2>
        <p>{preview ? "اتبع جولة من خمس دقائق عبر القيود والتقارير والرقابة ببيانات افتراضية." : "اتبع جولة من خمس دقائق عبر القيود والتقارير والرقابة ببيانات افتراضية، أو ابدأ إعداد مساحة العمل."}</p></div>
      <div className="mc2-conversion-actions">
        <Link className="mc2-btn mc2-btn-gold" href={demoTourHref()} prefetch={false}>افتح العرض التفاعلي</Link>
        {preview ? <a className="mc2-btn mc2-btn-outline" href="#reports">استكشف معرض التقارير</a>
          : <Link className="mc2-btn mc2-btn-outline" href={signedIn ? "/dashboard" : "/auth/register"}>{signedIn ? "افتح مساحة العمل" : "إنشاء حساب"}</Link>}
        <p>العروض المجدولة تحتاج قناة تواصل معتمدة. العرض التفاعلي متاح الآن.</p>
      </div>
    </div>
  </section>;
}

function Footer({ signedIn, preview }: LandingAccess) {
  return <footer className="mc2-footer">
    <div className="mc2-shell">
      <div className="mc2-footer-grid">
        <div><Brand /><p>مساحات عمل للشركات ومكاتب المحاسبة.</p></div>
        <nav aria-label="روابط المنتج"><strong>المنتج</strong><a href="#reports">التقارير</a><a href="#guardian">Guardian</a><a href="#audience">الشركات والمكاتب</a></nav>
        <nav aria-label="روابط الموارد"><strong>الموارد</strong><a href="#workflow">دورة العمل</a><a href="#resources">الأسئلة الشائعة</a><a href="#security">الصلاحيات والتفويضات</a></nav>
        <nav aria-label={preview ? "روابط العرض" : "روابط الحساب"}><strong>{preview ? "المعاينة" : "الحساب"}</strong>
          {preview ? <Link href={demoTourHref()} prefetch={false}>الجولة الموجّهة</Link>
            : <Link href={signedIn ? "/dashboard" : "/auth/login"}>{signedIn ? "مساحة العمل" : "تسجيل الدخول"}</Link>}
          <Link href="/demo" prefetch={false}>العرض التفاعلي</Link>
        </nav>
      </div>
      <div className="mc2-footer-end">© 2026 Money Coder</div>
    </div>
  </footer>;
}

export function PremiumLanding({ signedIn, preview = false }: LandingAccess) {
  const account = preview ? undefined : { href: signedIn ? "/dashboard" : "/auth/login", label: signedIn ? "مساحة العمل" : "تسجيل الدخول" };
  return <div className="mc2" dir="rtl">
    <a className="mc2-skip" href="#main-content">تجاوز إلى المحتوى</a>
    <Navigation account={account} />
    <LandingMotion />
    <main id="main-content" tabIndex={-1}>
      <Hero />
      <Product />
      <ReportingShowcase />
      <Workflow />
      <GuardianShowcase />
      <Audience signedIn={signedIn} preview={preview} />
      <Industries />
      <ValueAndTrust />
      <Resources signedIn={signedIn} preview={preview} />
      <Conversion signedIn={signedIn} preview={preview} />
    </main>
    <Footer signedIn={signedIn} preview={preview} />
  </div>;
}
