"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { BookOpen, Building2, Check, ClipboardCheck, FileCheck2, FileSearch, GitBranch, ListChecks, Menu, ShieldCheck, UsersRound, X } from "lucide-react";
import { demoTourHref } from "@/components/product/demo-entrypoints";
import { ShowcaseTabs } from "../final/showcase-tabs";

const sections = [
  ["top", "الرئيسية"], ["product", "المنتج"], ["reports", "التقارير"],
  ["guardian", "Guardian"], ["industries", "القطاعات"], ["audience", "لمن يناسب"], ["resources", "الموارد"],
] as const;

export function Brand() {
  return <Link className="mc2-brand" href="/" aria-label="Money Coder — الصفحة الرئيسية">
    <svg viewBox="0 0 48 40" aria-hidden="true"><path d="M5 31h7V20H5zm10 0h7V14h-7zm10 0h7V8h-7zm10 0h7V3h-7z" fill="currentColor" /><path d="M4 35c12-5 25-7 40-7v5c-14 0-27 2-40 6z" fill="#e9b649" /></svg>
    <span dir="ltr"><strong>Money Coder</strong><small>Commercial Accounting</small></span>
  </Link>;
}

export function Navigation({ account }: { account?: { href: string; label: string } }) {
  const [current, setCurrent] = useState<string>("top");
  const [scrolled, setScrolled] = useState(false);
  const menu = useRef<HTMLDetailsElement>(null);
  const closeMenu = () => menu.current?.removeAttribute("open");
  const accountHref = account?.href ?? demoTourHref();
  const accountLabel = account?.label ?? "جولة العرض";

  useEffect(() => {
    const ids = new Set<string>(sections.map(([id]) => id));
    const targets = Array.from(document.querySelectorAll<HTMLElement>(".mc2 main section[id]")).filter(element => ids.has(element.id));
    let frame = 0;
    const update = () => {
      frame = 0;
      const threshold = Math.max(120, window.innerHeight * .28);
      const visible = targets.findLast(element => element.getBoundingClientRect().top < threshold);
      setCurrent(visible?.id ?? "top");
      setScrolled(window.scrollY > 24);
    };
    const requestUpdate = () => { if (!frame) frame = requestAnimationFrame(update); };
    requestUpdate();
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate);
    return () => {
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", requestUpdate);
      cancelAnimationFrame(frame);
    };
  }, []);

  const links = sections.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={current === id ? "location" : undefined} onClick={closeMenu}>{label}</a>);

  return <header className="mc2-header" data-scrolled={scrolled}>
    <div className="mc2-shell mc2-header-inner">
      <Brand />
      <nav className="mc2-nav" aria-label="التنقل الرئيسي">{links}</nav>
      <div className="mc2-header-actions"><Link href={accountHref}>{accountLabel}</Link><a className="mc2-btn mc2-btn-gold" href="#request-demo">اطلب عرضًا توضيحيًا</a></div>
      <details className="mc2-menu" ref={menu} onKeyDown={event => {
        if (event.key !== "Escape" || !menu.current?.open) return;
        closeMenu();
        menu.current.querySelector("summary")?.focus();
      }}>
        <summary aria-label="قائمة التنقل"><Menu aria-hidden="true" /><X aria-hidden="true" /></summary>
        <nav aria-label="التنقل على الهاتف">{links}<Link href={accountHref} onClick={closeMenu}>{accountLabel}</Link><a className="mc2-btn mc2-btn-gold" href="#request-demo" onClick={closeMenu}>اطلب عرضًا توضيحيًا</a></nav>
      </details>
    </div>
  </header>;
}

export function LandingMotion() {
  useEffect(() => {
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute("data-entered", "");
        observer.unobserve(entry.target);
      }
    }, { threshold: .08 });
    document.querySelectorAll(".mc2 [data-reveal]").forEach(element => {
      if (element.getBoundingClientRect().top > window.innerHeight) observer.observe(element);
    });
    return () => observer.disconnect();
  }, []);
  return null;
}

const workflow = [
  { id: "intake", title: "استلام المستندات", icon: FileSearch, status: "بانتظار اعتماد التخزين", evidence: "مستند مصدر · معاينة افتراضية", detail: "تبدأ الدورة بمستند مصدر مرتبط بالشركة. يمكنك متابعة الخطوات بعينات العرض حتى يُعتمد التخزين الخاص وفحص الملفات." },
  { id: "validate", title: "تصنيف البيانات والتحقق منها", icon: ListChecks, status: "مسار تجريبي", evidence: "المرجع والتاريخ والمبلغ", detail: "تُراجع الحقول الأساسية ويُحدّد الحساب المناسب. تُعرض الاستثناءات للمراجع قبل الانتقال إلى القيد." },
  { id: "draft", title: "إعداد ومراجعة القيود", icon: BookOpen, status: "مسار تجريبي", evidence: "مسودة قيد مزدوج", detail: "تبيّن المسودة الحسابين المدين والدائن والمستند الداعم. يمكن مراجعة العينة وطلب تصحيحها." },
  { id: "post", title: "الاعتماد والترحيل", icon: ClipboardCheck, status: "مسار تجريبي", evidence: "اعتماد بشري قبل الترحيل", detail: "يتحقق المراجع من التصحيح ثم يعتمد القيد. يحدّث الترحيل دفتر العرض فقط." },
  { id: "balance", title: "الأستاذ وميزان المراجعة", icon: GitBranch, status: "مسار تجريبي", evidence: "رصيد الحساب وإجمالي الطرفين", detail: "تظهر حركة القيد في حساباته، ويبيّن ميزان المراجعة إجمالي المدين والدائن لنفس الفترة." },
  { id: "report", title: "القوائم والتقارير المالية", icon: FileCheck2, status: "مسار تجريبي", evidence: "قائمة الدخل والمركز المالي", detail: "تُجمع الأرصدة في القوائم والمؤشرات لقراءة النتيجة، مع إمكانية الرجوع إلى الحساب والحركة الأصلية." },
] as const;

export function Workflow() {
  const [active, setActive] = useState<typeof workflow[number]["id"]>("intake");
  const step = workflow.find(item => item.id === active)!;
  const Icon = step.icon;

  return <section id="workflow" className="mc2-section mc2-workflow" aria-labelledby="mc2-workflow-title">
    <div className="mc2-shell">
      <div className="mc2-heading" data-reveal><span className="mc2-kicker">دورة العمل المحاسبية</span>
        <h2 id="mc2-workflow-title">من المستند إلى التقرير… دورة محاسبية واضحة ومترابطة</h2>
        <p>اختر أي مرحلة لتتبع انتقال البيانات من المصدر إلى القوائم.</p>
      </div>
      <div className="mc2-workflow-grid" data-reveal>
        <ShowcaseTabs id="mc2-workflow" label="مراحل الدورة المحاسبية" className="mc2-workflow-tabs" value={active} onChange={setActive}
          tabs={workflow.map(item => [item.id, item.title] as const)} />
        <div id="mc2-workflow-panel" role="tabpanel" aria-labelledby={`mc2-workflow-${active}`} tabIndex={0} className="mc2-process-panel">
          <div key={active} className="mc2-state-content">
            <span className="mc2-process-icon"><Icon /></span>
            <div><span className="mc2-demo-label">{step.status}</span><h3>{step.title}</h3><p>{step.detail}</p></div>
            <div className="mc2-process-evidence"><FileCheck2 /><span>مخرج المرحلة<strong>{step.evidence}</strong></span></div>
          </div>
        </div>
      </div>
    </div>
  </section>;
}

const guardian = [
  { id: "finding", title: "الاكتشاف", status: "قيد المراجعة", evidence: "مرجع العملية JV-015 · 58,000 ج.م", detail: "تتضمن عينة الاستيراد حركة بمرجع يطابق تحصيلًا موجودًا. تُسجل كملاحظة تحتاج تحققًا بشريًا." },
  { id: "evidence", title: "الأدلة", status: "الأدلة قيد الفحص", evidence: "إشعار البنك ومقارنة مرجع التحصيل", detail: "يفحص المراجع مبلغ التحصيل وتاريخه ومرجعه ويقارنه بالمستند الداعم قبل اتخاذ القرار." },
  { id: "assign", title: "التعيين", status: "أُسندت إلى المراجع", evidence: "الدور المكلّف · المراجع المالي", detail: "تُسند الملاحظة إلى دور يملك الصلاحية المناسبة، وتبقى نتيجة الفحص مرتبطة بالعملية." },
  { id: "approve", title: "الاعتماد", status: "اعتماد بشري للتصحيح", evidence: "التصحيح · استبعاد التكرار من العينة", detail: "بعد فحص الأدلة، يعتمد المراجع استبعاد السجل المكرر. حركة البنك الأصلية تبقى كما هي." },
  { id: "revalidate", title: "إعادة التحقق", status: "تم التحقق من التصحيح", evidence: "نتيجة إعادة الفحص · مرجع فريد", detail: "يُعاد فحص عينة الإدخال للتأكد من وجود حركة واحدة بالمرجع نفسه." },
] as const;

export function GuardianShowcase() {
  const [active, setActive] = useState<typeof guardian[number]["id"]>("finding");
  const state = guardian.find(item => item.id === active)!;
  return <section id="guardian" aria-labelledby="mc2-guardian-title" className="mc2-section mc2-guardian">
    <div className="mc2-shell mc2-guardian-grid" data-reveal>
      <div className="mc2-heading">
        <span className="mc2-kicker"><ShieldCheck /> Guardian</span>
        <h2 id="mc2-guardian-title">الملاحظة المالية تبدأ بالدليل.</h2>
        <p>تتبّع احتمال وجود حركة مكررة من الاكتشاف إلى التصحيح. تُسند الملاحظة إلى مراجع، ويبقى اعتماد التصحيح وإعادة فحصه جزءًا من المسار البشري.</p>
        <p className="mc2-guardian-note">رقابة محاكية على بيانات افتراضية. تعتمد قرارات العرض على تفاعل المراجع.</p>
        <Link className="mc2-text-link" href={demoTourHref("guardian")} prefetch={false}>استكشف Guardian داخل العرض</Link>
      </div>
      <div className="mc2-finding">
        <div className="mc2-finding-top"><span><ShieldCheck /> سجل الملاحظات</span><span className="mc2-demo-label">بيانات افتراضية</span></div>
        <div className="mc2-finding-body">
          <small><bdi dir="ltr">BNK-001</bdi> · تسوية بنكية</small><h3>احتمال تكرار تحصيل</h3>
          <ShowcaseTabs id="mc2-guardian-steps" label="مراحل مراجعة Guardian" className="mc2-finding-tabs" value={active} onChange={setActive}
            tabs={guardian.map(item => [item.id, item.title] as const)} />
          <div role="tabpanel" id="mc2-guardian-steps-panel" aria-labelledby={`mc2-guardian-steps-${active}`} tabIndex={0}>
            <div key={active} className="mc2-state-content">
              <span className="mc2-finding-status" data-resolved={active === "revalidate"}>{state.status}</span>
              <p>{state.detail}</p><div className="mc2-finding-evidence"><FileSearch /><span>{state.evidence}</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>;
}

export function OfficePreview() {
  const [mode, setMode] = useState<"single" | "multi">("multi");
  return <div className="mc2-office-preview">
    <ShowcaseTabs id="mc2-office" label="نطاق عرض المكتب" className="mc2-office-tabs" value={mode} onChange={setMode}
      tabs={[["single", "شركة واحدة"], ["multi", "عدة شركات"]]} />
    <div role="tabpanel" id="mc2-office-panel" aria-labelledby={`mc2-office-${mode}`} tabIndex={0}>
      <div className="mc2-state-content" key={mode}>
        {mode === "multi" ? <>
          <div><Building2 /><strong>شركة العرض للتوزيع</strong><span>تفويض نشط</span></div>
          <div><Building2 /><strong>شركة العرض للخدمات</strong><span>بانتظار الموافقة</span></div>
        </> : <>
          <div><UsersRound /><strong>فريق الشركة المفوّض</strong><span>الوصول بحسب الدور</span></div>
          <div><Check /><strong>نطاق المراجعة</strong><span>عرض مستندات الشركة</span></div>
        </>}
      </div>
    </div>
  </div>;
}

const industries = [
  { id: "trade", title: "التجارة والتوزيع", image: "/landing/commercial-warehouse-v5.webp", challenge: "متابعة التحصيل والموردين عبر عمليات بيع متكررة.", value: "رتّب بيانات الكيان وصلاحيات الفريق. استكشف تحليل التحصيل وحركة الحسابات في العرض." },
  { id: "factory", title: "التصنيع", image: "/landing/factory-cutaway-v2.webp", challenge: "تجميع مصروفات التشغيل وفهم أثرها على الربحية.", value: "وزّع مسؤوليات المراجعة. قارن تكاليف التشغيل والإيرادات في التقارير التجريبية." },
  { id: "build", title: "المقاولات", image: "/landing/global-skyline-v10.webp", challenge: "تتبّع الدفعات والعهد والمستخلصات بين الإدارة والمكتب.", value: "حدّد نطاق عمل المكتب بالتفويض. استخدم العرض لمعاينة ربط الحركة بمستندها." },
  { id: "food", title: "المطاعم والمقاهي", image: "/landing/industry-restaurants-v1.png", challenge: "فهم الفرق بين المبيعات اليومية ومصروفات التشغيل.", value: "نظّم أدوار الفريق. اعرض مقارنة الإيرادات والمصروفات على عينة افتراضية." },
  { id: "services", title: "الخدمات المهنية", image: "/landing/global-office-v10.webp", challenge: "متابعة الفواتير ومصاريف الخدمات مع فريق صغير أو مكتب خارجي.", value: "اجمع ملف الكيان والفريق في مساحة عمل، وامنح المكتب الصلاحيات المطلوبة." },
] as const;

export function Industries() {
  const [active, setActive] = useState<typeof industries[number]["id"]>("trade");
  const industry = industries.find(item => item.id === active)!;
  return <section className="mc2-section mc2-industries" id="industries" aria-labelledby="mc2-industry-title">
    <div className="mc2-shell">
      <div className="mc2-heading" data-reveal><span className="mc2-kicker">القطاعات</span><h2 id="mc2-industry-title">أعمال مختلفة. مسؤوليات أوضح.</h2><p>اختر قطاعًا لترى كيف تُطبّق نفس أدوات التنظيم على احتياجاته.</p></div>
      <div className="mc2-industry-grid" data-reveal>
        {industries.map(item => <button key={item.id} type="button" aria-pressed={active === item.id} aria-controls="mc2-industry-detail" onClick={() => setActive(item.id)}>
          <div><Image src={item.image} alt="" fill sizes="(max-width: 620px) 45vw, (max-width: 900px) 29vw, 18vw" /></div>
          <span>{item.title}</span>
        </button>)}
      </div>
      <div id="mc2-industry-detail" className="mc2-industry-detail" aria-live="polite">
        <div className="mc2-state-content" key={active}><h3>{industry.title}</h3><p>{industry.challenge}</p><p>{industry.value}</p></div>
      </div>
    </div>
  </section>;
}
