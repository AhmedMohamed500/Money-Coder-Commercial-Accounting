"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChartColumnIncreasing, CircleCheck } from "lucide-react";
import { demoReportHref } from "@/components/product/demo-entrypoints";
import { ShowcaseTabs } from "../final/showcase-tabs";
import { amount, closingBank, expenses, journal, ledger, profit, revenue, totalAssets, totalEquity, totalLiabilities, trialCredit, trialDebit } from "../premium-v2/report-data";
import { Money, MonthlyChart } from "./financial-visuals";

const tabs = [
  ["income", "قائمة الدخل"], ["position", "قائمة المركز المالي"], ["trial", "ميزان المراجعة"],
  ["ledger", "دفتر الأستاذ العام"], ["journal", "دفتر اليومية"], ["kpi", "لوحة المؤشرات المالية"],
] as const;
type Report = typeof tabs[number][0];

const summary: Record<Report, readonly (readonly [string, number])[]> = {
  income: [["الإيرادات", revenue], ["المصروفات", -expenses], ["صافي الربح", profit]],
  position: [["الأصول", totalAssets], ["الالتزامات", totalLiabilities], ["حقوق الملكية", totalEquity]],
  trial: [["إجمالي المدين", trialDebit], ["إجمالي الدائن", trialCredit], ["الفرق", trialDebit - trialCredit]],
  ledger: ledger.slice(-3).map(row => [row.label, row.balance]),
  journal: journal.slice(-3).map(row => [row.label, row.amount]),
  kpi: [["إجمالي الإيرادات", revenue], ["الرصيد البنكي", closingBank], ["صافي الربح", profit]],
};

export function ReportsCenter() {
  const [report, setReport] = useState<Report>("income");
  const title = tabs.find(([id]) => id === report)?.[1];
  return <section id="reports" className="mc3-reports" aria-labelledby="mc3-reports-title" data-reveal>
    <div className="mc3-report-graph" aria-hidden="true">
      {[21, 33, 47, 64, 83, 100].map((height, index) => <i key={height} data-gold={index === 3} style={{ height: `${height}%` }} />)}
      <span />
    </div>
    <div className="mc3-report-menu">
      <h2 id="mc3-reports-title"><ChartColumnIncreasing aria-hidden /> مركز التقارير المالية</h2>
      <p>تقارير تفاعلية دقيقة تدعم اتخاذ القرار</p>
      <ShowcaseTabs id="mc3-report" label="معاينة التقارير" className="mc3-report-tabs" tabs={tabs} value={report} onChange={setReport} />
    </div>
    <div className="mc3-report-frame" role="tabpanel" id="mc3-report-panel" aria-labelledby={`mc3-report-${report}`} tabIndex={0}>
      <div className="mc3-report-paper" key={report}>
        <header><strong><ChartColumnIncreasing aria-hidden /> {title}</strong><small>شركة العرض · الربع الثاني 2026</small></header>
        <div className="mc3-report-content">
          <dl>{summary[report].map(([label, value]) => <div key={label} data-negative={value < 0}>
            <dt>{label}</dt><dd>{value < 0 ? <bdi dir="ltr">({amount(-value)}) <small>EGP</small></bdi> : <Money value={value} />}</dd>
          </div>)}</dl>
          <MonthlyChart compact />
        </div>
        <footer>{report === "trial" && <span><CircleCheck aria-hidden /> إجماليات متوازنة</span>}
          <Link href={demoReportHref(report)} prefetch={false}>افتح التقرير في الديمو <ArrowLeft aria-hidden /></Link></footer>
      </div>
    </div>
  </section>;
}
