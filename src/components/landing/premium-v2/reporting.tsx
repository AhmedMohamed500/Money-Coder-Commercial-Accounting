"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { BarChart3, BookOpen, Building2, CircleCheck, Columns3, FileChartColumn, LayoutDashboard, ShieldCheck, Wallet } from "lucide-react";
import { demoReportHref, type ReportView } from "@/components/product/demo-entrypoints";
import { ShowcaseTabs } from "../final/showcase-tabs";
import {
  amount, closingBank, expenseMix, expenses, journal, ledger, openingBank, percent,
  previousProfit, previousQuarter, profit, quarter, revenue, revenueMix, totalAssets,
  totalEquity, totalLiabilities, trial, trialCredit, trialDebit,
} from "./report-data";

const reportTabs = [
  ["statements", "القوائم المالية"], ["trial", "ميزان المراجعة"], ["ledger", "دفتر الأستاذ"],
  ["journal", "دفتر اليومية"], ["indicators", "مؤشرات الأداء"], ["analysis", "التحليلات"],
  ["trends", "تحليل الاتجاهات"], ["management", "لوحات الإدارة"],
] as const;
type Report = typeof reportTabs[number][0];

const demoDestinations: Record<Report, readonly [ReportView, string]> = {
  statements: ["income", "افتح قائمة الدخل في العرض"],
  trial: ["trial", "افتح ميزان المراجعة في العرض"],
  ledger: ["ledger", "افتح دفتر الأستاذ في العرض"],
  journal: ["journal", "افتح دفتر اليومية في العرض"],
  indicators: ["kpi", "افتح لوحة المؤشرات في العرض"],
  analysis: ["kpi", "استكشف المؤشرات والتحليل في العرض"],
  trends: ["kpi", "راجع مؤشرات الفترة في العرض"],
  management: ["kpi", "افتح لوحة المؤشرات في العرض"],
};

const reportTitles: Record<Report, string> = {
  statements: "المركز المالي وقائمة الدخل",
  trial: "ميزان المراجعة",
  ledger: "دفتر الأستاذ العام · البنك",
  journal: "دفتر اليومية · عينة قيود مزدوجة",
  indicators: "مؤشرات الأداء الرئيسية",
  analysis: "تحليل الإيرادات والمصروفات",
  trends: "اتجاهات الأداء الشهري",
  management: "لوحة الإدارة",
};

const headlineMetrics = [
  ["إجمالي الإيرادات", revenue],
  ["إجمالي المصروفات", expenses],
  ["صافي الربح", profit],
] as const;

function Value({ value }: { value: number }) {
  return <bdi className="mc2-number" dir="ltr">{amount(value)}</bdi>;
}

function MetricCards({ metrics = headlineMetrics }: { metrics?: readonly (readonly [string, number])[] }) {
  return (
    <div className="mc2-metrics">
      {metrics.map(([label, value]) => (
        <div key={label}><span>{label}</span><strong><Value value={value} /></strong></div>
      ))}
    </div>
  );
}

function Chart({ net = false }: { net?: boolean }) {
  const max = net ? 160_000 : 500_000;
  const describe = quarter.map(({ month, revenue, expenses }) =>
    net ? `${month}: ${amount(revenue - expenses)}` : `${month}: إيرادات ${amount(revenue)}، مصروفات ${amount(expenses)}`).join("؛ ");
  return (
    <div className="mc2-chart" role="img" aria-label={`${net ? "صافي الربح الشهري" : "الإيرادات والمصروفات الشهرية"} بالجنيه المصري. ${describe}`}>
      <div className="mc2-chart-grid" aria-hidden="true">
        <div className="mc2-chart-scale" dir="ltr">
          {[max, max * .75, max * .5, max * .25, 0].map(value => <span key={value}>{value ? `${value / 1_000}k` : 0}</span>)}
        </div>
        <div className="mc2-plot">
          {quarter.map(({ month, revenue, expenses }, index) => (
            <div className="mc2-plot-group" key={month}>
              {(net ? [revenue - expenses] : [revenue, expenses]).map((value, series) =>
                <i key={series} style={{ "--bar-height": `${value / max * 100}%`, "--bar-delay": `${index * 65 + series * 35}ms` } as CSSProperties} />)}
            </div>
          ))}
        </div>
        <div className="mc2-chart-months">{quarter.map(({ month }) => <span key={month}>{month}</span>)}</div>
      </div>
      <div className="mc2-chart-key" aria-hidden="true">
        <span><i />{net ? "صافي الربح" : "الإيرادات"}</span>{!net && <span><i />المصروفات</span>}
      </div>
    </div>
  );
}

function AmountRows({ rows }: { rows: readonly (readonly [string, number])[] }) {
  return <dl className="mc2-amount-rows">{rows.map(([label, value]) => (
    <div key={label}><dt>{label}</dt><dd><Value value={value} /></dd></div>
  ))}</dl>;
}

function LedgerTable() {
  return <div className="mc2-table-scroll">
    <table className="mc2-table">
      <caption className="mc2-sr">حركة البنك · رصيد افتتاحي {amount(openingBank)} جنيه</caption>
      <thead><tr><th scope="col">الحركة</th><th scope="col">الصافي</th><th scope="col">الرصيد</th></tr></thead>
      <tbody>{ledger.map(entry => <tr key={entry.reference}>
        <th scope="row">{entry.label}</th><td><Value value={entry.movement} /></td><td><Value value={entry.balance} /></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function TrialTable() {
  return <div className="mc2-table-scroll">
    <table className="mc2-table">
      <caption className="mc2-sr">ميزان المراجعة للربع الثاني بالجنيه المصري</caption>
      <thead><tr><th scope="col">الحساب</th><th scope="col">مدين</th><th scope="col">دائن</th></tr></thead>
      <tbody>{trial.map(row => <tr key={row.name}><th scope="row">{row.name}</th><td>{row.debit ? <Value value={row.debit} /> : "—"}</td><td>{row.credit ? <Value value={row.credit} /> : "—"}</td></tr>)}</tbody>
      <tfoot><tr><th scope="row">الإجمالي</th><td><Value value={trialDebit} /></td><td><Value value={trialCredit} /></td></tr></tfoot>
    </table>
  </div>;
}

function JournalTable() {
  return <div className="mc2-table-scroll">
    <table className="mc2-table">
      <caption className="mc2-sr">كل مبلغ معروض يُسجَّل في الطرفين المدين والدائن</caption>
      <thead><tr><th scope="col">القيد</th><th scope="col">مدين</th><th scope="col">دائن</th><th scope="col">المبلغ</th></tr></thead>
      <tbody>{journal.map(entry => <tr key={entry.reference}><th scope="row"><bdi dir="ltr">{entry.reference}</bdi><small>{entry.date}</small></th><td>{entry.debit}</td><td>{entry.credit}</td><td><Value value={entry.amount} /></td></tr>)}</tbody>
    </table>
  </div>;
}

function Distribution({ rows, total }: { rows: readonly (readonly [string, number])[]; total: number }) {
  return <ul className="mc2-distribution">{rows.map(([label, value]) => (
    <li key={label}><div><span>{label}</span><strong><Value value={value} /> <small><bdi dir="ltr">{percent(value / total)}</bdi></small></strong></div>
      <span className="mc2-distribution-track" aria-hidden="true"><i style={{ "--share": `${value / total * 100}%` } as CSSProperties} /></span>
    </li>
  ))}</ul>;
}

function ReportCard({ title, children }: { title: string; children: ReactNode }) {
  return <div className="mc2-report-card"><h4>{title}</h4>{children}</div>;
}

function ReportBody({ report }: { report: Report }) {
  switch (report) {
    case "statements":
      return <><MetricCards /><div className="mc2-report-columns">
        <ReportCard title="قائمة المركز المالي"><AmountRows rows={[["إجمالي الأصول", totalAssets], ["إجمالي الالتزامات", totalLiabilities], ["حقوق الملكية", totalEquity]]} /><p className="mc2-balanced"><CircleCheck /> الأصول = الالتزامات + حقوق الملكية</p></ReportCard>
        <ReportCard title="مقارنة الأداء المالي"><Chart /></ReportCard>
      </div></>;
    case "trial":
      return <><p className="mc2-balanced"><CircleCheck /> إجمالي المدين يساوي إجمالي الدائن</p><TrialTable /></>;
    case "ledger":
      return <><MetricCards metrics={[["الرصيد الافتتاحي", openingBank], ["صافي حركة العينة", closingBank - openingBank], ["الرصيد الختامي", closingBank]]} /><LedgerTable /></>;
    case "journal":
      return <><p className="mc2-report-note">عينة من حركة يونيو. يُثبت المبلغ نفسه في الطرف المدين والدائن.</p><JournalTable /></>;
    case "indicators":
      return <><MetricCards /><div className="mc2-report-columns">
        <ReportCard title="هامش صافي الربح"><p className="mc2-large-value"><bdi dir="ltr">{percent(profit / revenue)}</bdi></p><p className="mc2-report-note">صافي الربح ÷ إجمالي الإيرادات</p></ReportCard>
        <ReportCard title="نمو صافي الربح"><p className="mc2-large-value"><bdi dir="ltr">{percent((profit - previousProfit) / previousProfit)}</bdi></p><p className="mc2-report-note">مقارنةً بالربع السابق</p></ReportCard>
      </div></>;
    case "analysis":
      return <div className="mc2-report-columns"><ReportCard title="تحليل الإيرادات"><Distribution rows={revenueMix} total={revenue} /></ReportCard><ReportCard title="تحليل المصروفات"><Distribution rows={expenseMix} total={expenses} /></ReportCard></div>;
    case "trends":
      return <div className="mc2-report-columns"><ReportCard title="تطور الإيراد والمصروف"><Chart /></ReportCard><ReportCard title="اتجاه صافي الربح"><Chart net /></ReportCard></div>;
    case "management":
      return <><MetricCards /><div className="mc2-report-columns">
        <ReportCard title="مقارنة مع الربع السابق"><AmountRows rows={[["تغير الإيرادات", revenue - previousQuarter.revenue], ["تغير المصروفات", expenses - previousQuarter.expenses], ["تغير صافي الربح", profit - previousProfit]]} /></ReportCard>
        <ReportCard title="موقف الحسابات"><AmountRows rows={[["رصيد البنك", closingBank], ["إجمالي الأصول", totalAssets], ["إجمالي الالتزامات", totalLiabilities]]} /></ReportCard>
      </div></>;
  }
}

export function HeroDashboard() {
  return <figure className="mc2-hero-dashboard">
    <div className="mc2-app-top"><span><LayoutDashboard /> Money Coder</span><span><Building2 /> شركة العرض</span></div>
    <div className="mc2-app-body">
      <div className="mc2-app-rail" aria-hidden="true"><LayoutDashboard /><BarChart3 /><BookOpen /><Wallet /><ShieldCheck /></div>
      <div className="mc2-app-main">
        <div className="mc2-app-heading"><div><small>الربع الثاني · 2026</small><strong>لوحة الأداء المالي</strong></div><span className="mc2-demo-label">بيانات افتراضية</span></div>
        <MetricCards />
        <div className="mc2-app-chart"><strong>الإيرادات والمصروفات</strong><Chart /></div>
        <div className="mc2-app-bottom"><div><BookOpen /><span>دفتر الأستاذ · البنك<strong><Value value={closingBank} /> ج.م</strong></span></div><div><ShieldCheck /><span>Guardian<strong>ملاحظة قيد المراجعة</strong></span></div></div>
      </div>
    </div>
  </figure>;
}

export function ReportingShowcase() {
  const [report, setReport] = useState<Report>("statements");
  const [destination, action] = demoDestinations[report];
  return <section className="mc2-section mc2-reporting" id="reports" aria-labelledby="mc2-reports-title">
    <div className="mc2-shell">
      <div className="mc2-report-intro" data-reveal>
        <div><span className="mc2-kicker"><FileChartColumn /> التقارير المالية</span><h2 id="mc2-reports-title">كل رقم له سياق.</h2></div>
        <p>ابدأ بالقوائم المالية، وارجع إلى ميزان المراجعة أو حركة الحساب لفهم الأرقام. كل المعاينات مبنية على بيانات افتراضية مترابطة.</p>
      </div>
      <div className="mc2-report-selection">
        <ShowcaseTabs id="mc2-report" label="اختر تقريرًا ماليًا" className="mc2-report-tabs" value={report} onChange={setReport} tabs={reportTabs} />
        <div className="mc2-report-stage" data-reveal>
          <div className="mc2-layer mc2-layer-ledger" aria-hidden="true">
            <div className="mc2-layer-details">
              <div className="mc2-layer-heading"><BookOpen /><span>دفتر الأستاذ العام</span></div>
              <p>حركة البنك · يونيو</p><AmountRows rows={ledger.slice(-3).map(entry => [entry.label, entry.movement])} />
              <div className="mc2-layer-heading"><Columns3 /><span>ميزان المراجعة</span></div>
              <AmountRows rows={[["مدين", trialDebit], ["دائن", trialCredit]]} />
            </div>
          </div>
          <div className="mc2-layer mc2-layer-analysis" aria-hidden="true">
            <div className="mc2-layer-details">
              <div className="mc2-layer-heading"><BarChart3 /><span>تحليل الإيرادات</span></div>
              <Distribution rows={revenueMix} total={revenue} />
              <div className="mc2-layer-heading"><BarChart3 /><span>تحليل المصروفات</span></div>
              <Distribution rows={expenseMix} total={expenses} />
            </div>
          </div>
          <div className="mc2-report-window" id="mc2-report-panel" role="tabpanel" aria-labelledby={`mc2-report-${report}`} tabIndex={0}>
            <div className="mc2-report-toolbar"><span><FileChartColumn /> تقارير Money Coder</span><span className="mc2-demo-label">بيانات افتراضية</span></div>
            <div className="mc2-report-content">
              <header><div><small>شركة العرض · الربع الثاني 2026</small><h3>{reportTitles[report]}</h3></div><span className="mc2-currency">ج.م · EGP</span></header>
              <div key={report} className="mc2-report-body"><ReportBody report={report} /></div>
            </div>
          </div>
        </div>
      </div>
      <div className="mc2-report-caption">
        <span>معاينة للربع الثاني · يستخدم العرض بيانات شركة افتراضية أخرى</span>
        <div><Link href={demoReportHref(destination)} prefetch={false}>{action}</Link>
          {report === "statements" && <Link href={demoReportHref("position")} prefetch={false}>افتح المركز المالي في العرض</Link>}
        </div>
      </div>
    </div>
  </section>;
}
