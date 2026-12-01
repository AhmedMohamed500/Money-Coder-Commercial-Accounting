import type { CSSProperties } from "react";
import { Banknote, BookOpen, Building2, ChartColumnIncreasing, ChevronDown, ClipboardCheck, FileText, LayoutGrid, Layers3, ShieldCheck, TrendingUp, Wallet } from "lucide-react";
import { amount, closingBank, expenseMix, expenses, profit, quarter, revenue } from "../premium-v2/report-data";

export function BrandMark() {
  return <span className="mc3-mark" aria-hidden="true"><i /><i /><i /><i /></span>;
}

export function Money({ value }: { value: number }) {
  return <bdi dir="ltr" className="mc3-money">{amount(value)} <small>EGP</small></bdi>;
}

export function MonthlyChart({ compact = false }: { compact?: boolean }) {
  const max = 500_000;
  return <div className={`mc3-monthly${compact ? " mc3-monthly-compact" : ""}`} role="img"
    aria-label={quarter.map(month => `${month.month}: إيرادات ${amount(month.revenue)} ومصروفات ${amount(month.expenses)} جنيه`).join("؛ ")}>
    <div className="mc3-chart-scale" dir="ltr" aria-hidden="true"><span>500k</span><span>375k</span><span>250k</span><span>125k</span><span>0</span></div>
    <div className="mc3-chart-plot" dir="ltr" aria-hidden="true">{quarter.map(month => <div key={month.month}>
      <div><i style={{ height: `${month.revenue / max * 100}%` }} /><i style={{ height: `${month.expenses / max * 100}%` }} /></div>
      <span>{month.month}</span>
    </div>)}</div>
  </div>;
}

const metrics = [
  ["إجمالي الإيرادات", revenue, Layers3, "blue"], ["المصروفات", expenses, ShieldCheck, "purple"],
  ["صافي الربح", profit, Wallet, "mint"], ["رصيد البنك", closingBank, TrendingUp, "green"],
] as const;

const railItems = [
  [LayoutGrid, "لوحة التحكم"], [FileText, "القيود اليومية"], [BookOpen, "دفتر الأستاذ"], [Banknote, "الأرصدة البنكية"],
  [ChartColumnIncreasing, "التقارير"], [ShieldCheck, "Guardian"], [Layers3, "Financial Twin"],
] as const;

const firstExpense = expenseMix[0][1];
const secondExpense = expenseMix[1][1];
const expenseSlices = {
  "--first-slice": `${firstExpense / expenses * 100}%`,
  "--second-slice": `${(firstExpense + secondExpense) / expenses * 100}%`,
} as CSSProperties;

export function DashboardScreen() {
  return <div className="mc3-screen">
    <div className="mc3-screen-rail">
      <div className="mc3-screen-brand" dir="ltr"><BrandMark /><span>Money Coder<small>COMMERCIAL ACCOUNTING</small></span></div>
      {railItems.map(([Icon, label]) => <div key={label}><Icon /><span>{label}</span></div>)}
    </div>
    <div className="mc3-screen-body" dir="rtl">
      <div className="mc3-screen-head"><strong><ChartColumnIncreasing /> لوحة المؤشرات المالية</strong>
        <span>الربع الثاني 2026 <ChevronDown /></span><span><Building2 /> شركة العرض</span></div>
      <div className="mc3-screen-metrics">{metrics.map(([label, value, Icon, tone]) => <div key={label} data-tone={tone}>
        <Icon /><span>{label}</span><bdi dir="ltr">{amount(value)}</bdi><small>EGP</small>
      </div>)}</div>
      <div className="mc3-screen-charts">
        <div><strong>الإيرادات والمصروفات</strong><MonthlyChart /></div>
        <div><strong>هيكل المصروفات</strong><div className="mc3-donut" style={expenseSlices}><bdi dir="ltr">{amount(expenses)} <small>EGP</small></bdi></div>
          <ul>{expenseMix.map(([label]) => <li key={label}><i />{label}</li>)}</ul></div>
      </div>
    </div>
  </div>;
}

export function LayeredScreens() {
  return <div className="mc3-layered" aria-hidden="true">
    <div className="mc3-layer mc3-layer-back"><div><BrandMark /> Money Coder</div><strong>مراجعة المستندات</strong>
      <ul>{["تحقق من البيانات", "مطابقة العملية", "مراجعة القيد", "أثر القيد"].map(text => <li key={text}><ClipboardCheck />{text}</li>)}</ul></div>
    <div className="mc3-layer mc3-layer-mid"><div><BrandMark /> Money Coder</div><strong>اتجاهات الأداء المالي</strong><MonthlyChart compact /></div>
    <div className="mc3-layer mc3-layer-front"><DashboardScreen /></div>
  </div>;
}
