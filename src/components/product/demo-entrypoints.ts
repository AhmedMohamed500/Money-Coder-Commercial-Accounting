import type { DemoSection } from "@/domain/demo/types";

export const reportViews = ["income", "position", "trial", "ledger", "journal", "kpi"] as const;
export type ReportView = typeof reportViews[number];

export const clientTour = [
  {
    id: "overview", section: "overview",
    title: ["تجربة المنتج", "Product demo"],
    detail: ["اختر شركة العرض من الشريط العلوي. سنبدأ بقيد ثم نتتبّع أثره على الحسابات والتقارير.", "Choose a demo company from the top bar. Start with a journal entry and follow it into the accounts and reports."],
  },
  {
    id: "journal", section: "reports", report: "journal",
    title: ["دفتر اليومية", "Journal report"],
    detail: ["افتح مرجع القيد JV-0041 لمراجعة طرفَي عملية البيع في الحسابات المدينة والدائنة.", "Open reference JV-0041 to inspect both sides of a sale and see the debit and credit accounts."],
  },
  {
    id: "ledger", section: "reports", report: "ledger", accountCode: "1120",
    title: ["دفتر الأستاذ", "General ledger"],
    detail: ["تتبّع القيد نفسه في حساب العملاء. افتح المرجع من الأستاذ لمراجعة القيد الأصلي.", "Follow the same entry in accounts receivable. Open its reference from the ledger to inspect the original entry."],
  },
  {
    id: "trial", section: "reports", report: "trial",
    title: ["ميزان المراجعة", "Trial balance"],
    detail: ["قارن إجماليات المدين والدائن للأرصدة الافتتاحية والحركة والأرصدة الختامية. اختر أي حساب لتتبّع حركته.", "Compare debit and credit totals for opening balances, movements and closing balances. Select any account to trace its activity."],
  },
  {
    id: "statements", section: "reports", report: "income",
    title: ["القوائم المالية", "Financial statements"],
    detail: ["راجع نتيجة الفترة في قائمة الدخل، ثم افتح المركز المالي لمراجعة الأصول والالتزامات وحقوق الملكية. يمكنك تنزيل CSV أو حفظ PDF.", "Review the period result in the income statement, then open Financial Position to see assets, liabilities and equity. Download CSV or save a PDF."],
  },
  {
    id: "guardian", section: "guardian",
    title: ["رقابة Guardian", "Guardian controls"],
    detail: ["افتح دليلًا افتراضيًا لمراجعة سبب الملاحظة ومصدرها. تُنشئ المعاينة لقطة من عينة مدمجة وتشغّل الضوابط القائمة دون ترحيل أي قيد.", "Open a synthetic finding to review what triggered it and inspect its evidence. The preview snapshots a built-in sample and runs the existing controls without posting any journal entry."],
  },
] as const satisfies ReadonlyArray<{
  id: string; section: DemoSection; report?: ReportView; accountCode?: string;
  title: readonly [string, string]; detail: readonly [string, string];
}>;

export type TourStep = typeof clientTour[number];
export const tourFragment = (step: TourStep["id"]) => "#tour-" + step;
export const demoTourHref = (step: TourStep["id"] = "overview") => "/demo" + tourFragment(step);
export const demoReportHref = (report: ReportView) => "/demo#report-" + report;

export type DemoEntrypoint = {
  key: string;
  section: DemoSection;
  tour?: TourStep;
  report?: ReportView;
  accountCode?: string;
};

export function parseDemoEntrypoint(fragment: string): DemoEntrypoint | null {
  const tour = clientTour.find(step => tourFragment(step.id) === fragment);
  if (tour) return {
    key: fragment, section: tour.section, tour,
    report: "report" in tour ? tour.report : undefined,
    accountCode: "accountCode" in tour ? tour.accountCode : undefined,
  };
  const report = reportViews.find(view => "#report-" + view === fragment);
  return report ? { key: fragment, section: "reports", report } : null;
}
