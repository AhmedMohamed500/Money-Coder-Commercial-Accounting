"use client";

import type { Pair } from "@/application/public-trial/guidance";
import { AdjustmentCenter, BudgetCenter, FinancialClose } from "./intelligence-planning";
import { IntelligenceStatements, type IntelligenceProps, type StatementView } from "./intelligence-reports";
import { localized } from "./labels";
import { AnnualAdjustments, AnnualCloseCenter, YearComparison } from "./annual-workspace";

export type IntelligenceTab = "close" | "adjustments" | "budgets" | "annual" | "comparison" | "provisions" | StatementView;
export const intelligenceTabs: Record<IntelligenceTab, Pair> = {
  close: ["الإقفال والرقابة", "Close and controls"], adjustments: ["التسويات", "Adjustments"], budgets: ["الموازنات", "Budgets"],
  "adjusted-trial": ["ميزان المراجعة المعدّل", "Adjusted trial balance"], "cash-flow": ["التدفقات النقدية", "Cash flows"],
  equity: ["التغيرات في حقوق الملكية", "Changes in equity"], analysis: ["التحليل المالي", "Financial analysis"],
  annual: ["الإقفال السنوي", "Annual close"], comparison: ["مقارنة السنوات", "Year comparison"],
  provisions: ["المخصصات والعكس المجدول", "Provisions and scheduled reversals"],
};

export function IntelligenceCenter({ tab, choose, ...props }: IntelligenceProps & { tab: IntelligenceTab; choose(tab: IntelligenceTab): void }) {
  const { t } = props;
  return <div className="finance-v6">
    <nav aria-label={t("التخطيط والقوائم المالية", "Planning and statements")} className="trial-actions finance-print-hide">
      {(Object.keys(intelligenceTabs) as IntelligenceTab[]).map(key => <button type="button" key={key} aria-pressed={tab === key}
        className={tab === key ? undefined : "trial-secondary"} onClick={() => choose(key)}>{localized(t, intelligenceTabs[key])}</button>)}
    </nav>
    {tab === "close" ? <FinancialClose {...props}/> : tab === "adjustments" ? <AdjustmentCenter {...props}/> : tab === "budgets" ? <BudgetCenter {...props}/>
      : tab === "annual" ? <AnnualCloseCenter {...props}/> : tab === "comparison" ? <YearComparison {...props}/> : tab === "provisions" ? <AnnualAdjustments {...props}/>
      : <IntelligenceStatements {...{ props }} view={tab}/>}
  </div>;
}
