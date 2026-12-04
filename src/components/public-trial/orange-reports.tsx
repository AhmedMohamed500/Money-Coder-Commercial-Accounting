"use client";

import { useState } from "react";
import { ArrowLeft, ClipboardList, FileChartColumn, FileText, Gauge, Layers3, Landmark } from "lucide-react";
import type { Report, ReportView } from "@/application/public-trial/reports";

const choices = [
  ["income","قائمة الدخل","افهم الإيرادات والمصروفات وصافي نتيجة النشاط خلال الفترة.",FileChartColumn],
  ["position","المركز المالي","راجع الأصول والالتزامات وحقوق الملكية عند نهاية الفترة.",Landmark],
  ["trial","ميزان المراجعة","طابق الأرصدة المدينة والدائنة واعرف حركة كل حساب.",Layers3],
  ["ledger","دفتر الأستاذ العام","تتبّع حركات الحساب وشوف الرصيد بعد كل قيد.",FileText],
  ["journal","القيود اليومية","راجع أطراف القيود المرحّلة ومراجعها وتواريخها.",ClipboardList],
  ["dashboard","لوحة المؤشرات","اقرأ مؤشرات الأداء والمركز المالي من نفس الدفتر.",Gauge],
] as const;
const money=new Intl.NumberFormat("en-EG",{minimumFractionDigits:2,maximumFractionDigits:2});
const fmt = (value:string|number) => typeof value==="number"?money.format(value/100):value;
const rangeLabel="يناير – يونيو 2026";
function previewValue(view:ReportView,cells:(string|number)[]){
  if(view==="trial")return Number(cells.at(-2))-Number(cells.at(-1));
  return cells.findLast(cell=>typeof cell==="number")??"—";
}

export function ReportShowcase({reports}:{reports:Record<ReportView,Report>}){
  const [selected,setSelected]=useState<ReportView>("income");
  const current=choices.find(choice=>choice[0]===selected)!;
  const report=reports[selected];
  const CurrentIcon=current[3];
  return <section id="reports" className="v3-reports v3-wrap" aria-labelledby="v3-reports-title">
    <div className="v3-reports-top">
      <div className="v3-reports-intro"><h2 id="v3-reports-title"><Gauge aria-hidden/> مركز التقارير المالية</h2>
        <p>مجموعة تقارير مالية تفاعلية تساعدك تقرأ نتائج النشاط وتفهم مصدر كل رقم.</p><span>معاينة ببيانات افتراضية · EGP</span></div>
      <div className="v3-report-cards" role="group" aria-label="اختر تقريرًا للمعاينة">
        {choices.map(([key,title,,Icon])=><button key={key} type="button" onClick={()=>setSelected(key)} aria-pressed={key===selected} aria-controls="v3-report-panel">
          <span><Icon aria-hidden/>{title}</span>
          <span className="v3-report-mini" aria-hidden="true">{reports[key].rows.slice(0,3).map((row,index)=>
            <span key={index}><small>{row.cells[0]}</small><b dir="ltr">{fmt(previewValue(key,row.cells))}</b></span>)}</span>
        </button>)}
      </div>
    </div>
    <div className="v3-report-panel" id="v3-report-panel" key={selected}>
      <div className="v3-report-caption">
        <div className="v3-tile-icon"><CurrentIcon aria-hidden/></div><h3>{current[1]}</h3>
        <p>{current[2]}</p><p className="v3-report-date">شركة النور التجريبية · {rangeLabel}</p>
        <a className="v3-btn v3-btn-primary" href={"/trial#report-"+selected}>افتح التقرير في التجربة <ArrowLeft aria-hidden/></a>
      </div>
      <div className="v3-report-table" data-columns={report.columns.length} tabIndex={0} role="region" aria-label={"جدول معاينة "+current[1]}>
        <table><caption className="v3-visually-hidden">{current[1]} بالجنيه المصري</caption>
          <thead><tr>{report.columns.map(([ar],index)=><th scope="col" key={index}>{ar}</th>)}</tr></thead>
          <tbody>{report.rows.map((row,index)=><tr key={index}>{row.cells.map((cell,i)=><td key={i} dir={typeof cell==="number"?"ltr":undefined}>{fmt(cell)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  </section>;
}
