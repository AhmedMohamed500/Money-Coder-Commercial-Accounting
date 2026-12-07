"use client";

import { useState, type ReactNode } from "react";
import { buildReportCenter, trialColumns } from "@/application/demo/report-center";
import { activeCompany, decimal, type Trial } from "@/application/public-trial/ledger";
import { intelligence, latestFinancialYear, reportPeriod, scopedAccounts, type FlowGroup, type Span } from "@/application/public-trial/v7-book";
import { annualSpan, yearEnd } from "@/application/public-trial/annual-close";
import { cashFlowStatement, equityStatement, financialIndicators, flowGroups, setCashAccounts, setFlowClassification } from "@/application/public-trial/v7-reporting";
import { validFinanceDate } from "@/application/public-trial/v6-math";
import { AccountField, FinanceExport, FinanceForm, FinanceMetrics, FinanceTable, JournalLink, formText, money } from "./finance-v6-ui";
import type { Apply } from "./guided-views";
import { localized, type Translate } from "./labels";
import type { Pair } from "@/application/public-trial/guidance";

export type IntelligenceProps = { state: Trial; t: Translate; busy: boolean; apply: Apply; openJournal(id: string): void };
export type StatementView = "cash-flow" | "equity" | "adjusted-trial" | "analysis";
const groupLabels: Record<FlowGroup, Pair> = { operating: ["تشغيلية", "Operating"], investing: ["استثمارية", "Investing"], financing: ["تمويلية", "Financing"] };

export function ReportPanel({ props, span, title, name, headers, rows, children }: {
  props: IntelligenceProps; span: Span; title: string; name: string; headers: string[]; rows: string[][]; children?: ReactNode;
}) {
  const { t, state } = props;
  return <section className="trial-card intelligence-report">
    <header><div><p className="trial-kicker">Money Coder V7 · {t("بيانات افتراضية", "Fictional data")}</p>
      <h2>{title}</h2><p>{activeCompany(state)?.name} · <bdi>{span.from} / {span.through} · EGP</bdi></p></div>
      <FinanceExport {...{ name, headers, rows, t }} context={[[title, "Money Coder V7"], [t("الشركة", "Company"), activeCompany(state)?.name ?? ""],
        [t("الفترة", "Period"), `${span.from} / ${span.through}`], [t("العملة", "Currency"), "EGP"], [t("تاريخ الاستخراج", "Generated"), new Date().toISOString().slice(0, 10)],
        [t("بيانات افتراضية", "Fictional data"), ""]]}/></header>
    <FinanceTable headers={headers} rows={rows.map(row => row.map((cell, index) => index ? <bdi key={index}>{cell}</bdi> : cell))}
      empty={t("لا توجد حركة مرحّلة في الفترة.", "No posted activity in this period.")}/>
    {children}
  </section>;
}

function CashStatement({ props, span }: { props: IntelligenceProps; span: Span }) {
  const { state, t, apply, busy, openJournal } = props;
  const book = intelligence(state), data = cashFlowStatement(state, span);
  const assets = scopedAccounts(state).filter(account => account.type === "ASSET" && account.active && account.normalBalance === "DEBIT");
  const names = (group: FlowGroup) => localized(t, groupLabels[group]);
  const headers = [t("البيان", "Description"), t("القيمة (ج.م.)", "Amount (EGP)")];
  const rows = [
    [t("النقدية وما في حكمها أول الفترة", "Opening cash and equivalents"), decimal(data.opening)],
    ...data.categories.map(row => [names(row.group), decimal(row.minor)]),
    [t("تدفقات تحتاج تصنيفًا", "Cash flows needing classification"), decimal(data.unclassified.reduce((sum, row) => sum + row.minor, 0))],
    [t("صافي الحركة", "Net cash movement"), decimal(data.net)],
    [t("النقدية وما في حكمها آخر الفترة", "Closing cash and equivalents"), decimal(data.closing)],
    [t("فرق المطابقة", "Reconciliation difference"), decimal(data.difference)],
  ];
  const indirect = data.indirect;
  const indirectRows = indirect ? [
    [t("نتيجة الفترة", "Period profit or loss"), decimal(indirect.profit)],
    [t("الإهلاك غير النقدي", "Non-cash depreciation"), decimal(indirect.depreciationAdjustment)],
    [t("باقي تسويات نتيجة القيود غير النقدية", "Other non-cash profit adjustments"), decimal(indirect.otherNonCashAdjustment)],
    [t("فروق توقيت ومقابلات التشغيل", "Operating timing and counterpart adjustments"), decimal(indirect.operatingTiming)],
    [t("أثر القيود الاستثمارية والتمويلية على النتيجة", "Profit effects of investing and financing entries"), decimal(indirect.nonOperatingResult)],
    [t("صافي التدفقات التشغيلية", "Net operating cash flow"), decimal(indirect.operating)],
    [t("الفرق مع الطريقة المباشرة", "Difference from direct method"), decimal(indirect.difference)],
  ] : [];
  return <>
    <section className="trial-card finance-print-hide"><h2>{t("حسابات النقدية والتصنيف", "Cash accounts and classification")}</h2>
      <p>{t("حدد حسابات النقدية وما في حكمها، وراجع تصنيف التدفقات قبل استخدام القائمة. التحويل بين الحسابات المحددة يستبعد تلقائيًا.",
        "Choose cash and equivalents and review classifications before using the statement. Transfers within the selected accounts are excluded.")}</p>
      <details open={!book.cashAccounts.length}><summary>{t("إعداد حسابات النقدية", "Configure cash accounts")}</summary>
        <FinanceForm {...{ busy, t }} button={t("حفظ حسابات النقدية", "Save cash accounts")} onSave={form => void apply(next => setCashAccounts(next, form.getAll("cash").map(String)))}>
          {assets.map(account => <label key={account.id}><span><input type="checkbox" name="cash" value={account.id} defaultChecked={book.cashAccounts.includes(account.id)}/> {account.code} · {account.name}</span></label>)}
        </FinanceForm>
      </details>
      <details><summary>{t("تصنيف الحسابات المقابلة", "Map counterpart accounts")}</summary>
        <FinanceForm {...{ busy, t }} button={t("حفظ تصنيف الحساب", "Save account classification")} onSave={form => void apply(next => setFlowClassification(next, "account", formText(form, "target"), formText(form, "group") as FlowGroup | ""))}>
          <AccountField accounts={scopedAccounts(state).filter(account => !book.cashAccounts.includes(account.id))} name="target" label={t("الحساب المقابل", "Counterpart account")}/>
          <label>{t("التصنيف", "Classification")}<select name="group"><option value="">{t("إزالة التصنيف", "Clear classification")}</option>
            {flowGroups.map(group => <option key={group} value={group}>{names(group)}</option>)}</select></label>
        </FinanceForm>
      </details>
      {data.entries.length > 0 && <details><summary>{t("مراجعة قيود التدفقات", "Review cash-flow journals")} · {data.unclassified.length}</summary>
        <FinanceTable headers={[t("القيد", "Journal"), t("المبلغ", "Amount"), t("التصنيف", "Classification")]}
          rows={data.entries.map(({ entry, minor, mixed, classification }) => [<JournalLink key={entry.id} entryId={entry.id} {...{ state, t, openJournal }}/>, money(minor),
            mixed ? t("قيد مختلط · يلزم فصل حركات النقد", "Mixed entry · separate the cash movements") :
              <select key={entry.id} aria-label={`${t("تصنيف القيد", "Classify journal")} ${entry.reference}`} value={book.flowOverrides[entry.id] ?? ""} disabled={busy}
                onChange={event => { const selected = event.target.value as FlowGroup | ""; void apply(next => setFlowClassification(next, "journal", entry.id, selected)); }}>
                <option value="">{classification ? names(classification) + t(" · من الخريطة", " · from mappings") : t("غير مصنف", "Unclassified")}</option>
                {flowGroups.map(group => <option key={group} value={group}>{names(group)}</option>)}</select>])} empty="—"/>
      </details>}
    </section>
    {book.cashAccounts.length ? <>
      <ReportPanel {...{ props, span, headers, rows }} title={t("قائمة التدفقات النقدية · الطريقة المباشرة", "Cash flow statement · direct method")} name="v7-cash-flow-direct">
        {!data.ready && <p role="status">{t("القائمة للمراجعة. افحص التصنيفات وفروق المطابقة قبل اعتمادها.", "Review classifications and reconciliation differences before relying on this draft.")}</p>}
      </ReportPanel>
      {indirect && <ReportPanel {...{ props, span, headers }} rows={indirectRows} title={t("تسوية التدفق التشغيلي · الطريقة غير المباشرة", "Operating cash reconciliation · indirect method")} name="v7-cash-flow-indirect"/>}
    </> : <p role="status">{t("اختر حسابات النقدية لعرض القائمة.", "Choose the cash accounts to generate the statement.")}</p>}
  </>;
}

const measures: [keyof ReturnType<typeof financialIndicators>, Pair, Pair, "ratio" | "percent"][] = [
  ["current", ["نسبة التداول", "Current ratio"], ["الأصول المتداولة ÷ الالتزامات المتداولة", "Current assets ÷ current liabilities"], "ratio"],
  ["quick", ["السيولة السريعة", "Quick ratio"], ["النقدية المختارة والذمم المدينة التجارية ÷ الالتزامات المتداولة", "Selected cash and trade receivables ÷ current liabilities"], "ratio"],
  ["gross", ["هامش مجمل الربح", "Gross margin"], ["الإيرادات ناقص تكلفة المبيعات ÷ الإيرادات", "(Revenue − cost of sales) ÷ revenue"], "percent"],
  ["operating", ["هامش التشغيل", "Operating margin"], ["الإيرادات ناقص تكلفة المبيعات والمصروفات التشغيلية ÷ الإيرادات", "(Revenue − cost of sales − operating expenses) ÷ revenue"], "percent"],
  ["net", ["هامش صافي الربح", "Net margin"], ["نتيجة الفترة ÷ الإيرادات", "Period profit ÷ revenue"], "percent"],
  ["roa", ["العائد على الأصول", "Return on assets"], ["نتيجة الفترة ÷ متوسط أصول أول وآخر الفترة", "Period profit ÷ average opening and closing assets"], "percent"],
  ["roe", ["العائد على حقوق الملكية", "Return on equity"], ["نتيجة الفترة ÷ متوسط حقوق الملكية الموجبة", "Period profit ÷ average positive equity"], "percent"],
  ["stockTurnover", ["دوران المخزون", "Inventory turnover"], ["تكلفة المبيعات ÷ متوسط المخزون", "Cost of sales ÷ average inventory"], "ratio"],
  ["customerTurnover", ["دوران العملاء", "Receivables turnover"], ["صافي الفواتير الآجلة شامل الضريبة ÷ متوسط الذمم المدينة", "Net credit invoices including tax ÷ average trade receivables"], "ratio"],
  ["supplierTurnover", ["دوران الموردين", "Payables turnover"], ["صافي المشتريات الآجلة شامل الضريبة ÷ متوسط الذمم الدائنة", "Net credit purchases including tax ÷ average trade payables"], "ratio"],
  ["debtToEquity", ["الالتزامات إلى حقوق الملكية", "Liabilities-to-equity"], ["الالتزامات ÷ حقوق الملكية الموجبة", "Liabilities ÷ positive equity"], "ratio"],
  ["liabilitiesToAssets", ["الالتزامات إلى الأصول", "Liabilities-to-assets"], ["الالتزامات ÷ الأصول", "Liabilities ÷ assets"], "percent"],
];

export function IntelligenceStatements({ props, view }: { props: IntelligenceProps; view: StatementView }) {
  const { state, t } = props, company = activeCompany(state)!;
  const latest = latestFinancialYear(state);
  const [from, setFrom] = useState(annualSpan(state, latest).from), [through, setThrough] = useState(yearEnd(latest));
  const span = { from, through };
  const valid = validFinanceDate(from) && validFinanceDate(through) && from >= company.openingDate && through >= from && through <= yearEnd(latest);
  const controls = <section className="trial-card finance-print-hide"><div className="finance-fields">
    <label>{t("بداية التقرير", "Report start")}<input type="date" min={company.openingDate} max={through} value={from} onChange={event => setFrom(event.target.value)}/></label>
    <label>{t("نهاية التقرير", "Report end")}<input type="date" min={from} max={yearEnd(latest)} value={through} onChange={event => setThrough(event.target.value)}/></label>
  </div></section>;
  if (!valid) return <>{controls}<p role="alert">{t("اختر نطاقًا صحيحًا داخل السنة المالية.", "Choose a valid range within the financial year.")}</p></>;
  if (view === "cash-flow") return <>{controls}<CashStatement {...{ props, span }}/></>;
  if (view === "equity") {
    const item = equityStatement(state, span);
    const headers = [t("حساب حقوق الملكية", "Equity account"), t("أول الفترة", "Opening"), t("الزيادات", "Increases"), t("الانخفاضات", "Decreases"), t("آخر الفترة", "Closing")];
    const rows = [...item.rows.map(row => [row.account.code + " · " + row.account.name, ...[row.opening, row.increases, row.decreases, row.closing].map(decimal)]),
      [t("نتائج الدفتر التراكمية", "Cumulative ledger results"), decimal(item.openingNetResult), decimal(Math.max(0, item.profit) + Math.max(0, -item.transfer)), decimal(Math.max(0, -item.profit) + Math.max(0, item.transfer)), decimal(item.openingNetResult + item.profit - item.transfer)],
      [t("حقوق الملكية المطابقة للمركز المالي", "Equity reconciled to financial position"), decimal(item.opening), "—", "—", decimal(item.closing)]];
    return <>{controls}<ReportPanel {...{ props, span, headers, rows }} name="v7-equity" title={t("قائمة التغيرات في حقوق الملكية", "Statement of changes in equity")}>
      <p>{t("فرق المطابقة", "Reconciliation difference")} <bdi>{money(item.difference)}</bdi></p>
    </ReportPanel></>;
  }
  if (view === "adjusted-trial") {
    const report = buildReportCenter(state, state.companyId, reportPeriod(state, span));
    const headers = [t("الحساب", "Account"), t("افتتاحي مدين", "Opening debit"), t("افتتاحي دائن", "Opening credit"),
      t("حركة مدين", "Debit movement"), t("حركة دائن", "Credit movement"), t("ختامي مدين", "Closing debit"), t("ختامي دائن", "Closing credit")];
    const rows = [...report.trial.map(row => [row.account.code + " · " + row.account.name, ...trialColumns.map(column => decimal(row[column]))]),
      [t("الإجمالي", "Total"), ...report.trialTotals.map(decimal)]];
    return <>{controls}<ReportPanel {...{ props, span, headers, rows }} name="v7-adjusted-trial" title={t("ميزان المراجعة المعدّل", "Adjusted trial balance")}>
      <p>{t("يشمل القيود المعدّلة المرحّلة. القيود المعلّقة تظهر في مركز الإقفال.", "Includes posted adjustments. Pending journals appear in Financial Close.")}</p>
    </ReportPanel></>;
  }
  const stats = financialIndicators(state, span);
  const headers = [t("المؤشر", "Indicator"), t("النتيجة", "Value"), t("طريقة الحساب", "Calculation")];
  const rows = [[t("رأس المال العامل", "Working capital"), money(stats.workingCapital), t("الأصول المتداولة − الالتزامات المتداولة", "Current assets − current liabilities")],
    ...measures.map(([key, label, formula, kind]) => { const value = stats[key]; return [localized(t, label), value === null ? "—" :
      kind === "percent" ? (value * 100).toFixed(2) + "%" : value.toFixed(2), localized(t, formula)]; })];
  return <>{controls}<ReportPanel {...{ props, span, headers, rows }} name="v7-analysis" title={t("التحليل المالي", "Financial analysis")}>
    <FinanceMetrics rows={[[t("الأصول المتداولة", "Current assets"), money(stats.currentAssets)], [t("الالتزامات المتداولة", "Current liabilities"), money(stats.currentLiabilities)]]}/>
    <p>{t("تشير الشرطة إلى أن البيانات أو المقام لا يسمحان بحساب المؤشر. نتائج الفترات الجزئية تخص الفترة المختارة.",
      "A dash means that inputs or a usable denominator are missing. Partial-period results refer to the selected period.")}</p>
  </ReportPanel></>;
}
