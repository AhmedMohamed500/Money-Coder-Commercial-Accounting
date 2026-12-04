import { ArrowLeft, BookOpen, ChartNoAxesCombined, Database, Layers3, ShieldCheck } from "lucide-react";
import { warning } from "@/components/public-trial/labels";

export default function Landing() {
  return <main className="landing">
    <header className="landing-header">
      <div className="trial-brand"><ChartNoAxesCombined aria-hidden /><span>Money Coder<small>COMMERCIAL ACCOUNTING</small></span></div>
      <a className="landing-link" href="/trial" lang="en">Open accounting trial <ArrowLeft aria-hidden /></a>
    </header>
    <section className="landing-hero">
      <div className="landing-copy">
        <p className="trial-kicker">تجربة محاسبية تفاعلية</p>
        <h1>من أول قيد إلى<br /> <em>القوائم المالية.</em></h1>
        <p>افتح دفترًا تجريبيًا، رحّل قيودك بنفسك، وشوف تأثيرها على ميزان المراجعة وقائمة الدخل والمركز المالي.</p>
        <a className="landing-action" href="/trial">ابدأ تجربتك المحاسبية مجانًا <ArrowLeft aria-hidden /></a>
        <p className="landing-privacy"><ShieldCheck aria-hidden />{warning}</p>
      </div>
      <div className="landing-visual">
        <div className="landing-statement">
          <div><span>مساحة العمل التجريبية</span><strong>كشف الحسابات</strong></div>
          <span className="landing-currency">EGP</span>
          <dl><div><dt>الإيرادات</dt><dd dir="ltr">15,000.00</dd></div><div><dt>المصروفات</dt><dd dir="ltr">5,000.00</dd></div><div><dt>صافي الربح</dt><dd dir="ltr">10,000.00</dd></div></dl>
          <span className="landing-example">عرض توضيحي بأرقام افتراضية</span>
        </div>
      </div>
    </section>
    <section className="landing-features" aria-label="ماذا تشمل التجربة؟">
      <article><BookOpen aria-hidden /><div><h2>دورة قيود كاملة</h2><p>من المسودة والمراجعة إلى الترحيل والعكس.</p></div></article>
      <article><Layers3 aria-hidden /><div><h2>تقارير قابلة للتتبع</h2><p>افتح القيد من التقرير أو نزّل الأرقام بصيغة CSV.</p></div></article>
      <article><Database aria-hidden /><div><h2>حفظ داخل المتصفح</h2><p>ابدأ بعيّنة جاهزة أو أنشئ شركتك التجريبية.</p></div></article>
    </section>
    <footer className="landing-footer"><span>Money Coder · Accounting Sandbox</span><span>تدريب محاسبي ببيانات افتراضية</span></footer>
  </main>;
}
