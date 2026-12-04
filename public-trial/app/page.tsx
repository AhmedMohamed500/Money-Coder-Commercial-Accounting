import { ArrowDown, ArrowLeft, BookOpen, ChartNoAxesCombined, Layers3, ShieldCheck, UsersRound } from "lucide-react";
import { Brand } from "@/components/public-trial/brand";
import { LandingPreview } from "@/components/public-trial/landing-preview";
import { warning } from "@/components/public-trial/labels";
import { createCompany, emptyTrial, saveDraft, transition } from "@/application/public-trial/ledger";
import { sandboxReports } from "@/application/public-trial/reports";

const flow = [
  ["جهّز الشركة","اختار النشاط ودليل الحسابات وأرصدة البداية."],
  ["سجّل اللي حصل","اختار نوع العملية وراجع أثرها قبل الحفظ."],
  ["راجع ورحّل","افحص الأطراف وكمّل الاعتماد التجريبي والترحيل."],
  ["اقرأ النتيجة","تابع الأستاذ وميزان المراجعة والقوائم المالية."],
];

function previewScenarios(){
  const state=emptyTrial();
  createCompany(state,{name:"شركة النور التجريبية",activity:"خدمات افتراضية",year:2026,openingDate:"2026-01-01",preset:true});
  const [cash, , , ,capital,sales,expense]=state.accounts;
  const snapshot=()=>sandboxReports(state,"","","dashboard",false).metrics.slice(0,3);
  const post=(reference:string,memo:string,debit:string,credit:string,amount:string,source:"MANUAL"|"OPENING")=>{
    const draft=saveDraft(state,{reference,memo,source,date:"2026-01-01",lines:[{accountId:debit,debit:amount,credit:""},{accountId:credit,debit:"",credit:amount}]});
    for(const step of ["submit","approve","post"] as const)transition(state,draft.id,step);
  };
  post("OPEN","رصيد أول المدة",cash.id,capital.id,"10000.00","OPENING");
  const start=snapshot();
  post("SALE","بيع نقدي",cash.id,sales.id,"1500.00","MANUAL");
  const sale=snapshot();
  post("EXP","مصروف إداري",expense.id,cash.id,"400.00","MANUAL");
  return {start,sale,expense:snapshot()};
}

export default function Landing() {
  return <main className="v2-landing">
    <header className="v2-landing-header"><div className="v2-wrap"><Brand/><nav aria-label="التنقل"><a href="#how">كيف يعمل</a><a href="#reports">التقارير</a><a href="#controls">الرقابة</a></nav>
      <a className="v2-button v2-button-soft" href="/trial">ادخل التجربة <ArrowLeft aria-hidden/></a></div></header>
    <div className="v2-hero v2-wrap">
      <div className="v2-hero-copy"><p className="trial-kicker"><span/> المحاسبة التجارية · بيئة تدريب تفاعلية</p>
        <h1>من حركة يومية<br/> إلى <em>قرار مالي.</em></h1>
        <p>سجّل أول عملية، شوف القيد وهيتكوّن، وافهم الأرقام اللي هتتغيّر في دفتر الأستاذ والقوائم المالية.</p>
        <div className="v2-hero-actions"><a className="v2-button v2-button-gold" href="/trial">ابدأ تجربتك المحاسبية <ArrowLeft aria-hidden/></a>
          <a className="v2-button v2-button-soft" href="#how">شاهد كيف يعمل النظام <ArrowDown aria-hidden/></a></div>
        <p className="v2-landing-privacy"><ShieldCheck aria-hidden/>{warning}</p>
      </div>
      <div className="v2-hero-stage"><LandingPreview scenarios={previewScenarios()}/></div>
    </div>
    <section className="v2-flow v2-wrap" id="how">
      <div className="v2-section-heading"><div><p className="trial-kicker">دورة العمل المحاسبي</p><h2>كل خطوة بتوصّلك للي بعدها</h2></div><a href="/trial">ابدأ من اختيار الشركة <ArrowLeft aria-hidden/></a></div>
      <ol>{flow.map(([title,copy],index)=><li key={title}><span>{String(index+1).padStart(2,"0")}</span><h3>{title}</h3><p>{copy}</p></li>)}</ol>
    </section>
    <section className="v2-report-showcase v2-wrap" id="reports">
      <div className="v2-section-heading"><div><p className="trial-kicker">مركز التقارير</p><h2>اعرف الرقم وصل للقائمة إزاي</h2></div><p>افتح تفاصيل الحساب، ارجع للقيد، أو نزّل التقرير للمراجعة.</p></div>
      <div className="v2-statement-grid">
        <article><BookOpen aria-hidden/><h3>دفتر الأستاذ</h3><p>الحركات مرتبة حسب الحساب مع رصيد بعد كل حركة.</p><span>الحساب ← الحركة ← الرصيد</span></article>
        <article><Layers3 aria-hidden/><h3>ميزان المراجعة</h3><p>راجع أرصدة الحسابات وطابق إجمالي المدين والدائن.</p><span>الرصيد الافتتاحي · الحركة · الإقفال</span></article>
        <article><ChartNoAxesCombined aria-hidden/><h3>القوائم والنتائج</h3><p>اقرأ الإيرادات والمصروفات وصافي النتيجة والمركز المالي.</p><span>قائمة الدخل · المركز المالي</span></article>
      </div>
    </section>
    <section className="v2-control-grid v2-wrap" id="controls">
      <article><ShieldCheck aria-hidden/><p className="trial-kicker">Guardian</p><h2>راجع الأخطاء من داخل القيد</h2><p>الفحوص المحلية توضّح فرق المدين والدائن، والحسابات غير المتاحة، والفترات المقفلة. افتح الملاحظة وتصّرف على أساسها.</p></article>
      <article><Layers3 aria-hidden/><p className="trial-kicker">Financial Twin</p><h2>نفس الحركة تظهر في أكثر من تقرير</h2><p>التجربة بتعرض ترابط القيد والحساب والنتيجة المالية من نفس الدفتر المحلي. استيراد وربط البيانات الخارجية خارج نطاقها.</p></article>
      <article><UsersRound aria-hidden/><p className="trial-kicker">الشركات ومكاتب المحاسبة</p><h2>أسلوب يناسب دورك</h2><p>ابدأ بالوضع المبسط لو بتتعلّم. استخدم الوضع الاحترافي لتحرير القيود متعددة الأطراف والمراجعة والترحيل.</p></article>
    </section>
    <section className="v2-start v2-wrap"><div><p className="trial-kicker">ابدأ من اللي يناسبك</p><h2>استكشف شركة جاهزة أو أنشئ مثال من عندك</h2>
      <p>الشركة الجاهزة فيها حركات مرحّلة بالفعل. معالج الإعداد يساعدك تبني دليل وأرصدة لدفترك الخاص.</p></div>
      <a className="v2-button v2-button-gold" href="/trial">ابدأ تجربتك المحاسبية <ArrowLeft aria-hidden/></a></section>
    <footer className="v2-landing-footer v2-wrap"><Brand/><p>{warning}</p><a href="#how">دورة العمل</a></footer>
  </main>;
}
