"use client";

import { useState } from "react";
import { advanceAnnual, annualControls, annualCycles, annualSpan, cancelAnnualDraft, prepareAnnualClose, prepareAnnualCorrection, prepareAnnualOpening, yearEnd } from "@/application/public-trial/annual-close";
import { closeReadiness, manualCloseItems } from "@/application/public-trial/v7-close";
import { compareFinancialYears } from "@/application/public-trial/v7-reporting";
import { activeCompany, decimal, parseAmount } from "@/application/public-trial/ledger";
import { intelligence, latestFinancialYear, scopedAccounts } from "@/application/public-trial/v7-book";
import type { AnnualCycle, AnnualStep } from "@/application/public-trial/annual-types";
import { cancelScheduledReversal, changeProvision, draftScheduledReversal, provisionBalance, provisionControls, provisions, recognizeProvision, reversalSchedule, scheduleReversal } from "@/application/public-trial/annual-adjustments";
import { AccountField, FinanceForm, FinanceTable, JournalLink, formText, money } from "./finance-v6-ui";
import { closeCheckNames } from "./intelligence-planning";
import { ReportPanel, type IntelligenceProps } from "./intelligence-reports";
import { localized } from "./labels";

const phaseNames = {
  closing: ["الإقفال السنوي", "Annual close"], opening: ["أرصدة أول السنة التالية", "Next-year opening"], correction: ["تصحيح الإقفال وإعادة الفتح", "Closing correction and reopening"],
} as const;

function ReviewStep({ props, cycle, phase, step }: { props: IntelligenceProps; cycle: AnnualCycle; phase: keyof typeof phaseNames; step: AnnualStep }) {
  const { state, t, busy, apply, openJournal } = props;
  const label = localized(t, phaseNames[phase]);
  return <div>
    <h3>{label}</h3><p>{step.preparer} · {step.reviewer ?? "—"} · {step.evidence}</p>
    {step.journalId && <JournalLink entryId={step.journalId} {...{ state, t, openJournal }}/>}
    {step.postedAt ? <p>{t("تم الترحيل", "Posted")} · <bdi>{step.postedAt.slice(0, 10)}</bdi></p> : !cycle.voidedAt && !cycle.canceledAt && <>
      {!step.submittedAt ? <button className="trial-secondary" disabled={busy} onClick={() => void apply(next => advanceAnnual(next, cycle.id, phase, "submit"))}>{t("إرسال للمراجعة", "Submit for review")}</button>
        : !step.approvedAt ? <FinanceForm {...{ t, busy }} button={t("اعتماد المرحلة", "Approve step")} onSave={form => void apply(next => advanceAnnual(next, cycle.id, phase, "approve", formText(form, "reviewer")))}>
          <label>{t("مراجع مستقل", "Independent reviewer")}<input name="reviewer" minLength={3} maxLength={120} required/></label>
        </FinanceForm> : <button disabled={busy} onClick={() => void apply(next => advanceAnnual(next, cycle.id, phase, "post"))}>
          {t("تأكيد ترحيل المرحلة", "Confirm step posting")}</button>}
    </>}
  </div>;
}

export function AnnualCloseCenter(props: IntelligenceProps) {
  const { state, t, busy, apply } = props;
  const year = latestFinancialYear(state), records = annualCycles(state);
  const cycle = records.find(row => row.year === year && !row.voidedAt && !row.canceledAt);
  const [checklist, setChecklist] = useState<string[]>([]);
  const ready = year < 2099 ? closeReadiness(state, "year", yearEnd(year)) : undefined;
  const equity = scopedAccounts(state).filter(row => row.active && row.type === "EQUITY" && row.normalBalance === "CREDIT");
  return <>
    <section className="trial-card"><h2>{t("الإقفال السنوي المحاسبي", "Annual accounting close")} · {year}</h2>
      <p>{t("اختر حساب الأرباح المحتجزة المناسب. راجع نقل النتيجة ثم اعتمد أرصدة السنة التالية في مرحلة منفصلة.",
        "Select the appropriate retained earnings account. Review the profit transfer, then approve next-year balances separately.")}</p>
      {!cycle && ready && <>
        <FinanceTable headers={[t("مانع الإقفال", "Closing blocker"), t("الدليل", "Evidence")]}
          rows={ready.blockers.map(row => [row.code, row.evidence])} empty={t("الفترة جاهزة لقائمة المراجعة.", "Ready for the closing checklist.")}/>
        <details className="finance-print-hide"><summary>{t("قائمة مراجعة الإقفال السنوي", "Annual closing checklist")}</summary>
          <FinanceForm {...{ t }} busy={busy || !!ready.blockers.length || checklist.length !== manualCloseItems.length}
            button={t("إنشاء مسودة الإقفال", "Draft annual close")} onSave={form => void apply(next => {
              prepareAnnualClose(next, { year, retainedId: formText(form, "retained"), preparer: formText(form, "preparer"), evidence: formText(form, "evidence"), checklist });
            }, () => setChecklist([]))}>
            <AccountField accounts={equity} name="retained" label={t("حساب الأرباح المحتجزة", "Retained earnings account")}/>
            <AuditFields t={t}/>
            {manualCloseItems.map(item => <label key={item}><span><input type="checkbox" checked={checklist.includes(item)} onChange={event => {
              const selected = event.target.checked;
              setChecklist(current => selected ? [...current, item] : current.filter(key => key !== item));
            }}/>{localized(t, closeCheckNames[item])}</span></label>)}
          </FinanceForm>
        </details>
      </>}
    </section>
    <AnnualGuardian {...props}/>
    {[...records].reverse().map(record => <section className="trial-card" key={record.id}>
      <h2>{record.year} → {record.year + 1}</h2><p>{t("نتيجة السنة", "Year result")} <bdi>{money(record.result)}</bdi>
        {record.voidedAt ? ` · ${t("أعيد الفتح بقيد تصحيح", "Reopened by correction")}` : record.canceledAt ? ` · ${t("مسودة ملغاة", "Draft canceled")}` : ""}</p>
      <ReviewStep props={props} cycle={record} phase="closing" step={record.closing}/>
      {record.opening && <ReviewStep props={props} cycle={record} phase="opening" step={record.opening}/>}
      {record.correction && <ReviewStep props={props} cycle={record} phase="correction" step={record.correction}/>}
      {!record.voidedAt && !record.canceledAt && <>
        {record.closing.postedAt && !record.opening && !record.correction && <FinanceForm {...{ t, busy }} button={t("إنشاء مسودة الأرصدة المرحلة", "Draft opening carry")}
          onSave={form => void apply(next => prepareAnnualOpening(next, record.id, formText(form, "preparer"), formText(form, "evidence")))}><AuditFields t={t}/></FinanceForm>}
        {record.closing.postedAt && !record.correction && <details className="finance-print-hide"><summary>{t("تصحيح الإقفال وإعادة الفتح", "Closing correction and reopening")}</summary>
          <FinanceForm {...{ t, busy }} button={t("طلب مسودة تصحيح", "Draft closing correction")}
            onSave={form => void apply(next => prepareAnnualCorrection(next, record.id, formText(form, "preparer"), formText(form, "evidence")))}><AuditFields t={t}/></FinanceForm>
          <p>{t("يتوقف التصحيح عند وجود قيود في السنة التالية.", "Correction is blocked when journals exist in a later year.")}</p>
        </details>}
        {!(record.correction ?? record.opening ?? record.closing).postedAt && <details><summary>{t("إلغاء المسودة", "Cancel draft")}</summary>
          <FinanceForm {...{ t, busy }} button={t("توثيق الإلغاء", "Record cancellation")} onSave={form => void apply(next => cancelAnnualDraft(next, record.id, formText(form, "evidence")))}>
            <Evidence t={t}/>
          </FinanceForm></details>}
      </>}
      <details><summary>{t("تفاصيل الأرصدة المرحلة", "Opening balance detail")}</summary>
        <FinanceTable headers={[t("الحساب", "Account"), t("مدين", "Debit"), t("دائن", "Credit")]}
          rows={record.balances.map(row => [state.accounts.find(account => account.id === row.accountId)?.name ?? row.accountId,
            money(Math.max(row.signed, 0)), money(Math.max(-row.signed, 0))])} empty="—"/>
      </details>
      {record.archive && <p>{t("المركز المالي وقت الاعتماد", "Financial position at approval")} · <bdi>{money(record.archive.assets)} = {money(record.archive.liabilities)} + {money(record.archive.equity)}</bdi></p>}
    </section>)}
  </>;
}

function Evidence({ t }: Pick<IntelligenceProps, "t">) {
  return <label>{t("الدليل أو السبب", "Evidence or reason")}<input name="evidence" minLength={8} maxLength={200} required/></label>;
}

function AuditFields({ t }: Pick<IntelligenceProps, "t">) {
  return <><label>{t("المعدّ", "Prepared by")}<input name="preparer" minLength={3} maxLength={120} required/></label><Evidence t={t}/></>;
}

export function AnnualGuardian({ state, t, openJournal }: Pick<IntelligenceProps, "state" | "t" | "openJournal">) {
  const results = annualControls(state);
  const through = yearEnd(latestFinancialYear(state));
  const liability = provisionControls(state, through);
  const pending = reversalSchedule(state).filter(row => !row.canceled && row.date <= through &&
    !state.journals.some(entry => entry.id === row.journalId && entry.status === "POSTED"));
  if (!results.length && !liability.length && !pending.length) return null;
  const badge = (ok: boolean) => ok ? t("مطابق", "Reconciled") : t("يحتاج مراجعة", "Review required");
  return <section className="trial-card"><h2>{t("Guardian · رقابة الترحيل السنوي", "Guardian · annual roll-forward controls")}</h2>
    {results.length > 0 && <FinanceTable headers={[t("السنة", "Year"), t("صفر الإيرادات والمصروفات", "Temporary accounts cleared"),
      t("قفل الفترات", "Periods locked"), t("أرصدة الإقفال", "Closing balances"), t("افتتاح السنة التالية", "Next-year opening")]}
      rows={results.map(row => [row.cycle.year, badge(row.accountsClosed), badge(row.allLocked), badge(row.matched), badge(row.openingMatched)])} empty="—"/>}
    {liability.map(row => <p key={row.accountId}>{state.accounts.find(account => account.id === row.accountId)?.name} · {badge(row.difference === 0)} · {money(row.difference)}</p>)}
    {pending.map(row => <p key={row.sourceId}>{t("قيد عكسي مستحق", "Scheduled reversal due")} · <bdi>{row.date}</bdi> · <JournalLink entryId={row.sourceId} {...{ state, t, openJournal }}/></p>)}
  </section>;
}

export function YearComparison(props: IntelligenceProps) {
  const { state, t } = props;
  const first = activeCompany(state)!.year, last = latestFinancialYear(state);
  const years = Array.from({ length: last - first + 1 }, (_, index) => first + index);
  const data = compareFinancialYears(state, years);
  const rows = [
    [t("الإيرادات", "Revenue"), ...data.map(row => decimal(row.revenueMinor))], [t("المصروفات", "Expenses"), ...data.map(row => decimal(row.expenseMinor))],
    [t("نتيجة النشاط", "Profit or loss"), ...data.map(row => decimal(row.profitMinor))], [t("النقدية المحددة", "Configured cash"), ...data.map(row => decimal(row.cash))],
    [t("الأصول", "Assets"), ...data.map(row => decimal(row.assetsMinor))], [t("الالتزامات", "Liabilities"), ...data.map(row => decimal(row.liabilitiesMinor))],
    [t("حقوق الملكية", "Equity"), ...data.map(row => decimal(row.equityMinor))],
    [t("دوران العملاء", "Receivables turnover"), ...data.map(row => row.customer?.toFixed(2) ?? "—")],
    [t("دوران الموردين", "Payables turnover"), ...data.map(row => row.supplier?.toFixed(2) ?? "—")],
  ];
  return <ReportPanel {...{ props, rows }} span={{ from: annualSpan(state, first).from, through: yearEnd(last) }} title={t("المقارنة المالية بين السنوات", "Financial year comparison")}
    name="annual-financial-comparison" headers={[t("البيان", "Description"), ...years.map(String)]}/>;
}

export function AnnualAdjustments(props: IntelligenceProps) {
  const { state, t, busy, apply, openJournal } = props;
  const accounts = scopedAccounts(state).filter(row => row.active);
  const eligible = new Set(intelligence(state).adjustments.filter(row => !row.canceled && row.kind.startsWith("accrued-")).flatMap(row => row.journals));
  const choices = state.journals.filter(row => row.organizationId === state.companyId && row.status === "POSTED" && eligible.has(row.id));
  const create = (form: FormData) => {
    let id = "";
    void apply(next => { id = recognizeProvision(next, { date: formText(form, "date"), reference: formText(form, "reference"), evidence: formText(form, "evidence"),
      liabilityId: formText(form, "liability"), expenseId: formText(form, "expense"), obligation: formText(form, "obligation") as "legal" | "constructive",
      minor: parseAmount(formText(form, "amount")), pastEvent: form.has("past"), probable: form.has("probable"), estimable: form.has("estimate") }).id; }, () => openJournal(id));
  };
  return <>
    <section className="trial-card"><h2>{t("سجل المخصصات", "Provision register")}</h2>
      <p>{t("أثبت التزامًا حاليًا محتمل التسوية وقابلًا للتقدير. أدخل أفضل تقدير موثق بالقيمة الحالية عند أهمية أثر الخصم.",
        "Recognize a present obligation with probable settlement and a reliable estimate. Use a supported present value when discounting is material.")}</p>
      <details><summary>{t("إثبات مخصص", "Recognize provision")}</summary><FinanceForm {...{ t, busy }} button={t("إنشاء مسودة المخصص", "Draft provision recognition")} onSave={create}>
        <label>{t("مرجع المخصص", "Provision reference")}<input name="reference" maxLength={28} required/></label>
        <label>{t("التاريخ", "Date")}<input type="date" name="date" required/></label>
        <label>{t("نوع الالتزام", "Obligation type")}<select name="obligation"><option value="legal">{t("قانوني", "Legal")}</option><option value="constructive">{t("ضمني", "Constructive")}</option></select></label>
        <AccountField accounts={accounts.filter(row => row.type === "LIABILITY")} name="liability" label={t("حساب المخصص", "Provision liability")}/>
        <AccountField accounts={accounts.filter(row => row.type === "EXPENSE")} name="expense" label={t("حساب المصروف", "Expense account")}/>
        <label>{t("أفضل تقدير", "Best estimate")}<input name="amount" inputMode="decimal" required/></label><Evidence t={t}/>
        <label><span><input type="checkbox" name="past" required/> {t("التزام قائم بسبب حدث سابق", "Present obligation from a past event")}</span></label>
        <label><span><input type="checkbox" name="probable" required/> {t("خروج الموارد مرجّح", "Outflow is probable")}</span></label>
        <label><span><input type="checkbox" name="estimate" required/> {t("التقدير قابل للقياس بمستند", "Reliable documented estimate")}</span></label>
      </FinanceForm></details>
      {provisions(state).map(row => <details key={row.id}><summary>{row.reference} · {money(provisionBalance(state, row))}</summary>
        <FinanceTable headers={[t("القيد", "Journal"), t("الأثر", "Change"), t("الدليل", "Evidence")]}
          rows={row.events.map(event => [<JournalLink key={event.journalId} entryId={event.journalId} {...{ state, t, openJournal }}/>, money(event.change), event.evidence])} empty="—"/>
        <FinanceForm {...{ t, busy }} button={t("إنشاء مسودة حركة المخصص", "Draft provision movement")} onSave={form => {
          let id = "";
          void apply(next => { id = changeProvision(next, row.id, { kind: formText(form, "kind") as "estimate" | "use" | "release", date: formText(form, "date"),
            minor: parseAmount(formText(form, "amount")), evidence: formText(form, "evidence"), counterpartId: formText(form, "settlement"), retainRecognition: form.has("eligible") }).id; }, () => openJournal(id));
        }}>
          <label>{t("الحركة", "Movement")}<select name="kind"><option value="estimate">{t("إعادة تقدير الرصيد بالكامل", "Remeasure full balance")}</option><option value="use">{t("استخدام في التسوية", "Use for settlement")}</option><option value="release">{t("عكس مبلغ لم يعد مطلوبًا", "Release amount no longer needed")}</option></select></label>
          <label>{t("التاريخ", "Date")}<input type="date" name="date" required/></label>
          <label>{t("المبلغ", "Amount")}<input name="amount" inputMode="decimal" required/></label>
          <AccountField accounts={accounts.filter(account => account.type === "ASSET")} name="settlement" label={t("حساب الخزنة أو البنك للاستخدام", "Cash or bank for settlement")} required={false}/>
          <label><span><input type="checkbox" name="eligible"/> {t("شروط الاعتراف ما زالت متحققة لإعادة التقدير", "Recognition still applies for remeasurement")}</span></label><Evidence t={t}/>
        </FinanceForm>
      </details>)}
    </section>
    <section className="trial-card"><h2>{t("جدول عكس الاستحقاقات", "Accrual reversal schedule")}</h2>
      <FinanceForm {...{ t, busy }} button={t("جدولة القيد العكسي", "Schedule reversal")} onSave={form => void apply(next => scheduleReversal(next, formText(form, "source"), formText(form, "date"), formText(form, "evidence")))}>
        <label>{t("قيد الاستحقاق المرحّل", "Posted accrual journal")}<select name="source" required><option value="">—</option>{choices.map(row => <option key={row.id} value={row.id}>{row.reference}</option>)}</select></label>
        <label>{t("تاريخ العكس", "Reversal date")}<input type="date" name="date" required/></label><Evidence t={t}/>
      </FinanceForm>
      {reversalSchedule(state).map(row => <details key={`${row.sourceId}-${row.date}-${row.evidence}`}><summary>{row.date} · {row.evidence}</summary>
        <JournalLink entryId={row.sourceId} {...{ state, t, openJournal }}/>
        {row.canceled ? <p>{row.canceled}</p> : row.journalId ? <JournalLink entryId={row.journalId} {...{ state, t, openJournal }}/>
          : <><FinanceForm {...{ t, busy }} button={t("إنشاء مسودة العكس المستحق", "Draft due reversal")} onSave={form => {
            let id = "";
            void apply(next => { id = draftScheduledReversal(next, row.sourceId, formText(form, "through")).id; }, () => openJournal(id));
          }}><label>{t("تاريخ تنفيذ الجدول", "Schedule as-of date")}<input name="through" type="date" required defaultValue={row.date}/></label></FinanceForm>
            <FinanceForm {...{ t, busy }} button={t("إلغاء الجدولة", "Cancel schedule")} onSave={form => void apply(next => cancelScheduledReversal(next, row.sourceId, formText(form, "evidence")))}><Evidence t={t}/></FinanceForm></>}
      </details>)}
    </section>
  </>;
}
