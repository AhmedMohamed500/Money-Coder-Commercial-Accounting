"use client";

import { useState } from "react";
import { activeCompany, decimal, parseAmount } from "@/application/public-trial/ledger";
import { financeBook } from "@/application/public-trial/finance-book";
import { intelligence, latestFinancialYear, scopedAccounts, type AdjustmentKind } from "@/application/public-trial/v7-book";
import { annualSpan } from "@/application/public-trial/annual-close";
import { addAdjustment, adjustmentRows, approveBudget, budgetActuals, cancelAdjustment, createBudget, draftAdjustment, setBudgetLine } from "@/application/public-trial/v7-planning";
import { approveClose, closePeriods, closeReadiness, manualCloseItems, reopenClose, type CloseCycle } from "@/application/public-trial/v7-close";
import { AccountField, FinanceForm, FinanceMetrics, FinanceTable, JournalLink, Options, formText, money } from "./finance-v6-ui";
import { ReportPanel, type IntelligenceProps } from "./intelligence-reports";
import { localized } from "./labels";
import type { Pair } from "@/application/public-trial/guidance";

const plans: Record<AdjustmentKind, Pair> = {
  prepaid: ["مصروفات مدفوعة مقدمًا", "Prepaid expenses"], deferred: ["إيرادات مؤجلة", "Deferred revenue"],
  "accrued-expense": ["مصروفات مستحقة", "Accrued expenses"], "accrued-revenue": ["إيرادات مستحقة", "Accrued revenue"],
};
export const closeCheckNames: Record<string, Pair> = {
  cash: ["مطابقة النقدية", "Cash reconciled"], bank: ["مطابقة البنك", "Bank reconciled"],
  customers: ["مطابقة العملاء", "Customers reconciled"], suppliers: ["مطابقة الموردين", "Suppliers reconciled"],
  inventory: ["مطابقة المخزون", "Inventory reconciled"], "fixed-assets": ["مطابقة الأصول", "Fixed assets reconciled"],
  depreciation: ["مراجعة الإهلاك", "Depreciation reviewed"], "accrued-expenses": ["المصروفات المستحقة", "Accrued expenses reviewed"],
  "prepaid-expenses": ["المصروفات المقدمة", "Prepaid expenses reviewed"], "accrued-revenue": ["الإيرادات المستحقة", "Accrued revenue reviewed"],
  "deferred-revenue": ["الإيرادات المؤجلة", "Deferred revenue reviewed"], tax: ["الحسابات الضريبية", "Tax accounts reviewed"],
  clearing: ["حسابات المقاصة", "Clearing accounts reviewed"], suspense: ["الحسابات المعلّقة", "Suspense accounts reviewed"],
  unposted: ["القيود غير المرحّلة", "Unposted journals reviewed"], "trial-balance": ["ميزان المراجعة", "Trial balance reviewed"],
  statements: ["القوائم المالية", "Financial statements reviewed"], guardian: ["ملاحظات Guardian", "Guardian findings reviewed"],
};
const issueNames: Record<string, Pair> = {
  unposted: ["قيد غير مرحّل", "Unposted journal"], unbalanced: ["قيد غير متوازن", "Unbalanced journal"], period: ["فترة القيد غير صحيحة", "Journal period mismatch"],
  "trial-balance": ["فرق ميزان المراجعة", "Trial balance difference"], equity: ["فرق حقوق الملكية", "Equity difference"], "cash-flow": ["فرق التدفقات النقدية", "Cash flow difference"],
  "cash-classification": ["تصنيف تدفق غير مؤكد", "Unconfirmed cash-flow classification"], "cash-accounts": ["حسابات النقدية غير محددة", "Cash accounts not configured"],
  "asset-difference": ["فرق مطابقة الأصل", "Asset reconciliation difference"], bank: ["كشف البنك غير معتمد للفترة", "No finalized bank statement for this period end"],
  depreciation: ["إهلاك مستحق غير مرحّل", "Depreciation due"], "inventory-difference": ["فرق مطابقة المخزون", "Inventory reconciliation difference"],
  customers: ["فرق ذمم مدينة", "Receivables difference"], suppliers: ["فرق ذمم دائنة", "Payables difference"], "trade-reconciliation": ["فرق حساب تجاري", "Trade control account difference"],
  clearing: ["فرق حساب المقاصة", "Clearing reconciliation difference"], "clearing-open": ["رصيد مقاصة قيد التسوية", "Open clearing balance"],
  recognition: ["تسوية مستحقة غير مثبتة", "Recognition due"], "unallocated-expense": ["مصروف غير موزع", "Unallocated expense"],
  "unassigned-branch": ["نشاط دون فرع", "Activity without branch"], "over-budget": ["تجاوز موازنة مركز", "Cost center budget overrun"],
  "possible-duplicate-bank-charge": ["احتمال تكرار رسوم بنك", "Possible duplicate bank charge"],
  "provision-difference": ["فرق مطابقة المخصصات", "Provision reconciliation difference"],
  "scheduled-reversal": ["قيد عكسي مجدول مستحق", "Scheduled reversal due"],
};

function DimensionFields({ state, t }: Pick<IntelligenceProps, "state" | "t">) {
  const finance = financeBook(state);
  return <>
    <label>{t("الفرع", "Branch")}<select name="branch"><option value="">—</option><Options records={finance.branches.filter(row => row.active)}/></select></label>
    <label>{t("مركز التكلفة", "Cost center")}<select name="center"><option value="">—</option><Options records={finance.centers.filter(row => row.active)}/></select></label>
  </>;
}

export function AdjustmentCenter({ state, t, busy, apply, openJournal }: IntelligenceProps) {
  const book = intelligence(state), company = activeCompany(state)!;
  const [kind, setKind] = useState<AdjustmentKind>("prepaid");
  const [selection, setSelection] = useState("");
  const accountTypes: Record<AdjustmentKind, [string, string]> = { prepaid: ["EXPENSE", "ASSET"], deferred: ["LIABILITY", "REVENUE"],
    "accrued-expense": ["EXPENSE", "LIABILITY"], "accrued-revenue": ["ASSET", "REVENUE"] };
  const selected = book.adjustments.find(row => row.id === selection) ?? book.adjustments[0];
  const schedule = selected ? adjustmentRows(state, selected) : undefined;
  const accounts = scopedAccounts(state).filter(row => row.active);
  const originals = state.journals.filter(row => row.organizationId === state.companyId && row.status === "POSTED" && row.source !== "REVERSAL");
  return <>
    <section className="trial-card"><h2>{t("مركز التسويات المحاسبية", "Accounting Adjustment Center")}</h2>
      <p>{t("مواعيد الاعتراف تعطي مقترح قيد للمراجعة. بعد الترحيل راجع أثره على الدفتر. سداد الالتزام يستخدم حساب الالتزام نفسه.",
        "Recognition produces a journal proposal for review. After posting, inspect the ledger impact. Settle accruals against the liability account.")}</p>
      <details open={!selected} className="finance-print-hide"><summary>{t("إضافة جدول تسوية", "Add adjustment schedule")}</summary>
        <FinanceForm {...{ t, busy }} button={t("حفظ جدول التسوية", "Save adjustment schedule")} onSave={form => {
          let id = "";
          void apply(next => { id = addAdjustment(next, { kind, reference: formText(form, "reference"), sourceJournalId: formText(form, "source"),
            from: formText(form, "from"), through: formText(form, "through"), debitId: formText(form, "debit"), creditId: formText(form, "credit"),
            total: parseAmount(formText(form, "amount")), branchId: formText(form, "branch"), centerId: formText(form, "center") }).id; }, () => setSelection(id));
        }}>
          <label>{t("نوع التسوية", "Adjustment type")}<select value={kind} onChange={event => setKind(event.target.value as AdjustmentKind)}>
            {Object.entries(plans).map(([value, label]) => <option key={value} value={value}>{localized(t, label)}</option>)}</select></label>
          <label>{t("مرجع الإثبات", "Supporting reference")}<input name="reference" required maxLength={120}/></label>
          <label>{t("المبلغ الأصلي (ج.م.)", "Original amount (EGP)")}<input name="amount" inputMode="decimal" required/></label>
          <label>{t("بداية الاعتراف", "Recognition start")}<input name="from" type="date" min={company.openingDate} required/></label>
          <label>{t("نهاية الاعتراف", "Recognition end")}<input name="through" type="date" min={company.openingDate} required/></label>
          <AccountField key={kind+"debit"} accounts={accounts.filter(row => row.type === accountTypes[kind][0])} name="debit" label={t("حساب مدين", "Debit account")}/>
          <AccountField key={kind+"credit"} accounts={accounts.filter(row => row.type === accountTypes[kind][1])} name="credit" label={t("حساب دائن", "Credit account")}/>
          {(kind === "prepaid" || kind === "deferred") && <label>{t("قيد المبلغ الأصلي المرحّل", "Posted original journal")}<select name="source" required><option value="">—</option>
            {originals.map(entry => <option key={entry.id} value={entry.id}>{entry.reference} · {entry.memo}</option>)}</select></label>}
          <DimensionFields {...{ state, t }}/>
        </FinanceForm>
      </details>
      {selected && schedule && <>
        <label>{t("جدول التسوية", "Adjustment schedule")}<select value={selected.id} onChange={event => setSelection(event.target.value)}>
          {book.adjustments.map(row => <option value={row.id} key={row.id}>{row.reference}</option>)}</select></label>
        <FinanceMetrics rows={[[t("المبلغ الأصلي", "Original amount"), money(selected.total)], [t("المثبت", "Recognized"), money(schedule.realized)],
          [t("المتبقي", "Remaining"), money(schedule.remaining)]]}/>
        {selected.canceled ? <p>{t("أُلغي الجدول", "Schedule canceled")} · {selected.canceled}</p> :
          <FinanceTable headers={[t("التاريخ", "Date"), t("المدين", "Debit"), t("الدائن", "Credit"), t("المبلغ", "Amount"), t("الحالة", "Status")]}
            rows={schedule.rows.map(row => [row.date, accounts.find(item => item.id === selected.debitId)?.name ?? "—", accounts.find(item => item.id === selected.creditId)?.name ?? "—", money(row.minor),
              row.entry ? <JournalLink key={row.entry.id} entryId={row.entry.id} {...{ state, t, openJournal }}/> : row.minor > 0 ?
                <button key={row.date} type="button" className="trial-secondary" disabled={busy} onClick={() => void apply(next => { draftAdjustment(next, selected.id, row.date); })}>{t("إنشاء مسودة", "Create draft")}</button> : "—"])} empty="—"/>}
        {!selected.canceled && !selected.journals.length && <details className="finance-print-hide"><summary>{t("إلغاء جدول قبل إنشاء قيود", "Cancel schedule before creating journals")}</summary>
          <FinanceForm {...{ t, busy }} button={t("حفظ الإلغاء", "Record cancellation")} onSave={form => void apply(next => cancelAdjustment(next, selected.id, formText(form, "reason")))}>
            <label>{t("السبب", "Reason")}<input name="reason" minLength={5} required/></label>
          </FinanceForm></details>}
      </>}
    </section>
  </>;
}

export function BudgetCenter(props: IntelligenceProps) {
  const { state, t, busy, apply } = props, company = activeCompany(state)!;
  const book = intelligence(state);
  const [selection, setSelection] = useState("");
  const selected = book.budgets.find(row => row.id === selection) ?? book.budgets.at(-1);
  const span = annualSpan(state, latestFinancialYear(state));
  const fiscalMonths = state.financialPeriods.filter(row => row.organizationId === state.companyId && row.endsAt >= company.openingDate);
  const accounts = scopedAccounts(state).filter(row => row.active && (["REVENUE", "EXPENSE"].includes(row.type) || row.statementGroup === "NON_CURRENT_ASSET" && row.normalBalance === "DEBIT"));
  const finance = financeBook(state);
  const add = (title: string, replaces?: string) => { let id = ""; void apply(next => { id = createBudget(next, title, replaces).id; }, () => setSelection(id)); };
  const headers = [t("الشهر", "Month"), t("الحساب", "Account"), t("الفرع", "Branch"), t("المركز", "Cost center"), t("الموازنة", "Budget"), t("الفعلي", "Actual"), t("الانحراف", "Variance"), t("الأثر", "Effect")];
  const rows = selected ? budgetActuals(state, selected.id, span).map(row => [row.month, row.account.code + " · " + row.account.name,
    finance.branches.find(branch => branch.id === row.branchId)?.name ?? "—", finance.centers.find(center => center.id === row.centerId)?.name ?? "—",
    decimal(row.minor), decimal(row.actual), decimal(row.variance), row.favorable === null ? "—" : row.favorable ? t("ملائم", "Favorable") : t("غير ملائم", "Unfavorable")]) : [];
  return <>
    <section className="trial-card finance-print-hide"><h2>{t("مركز الموازنات", "Budget Center")}</h2>
      <p>{t("أنشئ موازنة سنوية ببنود شهرية. يوضح الانحراف الفعلي ناقص المخطط. المقارنة بالأبعاد تستخدم الوسوم الصريحة المسندة إلى القيود.",
        "Build an annual budget from monthly lines. Variance is actual less plan. Dimensional comparisons use explicit tags on journal lines.")}</p>
      <details open={!selected}><summary>{t("إنشاء نسخة موازنة", "Create budget version")}</summary>
        <FinanceForm {...{ t, busy }} button={t("إنشاء موازنة", "Create budget")} onSave={form => add(formText(form, "title"))}>
          <label>{t("عنوان النسخة", "Version title")}<input name="title" maxLength={120} required/></label>
        </FinanceForm>
      </details>
      {selected && <><label>{t("نسخة الموازنة", "Budget version")}<select value={selected.id} onChange={event => setSelection(event.target.value)}>
        {book.budgets.map(row => <option key={row.id} value={row.id}>{row.title} · {row.approvedAt ? t("معتمدة", "Approved") : t("مسودة", "Draft")}</option>)}</select></label>
        {selected.approvedAt ? <>
          <p>{t("اعتماد", "Approved by")} {selected.approvedBy} · <bdi>{selected.approvedAt.slice(0, 10)}</bdi></p>
          {!book.budgets.some(row => row.replaces === selected.id) && <button type="button" disabled={busy} onClick={() => add(selected.title.slice(0, 100) + t(" · مراجعة", " · Revision"), selected.id)}>{t("إنشاء مراجعة", "Create revision")}</button>}
        </> : <>
          <FinanceForm {...{ t, busy }} button={t("حفظ بند شهري", "Save monthly budget line")} onSave={form => void apply(next => setBudgetLine(next, selected.id, {
            month: formText(form, "month"), accountId: formText(form, "account"), minor: parseAmount(formText(form, "amount")),
            branchId: formText(form, "branch"), centerId: formText(form, "center"),
          }))}>
            <label>{t("الشهر", "Month")}<select name="month" required>{fiscalMonths.map(row => <option key={row.id} value={row.startsAt.slice(0, 7)}>{row.name}</option>)}</select></label>
            <AccountField {...{ accounts }} name="account" label={t("حساب الموازنة", "Budget account")}/>
            <label>{t("المبلغ المخطط (ج.م.)", "Budget amount (EGP)")}<input name="amount" inputMode="decimal" required/></label>
            <DimensionFields {...{ state, t }}/>
          </FinanceForm>
          {selected.lines.length > 0 && <FinanceForm {...{ t, busy }} button={t("اعتماد النسخة", "Approve version")} onSave={form => void apply(next => approveBudget(next, selected.id, formText(form, "reviewer")))}>
            <label>{t("المراجع", "Reviewer")}<input name="reviewer" required minLength={3}/></label>
          </FinanceForm>}
        </>}
      </>}
    </section>
    {selected && <ReportPanel {...{ props, span, headers, rows }} name="v7-budget" title={selected.title}/>}
  </>;
}

export function FinancialClose({ state, t, busy, apply, openJournal }: IntelligenceProps) {
  const [cycle, setCycle] = useState<CloseCycle>("month");
  const [periodEnd, setPeriodEnd] = useState("");
  const [manual, setManual] = useState<string[]>([]);
  const book = intelligence(state);
  const periods = state.financialPeriods.filter(row => row.organizationId === state.companyId).filter(row => {
    try { return closePeriods(state, cycle, row.endsAt).length > 0; } catch { return false; }
  });
  const ending = periods.find(row => row.endsAt === periodEnd)?.endsAt ?? periods[0]?.endsAt;
  const summary = ending ? closeReadiness(state, cycle, ending) : undefined;
  const existing = summary && book.closes.find(record => !record.reopened && record.periodIds.join() === summary.periodIds.join());
  return <>
    <section className="trial-card"><h2>{t("مركز الإقفال المالي", "Financial Close Center")}</h2>
      <p>{t("إقفال محلي لفترات التدريب. يوثّق الأدلة ويقفل الترحيل بعد المراجعة. إقفال فترات السنة يحفظ الميزان، وقيود ترحيل النتائج للسنة التالية خارج هذا المسار.",
        "Local training-period close records evidence and locks posting after review. Locking the year records the trial balance. Year-end transfer and next-year openings are outside this workflow.")}</p>
      <div className="finance-fields finance-print-hide">
        <label>{t("دورة المراجعة", "Review cycle")}<select value={cycle} onChange={event => { setCycle(event.target.value as CloseCycle); setManual([]); }}>
          <option value="month">{t("شهري", "Monthly")}</option><option value="quarter">{t("ربع سنوي", "Quarterly")}</option><option value="year">{t("قفل فترات السنة", "Lock financial-year periods")}</option></select></label>
        <label>{t("نهاية فترة الإقفال", "Close period end")}<select value={ending ?? ""} onChange={event => { setPeriodEnd(event.target.value); setManual([]); }}>
          {periods.map(row => <option key={row.id} value={row.endsAt}>{row.endsAt}</option>)}</select></label>
      </div>
      {summary ? <>
        <FinanceMetrics rows={[[t("الفترات المقفلة", "Locked periods"), `${summary.periods.filter(row => row.status === "CLOSED").length}/${summary.periods.length}`],
          [t("عوائق الإقفال", "Closing blockers"), String(summary.blockers.length)], [t("التحذيرات", "Warnings"), String(summary.warnings.length)],
          [t("قيود غير مرحّلة", "Unposted journals"), String(summary.pending.length)], [t("بنود تمت مراجعتها", "Checklist reviewed"), `${existing?.checklist.length ?? manual.length}/${manualCloseItems.length}`]]}/>
        <p>{t("ميزان المراجعة، المدين / الدائن", "Trial balance, debit / credit")} <bdi>{money(summary.trialDebit)} / {money(summary.trialCredit)}</bdi></p>
        <h3>{t("رقابة Guardian قبل الإقفال", "Guardian close controls")}</h3>
        <FinanceTable headers={[t("القاعدة", "Rule"), t("الأولوية", "Severity"), t("الدليل", "Evidence"), t("الأثر", "Impact")]}
          rows={summary.issues.map(row => [localized(t, issueNames[row.code] ?? [row.code, row.code]),
            row.severity === "blocking" ? t("مانع", "Blocking") : t("تحذير", "Warning"),
            row.journalId ? <JournalLink key={row.id} entryId={row.journalId} {...{ state, t, openJournal }}/> : row.evidence,
            row.minor === undefined ? "—" : money(row.minor)])} empty={t("لا توجد نتائج رقابة لهذا النطاق.", "No findings for this range.")}/>
        {!existing && <details className="finance-print-hide"><summary>{t("قائمة المراجعة واعتماد الإقفال", "Checklist and close approval")}</summary>
          <FinanceForm {...{ t }} busy={busy || !!summary.blockers.length || manual.length !== manualCloseItems.length}
            button={t("اعتماد الإقفال", "Approve financial close")} onSave={form => void apply(next => { approveClose(next, cycle, ending!, {
              preparer: formText(form, "preparer"), reviewer: formText(form, "reviewer"), evidence: formText(form, "evidence"), checklist: manual,
            }); }, () => setManual([]))}>
            {manualCloseItems.map(item => <label key={item}><span><input type="checkbox" checked={manual.includes(item)}
              onChange={event => { const checked = event.target.checked; setManual(current => checked ? [...current, item] : current.filter(value => value !== item)); }}/>{localized(t, closeCheckNames[item])}</span></label>)}
            <label>{t("المعدّ", "Prepared by")}<input name="preparer" required minLength={3}/></label>
            <label>{t("المراجع", "Reviewed by")}<input name="reviewer" required minLength={3}/></label>
            <label>{t("مرجع دليل الإقفال", "Closing evidence reference")}<input name="evidence" required minLength={8} maxLength={240}/></label>
          </FinanceForm>
        </details>}
      </> : <p>{t("لا توجد فترة مكتملة لهذه الدورة.", "No complete period is available for this cycle.")}</p>}
    </section>
    <section className="trial-card"><h2>{t("سجل الإقفال", "Close history")}</h2>
      {book.closes.length ? <ul className="trial-list">{[...book.closes].reverse().map(record => <li key={record.id}><div>
        <strong>{record.periodIds.map(id => state.financialPeriods.find(row => row.id === id)?.name).join(" · ")}</strong>
        <p>{record.preparer} · {record.reviewer} · {record.evidence}</p>
        <small><bdi>{record.closedAt.slice(0, 10)} · {money(record.debit)} / {money(record.credit)}</bdi></small>
        {record.reopened ? <p>{t("أعيد فتحه", "Reopened")} · {record.reopened.reviewer} · {record.reopened.reason}</p> :
          <details className="finance-print-hide"><summary>{t("إعادة فتح بمراجعة", "Controlled reopening")}</summary>
            <FinanceForm {...{ t, busy }} button={t("إعادة فتح الفترات", "Reopen periods")} onSave={form => void apply(next => reopenClose(next, record.id, formText(form, "reviewer"), formText(form, "reason")))}>
              <label>{t("المراجع", "Reviewer")}<input name="reviewer" minLength={3} required/></label>
              <label>{t("سبب إعادة الفتح", "Reopening reason")}<input name="reason" minLength={8} required/></label>
            </FinanceForm>
          </details>}
      </div></li>)}</ul> : <p>{t("يظهر الاعتماد هنا بعد إقفال أول فترة.", "Approvals appear here after the first period closes.")}</p>}
    </section>
  </>;
}
