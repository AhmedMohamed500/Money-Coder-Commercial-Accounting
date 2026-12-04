"use client";

import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, BarChart3, Check, FileText, Landmark } from "lucide-react";
export type PreviewStage = "start" | "sale" | "expense";

export function LandingPreview({ scenarios }: { scenarios: Record<PreviewStage, readonly (readonly [string,number])[]> }){
  const [stage,setStage]=useState<PreviewStage>("sale");
  const series=scenarios[stage];
  const ceiling=Math.max(1,...series.map(([,num])=>num));
  return <section className="v2-live-preview" aria-label="معاينة تفاعلية لحركة الحسابات">
    <header><div><span><Landmark aria-hidden/> شركة النور التجريبية</span><h2>نظرة على دفاتر الشركة</h2></div><span className="v2-preview-demo"><Check aria-hidden/> بيانات افتراضية</span></header>
    <div className="v2-preview-options" role="group" aria-label="العملية المعروضة">
      {([["start","الافتتاح",Landmark],["sale","بيع نقدي",FileText],["expense","بعد المصروف",BarChart3]] as const).map(([key,label,Icon])=><button type="button" aria-pressed={stage===key} onClick={()=>setStage(key)} key={key}><Icon aria-hidden/>{label}</button>)}
    </div>
    <div className="v2-preview-amounts" aria-live="polite">
      {series.map(([name,amount],i)=><div key={name}><span>{name}</span><strong dir="ltr">{(amount/100).toFixed(2)}</strong><small>EGP</small>
        {i===1?<ArrowDownRight aria-hidden/>:<ArrowUpRight aria-hidden/>}</div>)}
    </div>
    <div className="v2-preview-chart" aria-label="مقارنة إيرادات ومصروفات وصافي نتيجة المثال">
      {series.map(([name,amount])=><div key={name}><span>{name}</span><i><b style={{width:amount/ceiling*100+"%"}}/></i></div>)}
    </div>
    <p>{stage==="start"?"قيد افتتاحي: الخزنة مدينة ورأس المال دائن بقيمة 10,000 ج.م.":stage==="sale"?"ترحيل البيع زوّد الخزنة والإيرادات بقيمة 1,500 ج.م.":"المصروف خفّض الخزنة وصافي الربح بقيمة 400 ج.م."}</p>
  </section>;
}
