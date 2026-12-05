import Image from "next/image";
import { ArrowLeft, BookOpen, Building2, ChartNoAxesCombined, Check, ClipboardCheck, Compass, Database, FileText, Layers3, ListChecks, Play, ShieldCheck, Workflow, Zap } from "lucide-react";
import { Brand } from "@/components/public-trial/brand";
import { DevicePreview } from "@/components/public-trial/orange-devices";
import { OrangeNav } from "@/components/public-trial/orange-nav";
import { ReportShowcase } from "@/components/public-trial/orange-reports";
import { warning } from "@/components/public-trial/labels";
import { orangeExample } from "./orange-example";

const features=[
  [Layers3,"تحكم مالي واضح","نظّم عملياتك اليومية وقيودك وحساباتك في مساحة واحدة."],
  [ChartNoAxesCombined,"تقارير مالية احترافية","تابع نتيجة النشاط وارجع للحركات التي كوّنت كل رقم."],
  [Zap,"سهولة ووضوح","تجربة موجّهة لأصحاب الأعمال، وأدوات تفصيلية للمحاسبين."],
  [ShieldCheck,"تجربة ببيانات محلية","جرّب بأرقام افتراضية تُحفظ في المتصفح على جهازك."],
] as const;
const workflow=[
  [Building2,"إعداد الشركة","ابدأ بشركة تجريبية، واضبط دليل الحسابات وأرصدة البداية.","setup"],
  [ClipboardCheck,"تسجيل العمليات اليومية","اختار نوع العملية وراجع القيد الناتج.","operations"],
  [ListChecks,"مراجعة واعتماد القيود تجريبيًا","راجع الأطراف والمبالغ والتاريخ قبل الاعتماد.","review"],
  [ChartNoAxesCombined,"الترحيل وتحديث الحسابات","أكد الترحيل وشاهد الأرصدة وهي تتحدّث.","posting"],
  [FileText,"إصدار التقارير المالية","افتح الأستاذ وميزان المراجعة والقوائم المالية.","report-income"],
] as const;
const sectors=[
  ["retail","الشركات التجارية","سجّل المبيعات والتحصيلات والمشتريات المحاسبية العامة."],
  ["services","شركات الخدمات","تابع الإيرادات والمصروفات ونتيجة نشاط الخدمة."],
  ["manufacturing","الشركات الصناعية","جهّز الدفاتر العامة والأصول والمصروفات التشغيلية."],
  ["contracting","شركات المقاولات","نظّم حسابات الأطراف والمصروفات والالتزامات العامة."],
  ["restaurants","المطاعم والمقاهي","تابع حركة المبيعات اليومية والمصروفات النقدية."],
  ["offices","مكاتب المحاسبة","جرّب أكثر من شركة، وراجع القيود والقوائم لكل شركة."],
] as const;
const amount=new Intl.NumberFormat("en-EG",{minimumFractionDigits:2,maximumFractionDigits:2});

export default function Landing() {
  const example=orangeExample();
  return <main className="v3-landing" id="top">
    <OrangeNav/>
    <section className="v3-hero" aria-labelledby="v3-headline">
      <div className="v3-hero-inner v3-wrap">
        <div className="v3-hero-copy">
          <p className="v3-hero-label" lang="en">Money Coder Commercial Accounting</p>
          <h1 id="v3-headline"><span>حوّل نشاطك المالي اليومي إلى</span><em>تحكم مالي واضح وشامل</em></h1>
          <p>منصة محاسبية تساعدك على تنظيم معاملاتك اليومية وإدارة حساباتك وفهم نتائج أعمالك من خلال تقارير مالية تفاعلية وتجربة استخدام واضحة.</p>
          <div className="v3-hero-actions">
            <a className="v3-btn v3-btn-primary" href="/trial">ابدأ مجانًا الآن <ArrowLeft aria-hidden/></a>
            <a className="v3-btn v3-btn-outline" href="/trial#inventory">جرّب المخزون والتكاليف</a>
            <a className="v3-btn v3-btn-outline" href="#how"><Play aria-hidden/> شاهد كيف يعمل النظام</a>
          </div>
          <ul className="v3-hero-values"><li><Check aria-hidden/> تجربة مجانية بدون بطاقة</li><li><Check aria-hidden/> إعداد موجّه خطوة بخطوة</li><li><Check aria-hidden/> تقارير من القيود المرحّلة</li></ul>
        </div>
        <DevicePreview metrics={example.metrics} monthly={example.monthly}/>
      </div>
    </section>
    <section id="features" className="v3-feature-strip v3-wrap" aria-label="مزايا Money Coder">
      {features.map(([Icon,title,copy],index)=><article key={title} style={{"--v3-order":index} as React.CSSProperties}>
        <div className="v3-tile-icon"><Icon aria-hidden/></div><div><h2>{title}</h2><p>{copy}</p></div>
      </article>)}
    </section>
    <section id="how" className="v3-workflow v3-wrap" aria-labelledby="v3-flow-title" data-v3-reveal>
      <header className="v3-section-title"><h2 id="v3-flow-title">كيف يعمل <em>Money Coder</em>؟</h2><p>مسار محاسبي واضح، من تسجيل العمليات اليومية حتى التقارير المالية.</p></header>
      <ol>{workflow.map(([Icon,title,copy,target],index)=><li key={target}>
        <a href={"/trial#"+target}><div><Icon aria-hidden/><span>{index+1}</span></div><h3>{title}</h3><p>{copy}</p></a>
      </li>)}</ol>
    </section>
    <ReportShowcase reports={example.reports}/>
    <section id="experience" className="v3-experience v3-wrap" aria-labelledby="v3-experience-title" data-v3-reveal>
      <header className="v3-section-title"><h2 id="v3-experience-title">اختار طريقة العمل اللي تناسبك</h2><p>الوضعين بيشتغلوا على نفس الدفاتر والحسابات.</p></header>
      <div className="v3-mode-cards">
        <article><div className="v3-tile-icon"><Compass aria-hidden/></div><h3>الوضع المبسط</h3><p>لأصحاب الأعمال والمبتدئين</p>
          <ul><li><Check aria-hidden/> خطوات واضحة من إعداد الشركة لتسجيل العمليات.</li>
            <li><Check aria-hidden/> اقتراح القيد والحسابات وشرح كل اختيار.</li><li><Check aria-hidden/> معاينة الأثر المحاسبي قبل الترحيل.</li></ul>
          <a className="v3-btn v3-btn-primary" href="/trial#guided">ابدأ بالوضع المبسط <ArrowLeft aria-hidden/></a>
        </article>
        <article><div className="v3-tile-icon"><BookOpen aria-hidden/></div><h3>الوضع الاحترافي</h3><p>للمحاسبين ومراجعي الدفاتر</p>
          <ul><li><Check aria-hidden/> دليل حسابات وقيود متعددة السطور.</li>
            <li><Check aria-hidden/> إدارة الفترات ومراجعة وترحيل القيود.</li><li><Check aria-hidden/> تقارير مالية مفصّلة وتتبّع مصدر الحركات.</li></ul>
          <a className="v3-btn v3-btn-outline" href="/trial#professional">افتح الوضع الاحترافي <ArrowLeft aria-hidden/></a>
        </article>
      </div>
    </section>
    <section className="v3-experience v3-wrap" aria-labelledby="v3-commerce-title">
      <header className="v3-section-title"><h2 id="v3-commerce-title">من أوامر التجارة إلى <em>الأستاذ العام</em></h2>
        <p>اتبع حركة الأصناف والأرصدة بين المستندات والتقارير في شركة افتراضية.</p></header>
      <div className="v3-mode-cards">
        <article><div className="v3-tile-icon"><ClipboardCheck aria-hidden/></div><h3>الشراء والبيع</h3>
          <p>ابدأ بطلب شراء أو عرض بيع، وسجّل الاستلام أو التسليم الجزئي. راجع مطابقة الفاتورة وأثرها قبل الترحيل.</p>
          <a className="v3-inline-link" href="/trial#trade">جرّب أوامر الشراء والبيع <ArrowLeft aria-hidden/></a></article>
        <article><div className="v3-tile-icon"><Layers3 aria-hidden/></div><h3>المخزون والتكاليف</h3>
          <p>تابع الأصناف والمستودعات والجرد. قارن المتوسط المرجّح وFIFO وراجع تسوية المخزون مع الأستاذ.</p>
          <a className="v3-inline-link" href="/trial#inventory">افتح تجربة المخزون <ArrowLeft aria-hidden/></a></article>
        <article><div className="v3-tile-icon"><FileText aria-hidden/></div><h3>ترحيل Excel</h3>
          <p>نزّل قالبًا، وطابق الأعمدة، وتحقّق من الصفوف والأرصدة الافتتاحية. تُقرأ ملفات XLSX وCSV التدريبية داخل المتصفح.</p>
          <a className="v3-inline-link" href="/trial#bridge">افتح Excel Bridge <ArrowLeft aria-hidden/></a></article>
        <article><div className="v3-tile-icon"><Building2 aria-hidden/></div><h3>مراجعة دفاتر الشركات</h3>
          <p>تنقّل بين دفاتر افتراضية وجرّب مراجعة القيود والاعتماد. الصلاحيات هنا محاكاة تدريبية داخل المتصفح.</p>
          <a className="v3-inline-link" href="/trial#review">افتح قائمة مراجعة القيود <ArrowLeft aria-hidden/></a></article>
      </div>
    </section>
    <section className="v3-controls v3-wrap" aria-label="الرقابة وترابط البيانات" data-v3-reveal>
      <article className="v3-guardian-feature" id="guardian">
        <div className="v3-tile-icon"><ShieldCheck aria-hidden/></div><h2>Guardian للرقابة المحاسبية</h2>
        <p>فحوص محلية للحسابات والفترات وتوازن القيد. المراجعة داخل التجربة محاكاة لسير العمل.</p>
        <div className="v3-check-example"><span>مثال من القواعد الفعلية</span><strong>{example.finding.reference} · {example.finding.description}</strong>
          <p>القيد غير متوازن. الفرق <bdi>{amount.format(Math.abs(example.finding.difference)/100)} EGP</bdi>.</p>
          <p>الإجراء المقترح: راجع المبالغ في الطرفين قبل إعادة إرسال القيد للمراجعة.</p></div>
        <a className="v3-inline-link" href="/trial#guardian">افتح Guardian <ArrowLeft aria-hidden/></a>
      </article>
      <article className="v3-twin-feature" id="twin">
        <div className="v3-tile-icon"><Workflow aria-hidden/></div><h2>Financial Twin</h2>
        <p>شوف إزاي القيد الواحد ينعكس على الحسابات والتقارير من نفس الدفتر المحلي.</p>
        <ol><li><ClipboardCheck aria-hidden/><div><strong>عملية بيع خدمات</strong><small>SALE-1 · <bdi>{amount.format(example.saleAmount/100)} EGP</bdi></small></div></li>
          <li><Layers3 aria-hidden/><div><strong>الحسابات المرتبطة</strong><small>{example.accounts.cash} · {example.accounts.income}</small></div></li>
          <li><ChartNoAxesCombined aria-hidden/><div><strong>إجمالي الإيرادات في قائمة الدخل</strong><small dir="ltr">{amount.format(example.metrics[0][1]/100)} EGP</small></div></li></ol>
        <a className="v3-inline-link" href="/trial#report-journal">تتبّع القيود في اليومية <ArrowLeft aria-hidden/></a>
      </article>
    </section>
    <section id="solutions" className="v3-sectors v3-wrap" aria-labelledby="v3-sectors-title" data-v3-reveal>
      <header className="v3-section-title"><h2 id="v3-sectors-title">تجربة تناسب طبيعة نشاطك</h2><p>قوالب محاسبية عامة تتكيّف مع النشاط اللي تختاره عند إعداد الشركة.</p></header>
      <div>{sectors.map(([key,title,copy])=><article key={key}><Image src={"/landing/orange-sector-"+key+".webp"} alt="" width={840} height={450} unoptimized/><div><h3>{title}</h3><p>{copy}</p></div></article>)}</div>
    </section>
    <section className="v3-closing v3-wrap" aria-labelledby="v3-closing-title" data-v3-reveal>
      <div className="v3-tile-icon"><Database aria-hidden/></div>
      <div><h2 id="v3-closing-title">ابدأ تجربتك المحاسبية واكتشف الفرق بنفسك</h2>
        <p>ابدأ بشركة عيّنة أو جهّز دفترًا لشركة افتراضية. البيانات محفوظة في هذا المتصفح دون مزامنة أو نسخ احتياطي تلقائي.</p></div>
      <a className="v3-btn v3-btn-primary" href="/trial">ابدأ التجربة المجانية <ArrowLeft aria-hidden/></a>
    </section>
    <footer className="v3-footer" id="support"><div className="v3-wrap">
      <div><Brand subtitle="Commercial Accounting"/><p>{warning}</p></div>
      <nav aria-label="روابط الدعم"><a href="#how">كيف يعمل النظام</a><a href="#reports">التقارير</a><a href="/trial#setup">دليل بدء التجربة</a><a href="/trial">مساحة العمل</a></nav>
    </div></footer>
  </main>;
}
