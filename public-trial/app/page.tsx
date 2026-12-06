import type { Metadata } from "next";
import type { ReactNode } from "react";
import Image from "next/image";
import { ArrowUpLeft, ChartNoAxesCombined, Check, CheckCircle2, ClipboardCheck, Code2, Coins, Database, GitBranch,
  Layers, LockKeyhole, UsersRound } from "lucide-react";
import { Brand } from "@/components/public-trial/brand";
import { buildConnectedWorkflow, buildCostingExample } from "./connected/data";
import { ConnectedHero, LaptopFrame } from "./connected/hero";
import { CostingDemo, LandingHeader, ProductPreview, ProductShowcase, ReportCenter } from "./connected/explore";
import { faq, guardianSteps, importSteps, modules, navigation, sectors } from "./connected/content";
import { previewAssets } from "./connected/preview-assets";
import "./connected/landing.css";

export const metadata: Metadata = {
  title: "Money Coder V7 | من العملية التجارية إلى التقارير المالية",
  description: "جرّب المشتريات والمبيعات والمخزون والتكاليف والقيود والتقارير المالية ببيانات افتراضية تُحفظ في المتصفح.",
};

function Heading({ id, title, text }: { id: string; title: string; text?: string }) {
  return <header className="v6-section-heading"><h2 id={id}>{title}</h2>{text && <p>{text}</p>}</header>;
}

function TrialLink({ children, href }: { children: ReactNode; href: string }) {
  return <a className="v6-inline" href={href}>{children}<ArrowUpLeft aria-hidden="true"/></a>;
}

const audiences = [
  ["الشركات التجارية", "إدارة البيع والشراء ومتابعة المخزون والتكاليف."],
  ["الشركات المتوسطة", "تقارير تفصيلية ورقابة مالية تساعد على المراجعة."],
  ["مكاتب المحاسبة", "تبديل الدفاتر ومتابعة مراجعة القيود لكل شركة."],
] as const;

const stats = [
  [Code2, "211", "اختبارًا عامًا ناجحًا"], [Database, "39", "اختبار PostgreSQL ناجحًا"],
  [ClipboardCheck, "100", "بند فاتورة في اختبار محلي"], [Layers, "10,000", "سجل منتج في اختبار محلي"],
  [ChartNoAxesCombined, "100,000", "سطر أستاذ في اختبار محلي"], [LockKeyhole, "0", "وظائف خادم في العرض"],
] as const;

export default function Landing() {
  const frames = buildConnectedWorkflow();
  const examples = { average: buildCostingExample("average"), fifo: buildCostingExample("fifo") };
  return <main className="v6-landing" id="top">
    <a className="v6-skip" href="#about">انتقل إلى المحتوى</a>
    <LandingHeader/>
    <ConnectedHero frames={frames}/>
    <nav className="v6-wrap v6-module-strip" aria-label="الوحدات المحاسبية">
      {modules.map(({ icon: Icon, id, title, summary }) => <a href={"#" + id} key={id}>
        <Icon aria-hidden="true"/><strong>{title}</strong><span>{summary}</span>
      </a>)}
    </nav>

    <section className="v6-section v6-wrap" id="advantages" aria-labelledby="advantages-title">
      <div className="v6-audience">
        <div>
          <Heading id="advantages-title" title="مناسب لطبيعة عملك"/>
          <div className="v6-audience-cards">{audiences.map(([title, text], index) => {
            const Icon = [Coins, ChartNoAxesCombined, UsersRound][index];
            return <article key={title}><Icon aria-hidden="true"/><h3>{title}</h3><p>{text}</p></article>;
          })}</div>
        </div>
        <article className="v6-why">
          <span className="v6-mark"><ChartNoAxesCombined aria-hidden="true"/></span>
          <h2>لماذا Money Coder؟</h2>
          <ul className="v6-checklist">{["دورة عمل تجارية ومحاسبية مترابطة", "تقرير يرجع إلى القيد والمستند", "رقابة محاسبية قبل الترحيل", "وضع مبسط وآخر احترافي"].map(line =>
            <li key={line}><Check aria-hidden="true"/>{line}</li>)}</ul>
          <TrialLink href="/trial#professional">افتح الوضع الاحترافي</TrialLink>
        </article>
      </div>
    </section>

    <section className="v6-section v6-tinted" id="tour" aria-labelledby="tour-title">
      <div className="v6-wrap">
        <Heading id="tour-title" title="لقطات من مساحة العمل" text="اختر الوحدة لعرض شاشة فعلية من التجربة العامة، ثم افتحها بنفسك."/>
        <ProductShowcase/>
      </div>
    </section>

    <section className="v6-section v6-wrap" id="impact" aria-labelledby="impact-title">
      <Heading id="impact-title" title="عملية واحدة.. وتأثيرها في كل حساباتك"
        text="نفس عمليات الشراء والبيع، وطريقتان للتقييم. شاهد كيف تتغير التكلفة والمخزون والقيد والربح."/>
      <CostingDemo examples={examples}/>
    </section>

    <section className="v6-section v6-tinted" id="modules" aria-labelledby="modules-title">
      <div className="v6-wrap">
        <Heading id="modules-title" title="الوحدات الرئيسية بالتفصيل"/>
        <div className="v6-module-details">{modules.slice(0, 4).map((module, index) => {
          if (!("points" in module)) return null;
          const Icon = module.icon;
          return <article key={module.id} id={module.id} className={"v6-split v6-feature" + (index % 2 ? " v6-flip" : "")}>
            <div className="v6-feature-copy">
              <span className="v6-mark"><Icon aria-hidden="true"/></span>
              <h3>{module.title}</h3><p>{module.description}</p>
              <ul className="v6-checklist">{module.points.map(point => <li key={point}><CheckCircle2 aria-hidden="true"/>{point}</li>)}</ul>
              <TrialLink href={module.route}>{module.id === "purchasing" ? "جرّب أوامر الشراء والبيع" : "جرّب " + module.title}</TrialLink>
            </div>
            <ProductPreview name={module.image} alt={"لقطة فعلية من " + module.title + " ببيانات افتراضية"}/>
          </article>;
        })}</div>
      </div>
    </section>

    <section className="v6-section v6-wrap" id="excel" aria-labelledby="excel-title">
      <Heading id="excel-title" title="من Excel إلى نظام محاسبي مترابط"
        text="اربط أعمدتك بقالب واضح، وافحص الصفوف والأرصدة قبل تحضير دفعة سليمة للمراجعة."/>
      <ol className="v6-pipeline" aria-label="مراحل ترحيل Excel">{importSteps.map(([Icon, label]) => <li key={label}>
        <Icon aria-hidden="true"/><span>{label}</span>
      </li>)}</ol>
      <div className="v6-split v6-feature">
        <div className="v6-feature-copy">
          <h3>تحقق من البيانات قبل حفظها</h3>
          <ul className="v6-checklist">{["دليل الحسابات والعملاء والموردون", "المنتجات والمستودعات والمخزون الافتتاحي",
            "أرصدة افتتاحية وقيود تاريخية مؤهلة", "كشف التكرار وتحديد الصفوف التي تحتاج تصحيحًا"].map(line => <li key={line}><Check aria-hidden="true"/>{line}</li>)}</ul>
          <p className="v6-note"><LockKeyhole aria-hidden="true"/>تُقرأ الملفات الافتراضية داخل المتصفح وتبقى بيانات التجربة على هذا الجهاز.</p>
          <TrialLink href="/trial#bridge">افتح قوالب Excel في التجربة</TrialLink>
        </div>
        <ProductPreview name="excel" alt="لقطة فعلية من مطابقة الأعمدة والتحقق داخل Excel Bridge"/>
      </div>
    </section>

    <section className="v6-section v6-tinted" id="office" aria-labelledby="office-title">
      <div className="v6-wrap">
        <Heading id="office-title" title="مركز متابعة لمكتب المحاسبة"
          text="راجع دفاتر الشركات حسب التفويض، وتابع ما يحتاج موافقة أو تصحيحًا من الفريق."/>
        <div className="v6-split v6-office">
          <div className="v6-feature-copy">
            <span className="v6-kicker">Pilot مختبَر محليًا · بيانات افتراضية</span>
            <div className="v6-office-map" aria-label="ثلاث شركات افتراضية مرتبطة بمكتب واحد">
              <strong><UsersRound aria-hidden="true"/>مكتب المحاسبة</strong>
              <div>{["شركة النور", "شركة المدار", "شركة الساحل"].map(company => <span key={company}>{company}</span>)}</div>
            </div>
            <ul className="v6-checklist">{["مراجعة وتعيينات خاصة بكل شركة", "مهام مراجعة وطلبات تصحيح", "تسوية المخزون ومتابعة ملاحظات Guardian"].map(line =>
              <li key={line}><Check aria-hidden="true"/>{line}</li>)}</ul>
            <p>تتطلب تعيينات الموظفين وتفويض الوصول نسخة Pilot. في العرض العام تقدر تبدّل بين دفاتر خيالية وتراجع القيود.</p>
            <TrialLink href="/trial#review">جرّب قائمة مراجعة القيود</TrialLink>
            <TrialLink href="/trial#office">جرّب محاكاة مكتب المحاسبة</TrialLink>
          </div>
          <ProductPreview name="pilot-office" alt="لقطة فعلية من مركز مكتب المحاسبة في Pilot ببيانات اختبار محلية" portrait/>
        </div>
      </div>
    </section>

    <section className="v6-section v6-wrap" id="guardian" aria-labelledby="guardian-title">
      <Heading id="guardian-title" title="Guardian وFinancial Twin" text="ابدأ من المعاملة وتتبع أثرها إلى التقرير، ثم افحص الدليل واتخذ قرار المراجعة."/>
      <ol className="v6-pipeline" aria-label="ترابط المعاملة والرقابة">{guardianSteps.map(([Icon, label]) => <li key={label}>
        <Icon aria-hidden="true"/><span>{label}</span>
      </li>)}</ol>
      <div className="v6-split v6-feature">
        <div className="v6-feature-copy">
          <h3>من الملاحظة إلى الدليل</h3>
          <ul className="v6-checklist">{["توازن القيود وكشف التكرار", "مطابقة المخزون مع الأستاذ وفروق المقاصة", "استلامات وتسليمات غير مفوترة", "دليل الملاحظة وإجراء مراجعة مقترح"].map(line =>
            <li key={line}><Check aria-hidden="true"/>{line}</li>)}</ul>
          <p>القواعد المحاسبية تفحص الدفتر. وكلاء الذكاء الاصطناعي محاكاة في العرض المستقل، والاعتماد والتصحيح قرار بشري.</p>
          <TrialLink href="/trial#guardian">افتح ضوابط Guardian</TrialLink>
        </div>
        <ProductPreview name="guardian" alt="ملاحظة Guardian حقيقية من دفتر العرض الافتراضي"/>
      </div>
    </section>

    <section className="v6-section v6-tinted" id="reports" aria-labelledby="reports-title">
      <div className="v6-wrap">
        <Heading id="reports-title" title="مركز التقارير المالية"
          text="اعرض تقريرًا واحدًا من نفس سيناريو المخزون، وابحث داخل الصفوف أو افتح التقرير الكامل للتصفية والتصدير."/>
        <ReportCenter examples={examples}/>
      </div>
    </section>
    <section className="v6-section v6-wrap" id="advanced-finance" aria-labelledby="advanced-finance-title">
      <Heading id="advanced-finance-title" title="الإدارة المالية المتقدمة V7"
        text="جرّب إهلاك الأصول وتحليل المصروفات وتسوية البنك على بيانات اصطناعية. كل قيد مقترح يمر بالمراجعة قبل الترحيل."/>
      <div className="v6-actions">
        <TrialLink href="/trial#assets">الأصول الثابتة والإهلاك</TrialLink>
        <TrialLink href="/trial#centers">مراكز التكلفة</TrialLink>
        <TrialLink href="/trial#branches">محاسبة الفروع</TrialLink>
        <TrialLink href="/trial#banking">التسوية البنكية</TrialLink>
        <TrialLink href="/trial#advanced-guardian">Guardian Advanced</TrialLink>
        <TrialLink href="/trial#financial-close">الإقفال والتخطيط المالي</TrialLink>
        <TrialLink href="/trial#cash-flow">قائمة التدفقات النقدية</TrialLink>
      </div>
    </section>

    <section className="v6-section v6-wrap" id="sectors" aria-labelledby="sectors-title">
      <Heading id="sectors-title" title="مناسب لمختلف القطاعات"/>
      <div className="v6-sectors">{sectors.map(({ icon: Icon, title, text, image, path }) => <article key={title}>
        <Image src={"/landing/orange-sector-" + image + ".webp"} alt="" width={840} height={450} sizes="(max-width: 780px) 48vw, 20vw" unoptimized/>
        <div><Icon aria-hidden="true"/><h3>{title}</h3><p>{text}</p><TrialLink href={path}>استكشف المسار</TrialLink></div>
      </article>)}</div>
    </section>

    <section className="v6-reliability" aria-labelledby="evidence-title">
      <div className="v6-wrap">
        <Heading id="evidence-title" title="نتائج التحقق الفني" text="قياسات الإصدار V5.2+ على بيانات افتراضية وبيئة اختبار معزولة."/>
        <ul>{stats.map(([Icon, value, label]) => <li key={label}><Icon aria-hidden="true"/><strong><bdi>{value}</bdi></strong><span>{label}</span></li>)}</ul>
      </div>
    </section>

    <section className="v6-section v6-wrap v6-faq" id="questions" aria-labelledby="faq-title">
      <Heading id="faq-title" title="أسئلة قبل بدء التجربة"/>
      <div>{faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
    </section>

    <section className="v6-cta" aria-labelledby="cta-title">
      <div className="v6-wrap v6-cta-content">
        <div><h2 id="cta-title">اكتشف <bdi>Money Coder</bdi> الآن</h2>
          <p>جرّب دورة العمل المحاسبية والتجارية باستخدام بيانات افتراضية جاهزة.</p>
          <a className="v6-btn v6-primary" href="/trial">ابدأ التجربة مجانًا <ArrowUpLeft aria-hidden="true"/></a></div>
        <LaptopFrame className="v6-cta-laptop">
          <Image src="/connected/dashboard.webp" alt="واجهة لوحة المعلومات في Money Coder" {...previewAssets.dashboard} unoptimized/>
        </LaptopFrame>
      </div>
    </section>

    <footer className="v6-footer">
      <div className="v6-wrap">
        <div><a href="#top" className="v6-brand-link"><Brand subtitle="Commercial Accounting"/></a>
          <p>تجربة عامة للبيانات الافتراضية فقط. البيانات تبقى محليًا في متصفحك.</p></div>
        <nav aria-label="تنقل آخر الصفحة">{navigation.slice(1).map(([label, href]) => <a href={href} key={href}>{label}</a>)}
          <a href="#questions">الأسئلة الشائعة</a></nav>
        <a className="v6-inline" href="/trial"><GitBranch aria-hidden="true"/>مساحة العمل التجريبية</a>
      </div>
    </footer>
  </main>;
}
