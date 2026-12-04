"use client";

import { useState } from "react";
import { ArrowLeft, Check, ChevronLeft } from "lucide-react";
import { activities, milestones, type Activity, type Pair, type View, type WizardDraft } from "@/application/public-trial/guidance";
import type { Trial } from "@/application/public-trial/ledger";
import type { ReportView } from "@/application/public-trial/reports";
import { localized, type Translate } from "./labels";

export const steps: [Pair,View,ReportView?][] = [
  [["أنشئ شركة تجريبية","Create an example company"],"companies"],
  [["راجع دليل الحسابات","Review the chart of accounts"],"accounts"],
  [["أدخل الأرصدة الافتتاحية","Post opening balances"],"opening"],
  [["سجّل إيرادًا","Record revenue"],"operations"],
  [["سجّل مصروفًا","Record an expense"],"operations"],
  [["راجع القيد الناتج","Submit and review the journal"],"review"],
  [["أكمل الاعتماد التجريبي","Simulate approval"],"review"],
  [["رحّل القيد","Post the journal"],"posting"],
  [["راجع الأستاذ العام","View the general ledger"],"reports","ledger"],
  [["طابق ميزان المراجعة","View the trial balance"],"reports","trial"],
  [["اقرأ القوائم المالية","View the financial statements"],"reports","position"],
  [["راجع Guardian","Review Guardian"],"guardian"],
];
const wizardSteps: Pair[] = [["بيانات الشركة","Company basics"],["مجال النشاط","Business activity"],["السنة المالية","Financial year"],
  ["دليل الحسابات","Account template"],["أرصدة البداية","Opening balances"],["ابدأ التسجيل","Start recording"]];
const initial: WizardDraft = { step:0, name:"", activity:"general", year:"2026", date:"2026-01-01", plan:"recommended" };

export function CompanyWizard({ draft, t, busy, store, create, close }: { draft?: WizardDraft; t: Translate; busy: boolean;
  store: (value: WizardDraft) => void; create: (value: WizardDraft, next: "opening" | "operations") => void; close: () => void;
}) {
  const [model, setModel] = useState(draft ?? initial);
  const next = model.next ?? "opening";
  const step = model.step;
  const set = (patch: Partial<WizardDraft>) => setModel(current => ({...current,...patch}));
  const jump = (position: number) => { const candidate = {...model,step:position}; setModel(candidate); store(candidate); };
  return <section className="v2-wizard trial-card" aria-labelledby="wizard-title">
    <header><div><p className="trial-kicker">{t("معالج إعداد الشركة","Company setup wizard")}</p>
      <h2 id="wizard-title">{localized(t,wizardSteps[step])}</h2></div>
      <button type="button" className="trial-text" onClick={close}>{t("إغلاق","Close")}</button></header>
    <ol className="v2-wizard-steps">{wizardSteps.map((name,index) => <li key={name[1]} data-done={index < step} aria-current={index === step ? "step" : undefined}>
      <span>{index < step ? <Check aria-hidden /> : index+1}</span><small>{localized(t,name)}</small></li>)}</ol>
    <form className="v2-wizard-fields" onSubmit={event => {
      event.preventDefault();
      if (step === 5) create(model, model.plan === "blank" ? "opening" : next);
      else jump(step+1);
    }}>
      {step === 0 && <><label>{t("اسم الشركة التجريبية","Example company name")}<input value={model.name} onChange={event=>set({name:event.target.value})} required maxLength={80} autoComplete="off" /></label>
        <p>{t("استخدم اسمًا افتراضيًا، مثل شركة النور للتدريب.","Use a fictional name, such as Al Nour Practice Company.")}</p></>}
      {step === 1 && <><fieldset className="v2-choice-grid v2-choice-grid--activities"><legend>{t("اختار مجال النشاط","Choose the business activity")}</legend>
        {Object.entries(activities).map(([key,label]) => <label key={key} data-selected={model.activity===key}><input type="radio" name="guided-activity" checked={model.activity===key} onChange={()=>set({activity:key as Activity})}/><span>{localized(t,label)}</span></label>)}</fieldset>
        <p>{t("الاختيار يخصّص الدليل والأمثلة المحاسبية العامة. تسعير المخزون وتكاليف التصنيع غير متاحة هنا.","This choice tailors the general chart and examples. Inventory valuation and manufacturing costing are unavailable.")}</p></>}
      {step === 2 && <div className="trial-fields">
        <label>{t("السنة المالية","Financial year")}<input type="number" min="2000" max="2099" required value={model.year} onChange={event=>{
          const year=event.target.value; set({year,date:year.length===4 ? year+"-01-01" : model.date});
        }}/></label><label>{t("تاريخ الافتتاح","Opening date")}<input type="date" required value={model.date} min={model.year+"-01-01"} max={model.year+"-12-31"} onChange={event=>set({date:event.target.value})}/></label>
        <label>{t("العملة","Currency")}<input value="EGP" readOnly /></label></div>}
      {step === 3 && <fieldset className="v2-choice-grid"><legend>{t("اختار قالب دليل الحسابات","Choose an account template")}</legend>
        <label data-selected={model.plan==="recommended"}><input type="radio" name="guided-plan" checked={model.plan==="recommended"} onChange={()=>set({plan:"recommended"})}/>
          <span>{t("دليل مقترح للنشاط","Recommended chart")}<small>{t("خزنة وبنوك وعملاء وموردون وحسابات للتسويات الأساسية.","Cash, two bank accounts, receivables, payables and adjustment accounts.")}</small></span></label>
        <label data-selected={model.plan==="blank"}><input type="radio" name="guided-plan" checked={model.plan==="blank"} onChange={()=>set({plan:"blank"})}/>
          <span>{t("دليل فارغ","Blank chart")}<small>{t("أضف الحسابات حسب احتياج المثال.","Create only the accounts your example needs.")}</small></span></label>
      </fieldset>}
      {step === 4 && <fieldset className="v2-choice-grid"><legend>{t("هل عندك أرصدة بداية؟","Do you have existing balances?")}</legend>
        <label data-selected={next==="opening"}><input type="radio" name="guided-next" checked={next==="opening"} onChange={()=>set({next:"opening"})}/>
          <span>{t("أدخلها بقيد افتتاحي","Enter an opening journal")}<small>{t("مثال: 1,000 ج.م. خزنة مدينة و1,000 ج.م. رأس مال دائن.","Example: debit cash EGP 1,000 and credit capital EGP 1,000.")}</small></span></label>
        <label data-selected={next==="operations"}><input type="radio" name="guided-next" checked={next==="operations"} onChange={()=>set({next:"operations"})}/>
          <span>{t("ابدأ بدون أرصدة","Start with zero balances")}<small>{t("تقدر تدخل قيد افتتاح لاحقًا من رحلة إعداد الشركة.","You can open the opening journal later from the setup journey.")}</small></span></label>
      </fieldset>}
      {step === 5 && <dl className="v2-summary-list">{[[t("الشركة","Company"),model.name],[t("النشاط","Activity"),localized(t,activities[model.activity])],
        [t("الافتتاح","Opening"),model.date+" · EGP"],[t("الخطوة الأولى","First action"),model.plan==="blank" ? t("دليل الحسابات","Chart of accounts")
          : next==="opening" ? t("قيد الافتتاح","Opening journal") : t("عملية مالية","Financial operation")]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      <div className="trial-actions v2-wizard-actions">
        {step>0 && <button className="trial-secondary" type="button" onClick={()=>jump(step-1)} disabled={busy}><ChevronLeft aria-hidden/>{t("السابق","Back")}</button>}
        <button className="trial-text" type="button" disabled={busy} onClick={()=>store(model)}>{t("احفظ وأكمل لاحقًا","Save and continue later")}</button>
        <button disabled={busy} type="submit">{step===5 ? t("إنشاء الشركة","Create company") : t("متابعة","Continue")}<ArrowLeft aria-hidden /></button>
      </div>
    </form>
  </section>;
}

export function Journey({ state, t, navigate, dismiss, restart }: {
  state: Trial; t: Translate; navigate: (view: View, report?: ReportView, template?: string) => void; dismiss: () => void; restart: () => void;
}) {
  const done=milestones(state);
  const next=done.findIndex(item=>!item);
  const hidden=state.guided?.dismissed?.includes(state.companyId);
  return <section className="trial-card v2-journey">
    <header><div><p className="trial-kicker">{t("رحلة العمل المحاسبي","Accounting journey")}</p><h2>{t("تبدأ منين؟","Where do I start?")}</h2></div><strong>{done.filter(Boolean).length} / {steps.length}</strong></header>
    <progress value={done.filter(Boolean).length} max={steps.length} aria-label={t("تقدم الرحلة","Journey progress")} />
    {next<0 && <p className="v2-balanced">{t("أكملت الرحلة بناءً على الحركات والتقارير التي استخدمتها.","You completed the tour through the actions and reports you used.")}</p>}
    {hidden ? <button type="button" className="trial-secondary" onClick={restart}>{t("إعادة الجولة","Restart tour")}</button> : <>
      <ol>{steps.map(([name,view,report],index)=><li key={name[1]} data-done={done[index]} aria-current={index===next ? "step" : undefined}>
        <button type="button" onClick={()=>navigate(view,report,index===3 ? "cash-sale" : index===4 ? "expense" : undefined)}>
          <span>{done[index] ? <Check aria-hidden/> : index+1}</span>{localized(t,name)}<ArrowLeft aria-hidden/>
        </button></li>)}</ol>
      <div className="trial-actions"><button type="button" className="trial-text" onClick={dismiss}>{t("تخطي الجولة","Skip tour")}</button>
        <button type="button" className="trial-text" onClick={restart}>{t("إعادة الجولة","Restart tour")}</button></div>
    </>}
  </section>;
}
