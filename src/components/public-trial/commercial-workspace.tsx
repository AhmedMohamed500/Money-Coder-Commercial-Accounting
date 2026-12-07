"use client";

import { useState, type ReactNode } from "react";
import { commercialBook, commercialEntry, commercialFindings, commercialReport, gross, isReversible, journalEffects, partyStatement, priceInvoice, refundRemaining } from "@/application/public-trial/commercial";
import { commercialKinds, type CommercialAction, type CommercialDocument, type CommercialKind, type CompanyCommercialBook, type DocumentInput,
  type InvoiceFormLine, type PartyKind, type TaxTreatment, type Treasury } from "@/application/public-trial/commercial-types";
import { activeCompany, decimal, type JournalAction, type Trial } from "@/application/public-trial/ledger";
import { latestFinancialYear } from "@/application/public-trial/v7-book";
import { inventoryBook, stockScale } from "@/application/public-trial/inventory";
import { onForm, value } from "./editor";
import { accountName } from "./guided-views";
import { localized, statusNames, type Translate } from "./labels";
import "./commercial-print.css";

const titles = {
  "stock-movement": ["تسوية مخزون", "Inventory adjustment"],
  sale: ["فاتورة مبيعات", "Sales invoice"], purchase: ["فاتورة مشتريات", "Purchase invoice"],
  "sales-credit": ["إشعار دائن / مرتجع بيع", "Sales credit note / return"], "purchase-return": ["مرتجع مشتريات", "Purchase return"],
  receipt: ["سند قبض", "Receipt voucher"], payment: ["سند صرف", "Payment voucher"], transfer: ["تحويل خزنة وبنك", "Cash / bank transfer"],
  "opening-receivable": ["رصيد عميل افتتاحي", "Customer opening balance"], "opening-payable": ["رصيد مورد افتتاحي", "Supplier opening balance"],
  "customer-advance": ["دفعة مقدمة من عميل", "Customer advance"], "supplier-advance": ["دفعة مقدمة لمورد", "Supplier advance"],
  "apply-advance": ["تسوية دفعة مقدمة", "Apply advance"], reversal: ["عكس سند أو دفعة أو تسوية", "Reverse a voucher, advance or advance allocation"],
  refund: ["رد مبلغ مؤهل", "Refund eligible balance"],
} as const;
const actionNames: Record<JournalAction, readonly [string, string]> = {
  submit: ["إرسال للمراجعة", "Submit for review"], approve: ["محاكاة الاعتماد", "Simulate approval"],
  post: ["تأكيد الترحيل", "Confirm posting"], return: ["إرجاع للمسودة", "Return to draft"],
};
const ruleNames: Record<string, readonly [string, string]> = {
  "commercial-journal": ["قيد تجاري مفقود أو مختلف عن المستند", "Missing or mismatched commercial journal"],
  "unlinked-journal": ["قيد تجاري بلا مستند", "Commercial journal with no source document"],
  "unposted-invoice": ["فاتورة تجاوزت الاستحقاق ولم تُرسل للمراجعة", "Overdue invoice still in draft"],
  "receivable-control": ["فرق في مطابقة حساب العملاء", "Receivables control difference"],
  "payable-control": ["فرق في مطابقة حساب الموردين", "Payables control difference"],
  "negative-cash": ["رصيد الخزنة التجارية سالب", "Negative commercial cash balance"],
  "negative-bank": ["رصيد البنك التجاري سالب", "Negative commercial bank balance"],
  "commercial-control": ["فرق في رقابي الضريبة أو الدفعات المقدمة", "Tax or advance control difference"],
};
const money = (minor: number) => <bdi>{decimal(minor)} EGP</bdi>;
const showStatus = (status: string, t: Translate, persistent: boolean) => persistent && status === "APPROVED" ? t("معتمد", "Approved") : localized(t, statusNames[status]);
export const commercialRuleLabel = (rule: string, t: Translate) => localized(t, ruleNames[rule]);

function Table({ label, headings, rows }: { label: string; headings: string[]; rows: { id: string; cells: ReactNode[] }[] }) {
  return <div className="trial-table v4-table" role="region" tabIndex={0} aria-label={label}>
    <table><caption className="v4-visually-hidden">{label}</caption>
      <thead><tr>{headings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>{row.cells.map((cell, index) => <td key={headings[index]}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

export function CommercialControls({ state, through, t, open }: { state: Trial; through: string; t: Translate; open(id: string): void }) {
  if (!commercialBook(state)) return null;
  const issues = commercialFindings(state, through);
  return <section className="trial-card" aria-label={t("ضوابط Guardian التجارية", "Guardian commercial controls")}>
    <h2>{t("ضوابط Guardian التجارية", "Guardian commercial controls")}</h2>
    <p>{t("فحص محلي حتى", "Local checks through")} <bdi>{through}</bdi></p>
    {issues.length ? <ul className="trial-list">{issues.map(issue => <li key={`${issue.rule}:${issue.id ?? issue.reference}`}>
      <div><strong>{commercialRuleLabel(issue.rule, t)}</strong><small><bdi>{issue.reference}</bdi></small></div>
      {issue.id && <button type="button" className="trial-secondary" onClick={() => open(issue.id!)}>{t("افتح المستند", "Open document")}</button>}
    </li>)}</ul> : <p>{t("لم تظهر ملاحظات تجارية في التاريخ المحدد.", "No commercial findings for the selected date.")}</p>}
  </section>;
}

export type CommercialDispatch = (command: CommercialAction, done?: (id: string) => void) => void;
type Access = { draft: boolean; review: boolean; control: boolean; authored: string[] };
type Common = { state: Trial; t: Translate; busy: boolean; dispatch: CommercialDispatch; access?: Access };
const panels = [["documents", "المستندات", "Documents"], ["parties", "الأطراف والكشوف", "Parties & statements"],
  ["aging", "الأعمار والمطابقة", "Aging & reconciliation"], ["treasury", "الخزنة والبنك", "Cash & bank"], ["tax", "الضريبة والرقابة", "Tax & controls"]] as const;
type Panel = typeof panels[number][0];

export function CommercialWorkspace({ state, t, busy, dispatch, access, focusDocument, openJournal }: Common & { focusDocument?: string; openJournal(id: string): void }) {
  const company = activeCompany(state)!;
  const book = commercialBook(state);
  const [panel, setPanel] = useState<Panel>("documents");
  const [selected, setSelected] = useState(focusDocument ?? "");
  const [through, setThrough] = useState(`${latestFinancialYear(state)}-12-31`);
  const [filter, setFilter] = useState("");
  const showDocument = (id: string) => { setPanel("documents"); setFilter(""); setSelected(id); };

  if (!book) return <section className="trial-card v4-commercial-intro">
    <h2>{t("فواتير الشركة من المستند إلى الأستاذ", "From commercial documents to the ledger")}</h2>
    <p>{t("فعّل دفترًا تدريبيًا مستقلًا للعملاء والموردين والخزنة والبنك. عند التفعيل تُضاف حسابات مخصصة داخل دليل الشركة.", "Enable a practice subledger for customers, suppliers, cash and bank. Setup adds dedicated posting accounts to this company.")}</p>
    <p>{t("نسبة الضريبة الافتراضية 10% للتوضيح ويمكن تغييرها. استخدم بيانات الاختبار.", "The default 10% tax is illustrative and configurable. Use test data.")}</p>
    <button type="button" disabled={busy || (access && !access.control)} onClick={() => dispatch({ action: "initialize" })}>{t("تفعيل الدفتر التجاري", "Enable commercial workspace")}</button>
  </section>;

  const report = commercialReport(state, through);
  const document = book.documents.find(item => item.id === selected);
  const common = { state, t, busy, dispatch, access };
  return <div className="v4-commercial">
    <section className="trial-card v4-commercial-intro">
      <header><div><p className="trial-kicker">{access ? t("دفتر تجاري • Pilot", "Commercial pilot") : t("دفتر تجاري تجريبي", "Commercial sandbox")}</p>
        <h2>{t("تابع الفواتير والأرصدة والسيولة", "Track invoices, open balances and cash")}</h2></div>
        <label>{t("تاريخ التقرير", "Report date")}<input type="date" min="2000-01-01" max="2099-12-31" value={through}
          onChange={event => { const date = event.currentTarget.value; if (/^20\d{2}-\d{2}-\d{2}$/.test(date)) setThrough(date); }}/></label></header>
      <div className="trial-metrics v4-kpis">
        {[[t("مدينون", "Receivables"), report.receivable], [t("دائنون", "Payables"), report.payable], [t("الخزنة", "Cash"), report.cash], [t("البنك", "Bank"), report.bank]].map(([label, amount]) =>
          <div key={label}><span>{label}</span><strong>{money(Number(amount))}</strong></div>)}
      </div>
      <nav className="v4-panel-nav" aria-label={t("أقسام الدفتر التجاري", "Commercial sections")}>{panels.map(([key, ar, en]) =>
        <button type="button" className="trial-secondary" aria-pressed={panel === key} key={key} onClick={() => setPanel(key)}>{t(ar, en)}</button>)}</nav>
    </section>
    {(!book.accounts.customerAdvance || !book.accounts.customerCredit || !book.accounts.supplierCredit) && <section className="trial-card"><p>{t("أضف حسابات الدفعات والضرائب والمبالغ المستردة للدفتر القديم.", "Add advance, withholding and refund accounts to this existing book.")}</p>
      <button type="button" disabled={busy || (access && !access.control)} onClick={() => dispatch({ action: "upgrade" })}>{t("ترقية حسابات الدفتر", "Upgrade commercial accounts")}</button></section>}
    {panel === "documents" && <>
      {(!access || access.draft) && <DocumentForm {...common} book={book} defaultDate={company.openingDate} saved={showDocument}/>}
      <section className="trial-card"><header><h2>{t("سجل المستندات التجارية", "Commercial documents")}</h2>
        <label>{t("ابحث بالمرجع", "Find by reference")}<input type="search" value={filter} onChange={event => setFilter(event.target.value)}/></label></header>
        {book.documents.length ? <ul className="trial-list">{book.documents.filter(item => item.reference.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())).slice().reverse().map(item => {
          const status = commercialEntry(state, item)?.status;
          return <li key={item.id}><div><strong><bdi>{item.reference}</bdi></strong><small>{localized(t, titles[item.kind])} · {money(gross(item))}</small></div>
            <span className="v2-badge" data-state={status}>{status ? showStatus(status, t, Boolean(access)) : t("قيد مفقود", "Journal missing")}</span>
            <button type="button" aria-pressed={selected === item.id} className="trial-secondary" onClick={() => setSelected(item.id)}>{t("التفاصيل", "Details")} <bdi>{item.reference}</bdi></button></li>;
        })}</ul> : <p>{t("احفظ أول مستند لإنشاء مسودة قيد مرتبطة به.", "Save the first document to generate a linked draft journal.")}</p>}
      </section>
      {document && <DocumentDetail key={document.id} {...common} document={document} openJournal={openJournal} discarded={() => setSelected("")}/>}
    </>}
    {panel === "parties" && <Parties {...common} book={book} through={through}/>}
    {panel === "aging" && <Aging report={report} t={t} book={book}/>}
    {panel === "treasury" && <TreasuryReport {...common} report={report} book={book} open={showDocument}/>}
    {panel === "tax" && <>
      <section className="trial-card"><h2>{t("إعداد الضريبة التوضيحي", "Illustrative tax settings")}</h2>
        <p>{t("تطبّق النسبة على الفواتير الجديدة. احتفظت الفواتير القديمة بنسبة وقت الإنشاء. لا تستخدم هذه النسبة لإقرار ضريبي.", "The rate applies to new invoices. Existing invoices retain their original rate. These figures are for practice only.")}</p>
        <form className="trial-fields" onSubmit={event => onForm(event, form => dispatch({ action: "tax", rate: value(form, "tax") }))}>
          <label>{t("نسبة الضريبة (%)", "Tax rate (%)")}<input name="tax" type="number" required min="0" max="100" step="0.01" defaultValue={decimal(book.rateBps)}/></label>
          <button disabled={busy || (access && !access.control)}>{t("حفظ النسبة", "Save tax rate")}</button>
        </form>
        <form className="trial-fields" onSubmit={event => onForm(event, form => dispatch({ action: "settlement-tax", receipt: value(form, "collection"), payment: value(form, "withholding") }))}>
          <label>{t("نسبة التحصيل على سند القبض (%)", "Receipt collection tax (%)")}<input name="collection" type="number" min="0" max="100" step="0.01" required defaultValue={decimal(book.settlementTax?.receiptBps ?? 0)}/></label>
          <label>{t("نسبة الاستقطاع على سند الصرف (%)", "Payment withholding (%)")}<input name="withholding" type="number" min="0" max="100" step="0.01" required defaultValue={decimal(book.settlementTax?.paymentBps ?? 0)}/></label>
          <button disabled={busy || (access && !access.control)}>{t("حفظ ضرائب التسوية", "Save settlement taxes")}</button>
        </form>
      </section>
      <CommercialControls {...{state, through, t}} open={showDocument}/>
    </>}
  </div>;
}

function DocumentForm({ state, book, t, busy, dispatch, defaultDate, saved }: Common & { book: CompanyCommercialBook; defaultDate: string; saved(id: string): void }) {
  const [kind, setKind] = useState<CommercialKind>("sale");
  const [treatment, setTreatment] = useState<TaxTreatment>("exclusive");
  const [lines, setLines] = useState<InvoiceFormLine[]>([{ description: "", units: 1, unitPrice: "" }]);
  const [multi, setMulti] = useState(false);
  const [allocationRows, setAllocationRows] = useState(2);
  const [advanceId, setAdvance] = useState("");
  const invoice = kind === "sale" || kind === "purchase";
  const opening = kind === "opening-receivable" || kind === "opening-payable";
  const advance = kind === "customer-advance" || kind === "supplier-advance";
  const voucher = kind === "receipt" || kind === "payment";
  const useAllocations = kind === "apply-advance" || (voucher && multi);
  const customer = ["sale", "receipt", "sales-credit", "opening-receivable", "customer-advance"].includes(kind) || (kind === "apply-advance" && book.documents.find(item => item.id === advanceId)?.kind === "customer-advance");
  const parties = book.parties.filter(party => party.kind === (customer ? "customer" : "supplier"));
  const posted = book.documents.filter(item => commercialEntry(state, item)?.status === "POSTED");
  const returning = kind === "sales-credit" || kind === "purchase-return";
  const targets = posted.filter(item => (!returning || (!item.stock && !item.group && !item.operation)) && (item.kind === (customer ? "sale" : "purchase") ||
    ((voucher || kind === "apply-advance") && item.kind === (customer ? "opening-receivable" : "opening-payable"))));
  const advances = posted.filter(item => item.kind === "customer-advance" || item.kind === "supplier-advance");
  let preview: ReturnType<typeof priceInvoice> | undefined;
  if (invoice) try { preview = priceInvoice(lines, book.rateBps, treatment); } catch { /* Incomplete form rows have no price preview. */ }
  const previewLines = preview && (kind === "sale" || kind === "purchase") ? journalEffects(book, {
    kind, id: "", journalId: "", reference: "", date: defaultDate, appliedMinor: 0, netMinor: preview.netMinor, taxMinor: preview.taxMinor,
  }) : [];

  function updateLine(index: number, update: Partial<InvoiceFormLine>) {
    setLines(rows => rows.map((line, position) => position === index ? { ...line, ...update } : line));
  }
  return <section className="trial-card"><h2>{t("مستند تجاري جديد", "New commercial document")}</h2>
    <form className="v4-document-form" onSubmit={event => {
      const main = event.currentTarget;
      onForm(event, form => {
        const base = { reference: value(form, "reference"), date: value(form, "date") };
        const settlement = { amount: value(form, "amount"), treasury: value(form, "treasury") as Treasury };
        const allocations = Array.from({ length: allocationRows }, (_, index) => ({ invoiceId: value(form, `invoice-${index}`), amount: value(form, `applied-${index}`) })).filter(item => item.invoiceId || item.amount);
        const withTax = form.has("settlement-tax");
        let input: DocumentInput;
        if (kind === "sale" || kind === "purchase") input = { ...base, kind, partyId: value(form, "party"), dueDate: value(form, "due"), lines, treatment };
        else if (kind === "opening-receivable" || kind === "opening-payable") input = { ...base, kind, partyId: value(form, "party"), dueDate: value(form, "due"), amount: settlement.amount };
        else if (kind === "customer-advance" || kind === "supplier-advance") input = { ...base, kind, partyId: value(form, "party"), ...settlement };
        else if (kind === "apply-advance") input = { ...base, kind, advanceId, allocations };
        else if (kind === "reversal") input = { ...base, kind, reversalOfId: value(form, "reverse") };
        else if (kind === "refund") input = { ...base, kind, refundSourceId: value(form, "refundSource"), ...settlement };
        else if (kind === "transfer") input = { ...base, kind, ...settlement };
        else if (kind === "receipt" || kind === "payment") input = multi ? { ...base, kind, allocations, treasury: settlement.treasury, withTax }
          : { ...base, kind, invoiceId: value(form, "invoice"), ...settlement, withTax };
        else input = { ...base, kind, invoiceId: value(form, "invoice"), ...settlement, deferRefund: form.has("deferRefund") };
        dispatch({ action: "create", document: input }, id => {
          main.reset(); setLines([{ description: "", units: 1, unitPrice: "" }]); saved(id);
          setAdvance("");
        });
      });
    }}>
      <div className="trial-fields">
        <label>{t("نوع المستند", "Document type")}<select value={kind} onChange={event => setKind(event.target.value as CommercialKind)}>
          {commercialKinds.map(item => <option key={item} value={item}>{localized(t, titles[item])}</option>)}
        </select></label>
        <label>{t("المرجع التجاري", "Commercial reference")}<input name="reference" required maxLength={36} placeholder="EX-001"/></label>
        <label>{t("تاريخ المستند", "Document date")}<input name="date" required type="date" defaultValue={defaultDate}/></label>
      </div>
      {invoice ? <>
        <div className="trial-fields" key={kind}>
          <label>{kind === "sale" ? t("العميل", "Customer") : t("المورد", "Supplier")}<select required name="party" defaultValue=""><option value="">{t("اختر الطرف", "Select a party")}</option>
            {parties.map(party => <option key={party.id} value={party.id}>{party.name}</option>)}</select></label>
          <label>{t("تاريخ الاستحقاق (اختياري مع شروط السداد)", "Due date (optional with payment terms)")}<input name="due" type="date"/></label>
          <label>{t("طريقة الضريبة", "Tax treatment")}<select value={treatment} onChange={event => setTreatment(event.target.value as TaxTreatment)}>
            <option value="exclusive">{t("تضاف إلى السعر", "Tax exclusive")}</option><option value="inclusive">{t("السعر شامل الضريبة", "Tax inclusive")}</option><option value="exempt">{t("معفى في المثال", "Exempt in example")}</option></select></label>
        </div>
        {!parties.length && <p>{t("أضف الطرف من قسم الأطراف والكشوف قبل حفظ الفاتورة.", "Add the party under Parties & statements before saving an invoice.")}</p>}
        {lines.map((line, index) => <fieldset key={index} className="trial-fields v4-invoice-line"><legend>{t("بند", "Line")} {index + 1}</legend>
          <label>{t("وصف البند", "Line description")}<input required maxLength={120} value={line.description} onChange={event => updateLine(index, { description: event.target.value })}/></label>
          <label>{t("الكمية", "Quantity")}<input type="number" required min={1} max={10000} value={line.units || ""} onChange={event => updateLine(index, { units: Number(event.target.value) })}/></label>
          <label>{t("سعر الوحدة بالجنيه", "Unit price in EGP")}<input inputMode="decimal" required value={line.unitPrice} onChange={event => updateLine(index, { unitPrice: event.target.value })}/></label>
          {lines.length > 1 && <button type="button" className="trial-secondary" onClick={() => setLines(old => old.filter((_, i) => i !== index))}>{t("إزالة البند", "Remove line")} {index + 1}</button>}
        </fieldset>)}
        <div className="trial-actions"><button type="button" className="trial-secondary" disabled={lines.length >= 12} onClick={() => setLines(old => [...old, { description: "", units: 1, unitPrice: "" }])}>{t("إضافة بند", "Add line")}</button>
          {preview && <p aria-live="polite">{t("صافي", "Net")} {money(preview.netMinor)} · {t("ضريبة", "Tax")} {money(preview.taxMinor)} · {t("الإجمالي", "Total")} {money(preview.netMinor + preview.taxMinor)}</p>}</div>
        {previewLines.length > 0 && <Table label={t("أثر الفاتورة قبل الحفظ", "Invoice impact before saving")} headings={[t("الحساب", "Account"), t("مدين", "Debit"), t("دائن", "Credit")]}
          rows={previewLines.map(line => ({ id: line.accountId, cells: [accountName(state.accounts.find(account => account.id === line.accountId)), money(line.debitMinor), money(line.creditMinor)] }))}/>}
      </> : <>
        {voucher && <label><input type="checkbox" checked={multi} onChange={event => setMulti(event.target.checked)}/> {t("توزيع على عدة فواتير", "Allocate across invoices")}</label>}
        <div className="trial-fields" key={kind}>
        {kind === "apply-advance" && <label>{t("الدفعة المقدمة", "Advance")}
          <select value={advanceId} required onChange={event => setAdvance(event.target.value)}><option value="">{t("اختر دفعة مرحّلة", "Select a posted advance")}</option>
            {advances.map(item => <option key={item.id} value={item.id}>{item.reference} · {book.parties.find(party => party.id === item.partyId)?.name}</option>)}</select></label>}
        {kind === "reversal" && <label>{t("المستند المراد عكسه", "Document to reverse")}
          <select name="reverse" required defaultValue=""><option value="">{t("اختر مستندًا مرحّلًا", "Select a posted document")}</option>
            {posted.filter(item => isReversible(item) && !book.documents.some(value => value.reversalOfId === item.id))
              .map(item => <option key={item.id} value={item.id}>{item.reference}</option>)}</select></label>}
        {kind === "refund" && <label>{t("مصدر مبلغ الرد", "Refund source")}<select name="refundSource" required>
          <option value="">{t("اختر إشعارًا أو دفعة مقدمة", "Choose a credit note or advance")}</option>
          {posted.filter(source => refundRemaining(source, posted) > 0).map(source => <option key={source.id} value={source.id}>
            {source.reference} · {decimal(refundRemaining(source, posted))} EGP</option>)}</select></label>}
        {returning && <label><input name="deferRefund" type="checkbox"/> {t("احتفظ بالمتبقي لرد منفصل بعد الاعتماد", "Hold remaining balance for separate approved refund")}</label>}
        {(opening || advance) && <label>{t("الطرف", "Counterparty")}<select required name="party" defaultValue=""><option value="">{t("اختر الطرف", "Select a party")}</option>
          {parties.map(party => <option key={party.id} value={party.id}>{party.name}</option>)}</select></label>}
        {opening && <label>{t("تاريخ الاستحقاق", "Due date")}<input name="due" type="date" defaultValue={defaultDate} required/></label>}
        {!useAllocations && (voucher || kind === "sales-credit" || kind === "purchase-return") && <label>{t("الفاتورة الأصلية", "Original invoice")}<select name="invoice" required defaultValue=""><option value="">{t("اختر فاتورة مرحّلة", "Select a posted invoice")}</option>
          {targets.map(item => <option key={item.id} value={item.id}>{item.reference}</option>)}</select></label>}
        {!useAllocations && kind !== "reversal" && <label>{kind === "sales-credit" || kind === "purchase-return" ? t("قيمة المرتجع قبل الضريبة", "Return amount before tax") : t("المبلغ بالجنيه", "Amount in EGP")}<input name="amount" inputMode="decimal" required/></label>}
        {!opening && kind !== "reversal" && kind !== "apply-advance" && <label>{kind === "transfer" ? t("التحويل من", "Transfer from") : t("الخزنة أو البنك", "Cash or bank")}<select name="treasury"><option value="cash">{t("الخزنة", "Cash")}</option><option value="bank">{t("البنك", "Bank")}</option></select></label>}
        </div>
        {voucher && <label><input type="checkbox" name="settlement-tax"/> {t("تطبيق ضريبة تسوية توضيحية", "Apply illustrative settlement tax")}</label>}
        {useAllocations && <>
          {Array.from({ length: allocationRows }, (_, index) => <fieldset className="v4-invoice-line trial-fields" key={`${kind}:${advanceId}:${index}`}>
            <legend>{t("تخصيص", "Allocation")} {index + 1}</legend>
            <label>{t("الفاتورة", "Invoice")}<select name={`invoice-${index}`}><option value="">{t("اختر فاتورة", "Select invoice")}</option>{targets.map(item => <option key={item.id} value={item.id}>{item.reference}</option>)}</select></label>
            <label>{t("المبلغ", "Amount")}<input name={`applied-${index}`} inputMode="decimal"/></label>
          </fieldset>)}
          <button type="button" className="trial-secondary" disabled={allocationRows >= 20} onClick={() => setAllocationRows(old => old + 1)}>{t("إضافة تخصيص", "Add allocation")}</button>
        </>}
      </>}
      <button disabled={busy}>{t("حفظ المستند كمسودة", "Save document draft")}</button>
    </form>
  </section>;
}

function DocumentDetail({ state, document, t, busy, dispatch, access, openJournal, discarded }: Common & { document: CommercialDocument; openJournal(id: string): void; discarded(): void }) {
  const entry = commercialEntry(state, document);
  const [posting, setPosting] = useState(false);
  const act = (action: JournalAction) => { if (entry) dispatch({ action, id: document.id, version: entry.revision }, () => setPosting(false)); };
  const author = !access || Boolean(entry && access.authored.includes(entry.id));
  const review = !access || (access.review && !author);
  const header = t("معاينة القيد المولّد", "Generated journal preview");
  const book = commercialBook(state)!;
  const party = book.parties.find(item => item.id === document.partyId);
  const stock = inventoryBook(state), plan = document.stock;
  return <section className="trial-card v41-printable" data-commercial-detail={document.reference}>
    <header><div><h2>{localized(t, titles[document.kind])} <bdi>{document.reference}</bdi></h2>
      <p><bdi>{document.date}</bdi> · {money(gross(document))} {party ? ` · ${party.name}` : ""}</p></div>
      {entry && <span className="v2-badge" data-state={entry.status}>{showStatus(entry.status, t, Boolean(access))}</span>}</header>
    {document.lines && <><p>{t("صافي", "Net")} {money(document.netMinor)} · {t("ضريبة", "Tax")} {money(document.taxMinor)}</p>
      <Table label={t("بنود الفاتورة", "Invoice items")} headings={[t("الوصف", "Description"), t("الكمية", "Quantity"), t("الصافي", "Net"), t("الضريبة", "Tax")]}
        rows={document.lines.map((item, index) => ({ id: String(index), cells: [item.description, item.units, money(item.netMinor), money(item.taxMinor)] }))}/></>}
    {plan && <Table label={t("بند المخزون", "Stock item")} headings={[t("الصنف", "Item"), t("المستودع", "Warehouse"), t("حركة وحدات الأساس", "Base unit movement"), t("الصافي", "Net"), t("الضريبة", "Tax"), t("التكلفة", "Cost")]}
      rows={plan.movements.map(row => ({ id: row.warehouseId, cells: [stock?.items.find(item => item.id === row.itemId)?.name,
        stock?.warehouses.find(item => item.id === row.warehouseId)?.name, row.quantity / stockScale, money(plan.net), money(plan.tax), money(plan.cost)] }))}/>}
    {document.group && <Table label={t("بنود المخزون والخدمات", "Stock and service lines")}
      headings={[t("البند", "Line"), t("الصنف", "Item"), t("الكمية", "Quantity"), t("الصافي", "Net"), t("الضريبة", "Tax"), t("التكلفة", "Cost")]}
      rows={document.group.rows.map((row, index) => ({ id: String(index), cells: [index + 1, row.label, (row.quantity / stockScale) + " " + row.unit,
        money(row.net), money(row.tax), money(row.cost)] }))}/>}
    {Boolean(document.withheldMinor) && <p>{t("ضريبة التسوية التوضيحية", "Illustrative settlement tax")} {money(document.withheldMinor!)}</p>}
    {document.allocations?.length ? <Table label={t("التخصيصات", "Allocations")} headings={[t("الفاتورة", "Invoice"), t("المبلغ", "Amount")]}
      rows={document.allocations.map(item => ({ id: item.invoiceId, cells: [book.documents.find(doc => doc.id === item.invoiceId)?.reference, money(item.amountMinor)] }))}/> : null}
    {(document.kind === "sales-credit" || document.kind === "purchase-return") && <p>
      {t("تسوية بالفاتورة", "Applied to invoice")} {money(document.appliedMinor)} ·
      {document.deferRefund ? t("مبلغ متاح للرد لاحقًا", "Amount available for later refund") : t("مرتجع نقدي أو بنكي", "Treasury refund")}
      {" "}{money(gross(document) - document.appliedMinor)}
    </p>}
    {entry ? <>
      <h3>{header}</h3>
      <Table label={header} headings={[t("الحساب", "Account"), t("مدين", "Debit"), t("دائن", "Credit")]} rows={entry.lines.map(line => ({ id: line.id,
        cells: [accountName(state.accounts.find(account => account.id === line.accountId && account.organizationId === state.companyId)), money(line.debitMinor), money(line.creditMinor)] }))}/>
      <p>{entry.status === "POSTED" ? t("المستند مؤثر في الأستاذ والتقارير.", "The document is included in the ledger and reports.") :
        t("المعاينة تبين الحسابات المدينة والدائنة. الأرصدة تتغير بعد الترحيل.", "The preview shows the accounts debited and credited. Balances change on posting.")}</p>
      <div className="trial-actions v41-print-exclude">
        {entry.status === "DRAFT" && author && (!access || access.draft) && <><button type="button" disabled={busy} onClick={() => act("submit")}>{localized(t, actionNames.submit)}</button>
          <button type="button" className="trial-secondary" disabled={busy} onClick={() => {
            if (window.confirm(t("حذف المسودة وقيدها غير المرحّل؟", "Remove this draft and its unposted journal?"))) dispatch({ action: "discard", id: document.id, version: entry.revision }, discarded);
          }}>{t("حذف المسودة", "Remove draft")}</button></>}
        {entry.status === "PENDING_APPROVAL" && review && <><button type="button" disabled={busy} onClick={() => act("approve")}>{access ? t("اعتماد المستند", "Approve document") : localized(t, actionNames.approve)}</button>
          <button type="button" className="trial-secondary" disabled={busy} onClick={() => act("return")}>{localized(t, actionNames.return)}</button></>}
        {entry.status === "APPROVED" && (!access || access.control) && <><button type="button" disabled={busy} onClick={() => posting ? act("post") : setPosting(true)}>{posting ? localized(t, actionNames.post) : t("ترحيل المستند", "Post document")}</button>
          {posting ? <button type="button" className="trial-secondary" onClick={() => setPosting(false)}>{t("إلغاء", "Cancel")}</button> :
            review && <button type="button" className="trial-secondary" disabled={busy} onClick={() => act("return")}>{localized(t, actionNames.return)}</button>}</>}
        <button type="button" className="trial-secondary" onClick={() => openJournal(entry.id)}>{t("عرض في اليومية", "View in journal")}</button>
        <button type="button" className="trial-secondary" onClick={() => window.print()}>{t("طباعة / حفظ PDF", "Print / save PDF")}</button>
      </div>
    </> : <p role="alert">{t("قيد المستند غير متاح. راجع Guardian.", "The source journal is missing. Check Guardian.")}</p>}
  </section>;
}

function Parties({ state, book, t, busy, dispatch, access, through }: Common & { book: CompanyCommercialBook; through: string }) {
  const [partyId, setParty] = useState("");
  const report = partyId ? partyStatement(state, partyId, through) : [];
  const party = book.parties.find(item => item.id === partyId);
  const advances = party ? commercialReport(state, through).advances.filter(item => item.document.partyId === party.id) : [];
  return <section className="trial-card"><h2>{t("العملاء والموردون", "Customers and suppliers")}</h2>
    {(!access || access.draft) && <form className="trial-fields" onSubmit={event => {
      const main = event.currentTarget;
      onForm(event, form => dispatch({ action: "add-party", kind: value(form, "role") as PartyKind, name: value(form, "party-name") }, id => { main.reset(); setParty(id); }));
    }}>
      <label>{t("نوع الطرف", "Party type")}<select name="role"><option value="customer">{t("عميل", "Customer")}</option><option value="supplier">{t("مورد", "Supplier")}</option></select></label>
      <label>{t("اسم افتراضي", "Fictional name")}<input name="party-name" required maxLength={80}/></label>
      <button disabled={busy}>{t("إضافة طرف", "Add party")}</button>
    </form>}
    <label>{t("كشف حساب الطرف", "Party statement")}<select value={partyId} onChange={event => setParty(event.target.value)}><option value="">{t("اختر الطرف", "Select a party")}</option>
      {book.parties.map(party => <option key={party.id} value={party.id}>{party.name} · {party.kind === "customer" ? t("عميل", "Customer") : t("مورد", "Supplier")}</option>)}</select></label>
    {party && <form key={party.id} className="trial-fields" onSubmit={event => onForm(event, form => dispatch({ action: "party-terms", id: party.id,
      termsDays: Number(value(form, "days")), creditLimit: value(form, "credit-limit") }))}>
      <label>{t("مهلة السداد بالأيام", "Payment terms in days")}<input name="days" type="number" min="0" max="365" required defaultValue={party.termsDays ?? 0}/></label>
      <label>{t("حد الائتمان بالجنيه", "Credit limit in EGP")}<input name="credit-limit" inputMode="decimal" defaultValue={party.creditLimitMinor === undefined ? "" : decimal(party.creditLimitMinor)}/></label>
      <button disabled={busy || (access && !access.draft)}>{t("حفظ الشروط", "Save terms")}</button>
    </form>}
    {report.length ? <Table label={t("كشف الحساب", "Account statement")} headings={[t("التاريخ", "Date"), t("المستند", "Document"), t("مدين", "Debit"), t("دائن", "Credit"), t("الرصيد", "Balance")]}
      rows={report.map(({ document, balance, debit, credit }) => ({ id: document.id,
        cells: [<bdi key="date">{document.date}</bdi>, document.reference, money(debit), money(credit), money(balance)] }))}/>
      : <p>{t("يظهر الكشف بعد اختيار الطرف وترحيل مستنداته.", "Select a party with posted documents to see the statement.")}</p>}
    {advances.length > 0 && <Table label={t("دفعات الطرف المقدمة", "Party advances")} headings={[t("الدفعة", "Advance"), t("القيمة", "Amount"), t("المتبقي للتخصيص", "Unallocated")]}
      rows={advances.map(({ document, open }) => ({ id: document.id, cells: [document.reference, money(gross(document)), money(open)] }))}/>}
  </section>;
}

function Aging({ report, book, t }: { report: ReturnType<typeof commercialReport>; book: CompanyCommercialBook; t: Translate }) {
  const parties = new Map(book.parties.map(party => [party.id, party.name]));
  const buckets = [t("غير مستحق", "Not overdue"), "1–30", "31–60", "61–90", "91+"];
  const discrepancy = report.receivableDifference || report.payableDifference || [...report.taxChecks, ...report.advanceChecks].some(item => item.difference);
  return <>
    <section className="trial-card"><h2>{t("أعمار الديون", "Aging reports")}</h2>
      {(["sale", "purchase"] as const).map(kind => {
        const label = kind === "sale" ? t("مدينون", "Receivables") : t("دائنون", "Payables");
        const items = report.invoices.filter(row => (kind === "sale" ? ["sale", "opening-receivable"] : ["purchase", "opening-payable"]).includes(row.document.kind) && row.open !== 0);
        return <div className="v4-table-stack" key={kind}><h3>{label}</h3>
          <dl className="v4-aging-buckets">{buckets.map((bucket, index) => <div key={bucket}>
            <dt>{index === 0 ? bucket : <bdi dir="ltr">{bucket}</bdi>}</dt><dd>{money(items.filter(row => row.bucket === index).reduce((sum, row) => sum + row.open, 0))}</dd>
          </div>)}</dl>
          {items.length ? <Table label={label} headings={[t("الفاتورة", "Invoice"), t("الطرف", "Party"), t("الاستحقاق", "Due"), t("أيام التأخير", "Days overdue"), t("الرصيد", "Balance")]}
            rows={items.map(({ document, open, days }) => ({ id: document.id,
              cells: [document.reference, parties.get(document.partyId ?? ""), <bdi key="date">{document.dueDate}</bdi>, days, money(open)] }))}/>
            : <p>{t("لا توجد فواتير مفتوحة في التاريخ المحدد.", "There are no open invoices on the selected date.")}</p>}
        </div>;
      })}
    </section>
    <section className="trial-card"><h2>{t("مطابقة الدفتر التجاري مع الأستاذ", "Commercial subledger reconciliation")}</h2>
      <Table label={t("نتيجة المطابقة", "Reconciliation results")} headings={[t("الحساب", "Account"), t("الدفتر التجاري", "Subledger"), t("الأستاذ العام", "General ledger"), t("الفرق", "Difference")]}
        rows={[{ id: "ar", cells: [t("مدينون", "Receivables"), money(report.receivable), money(report.controlReceivable), money(report.receivableDifference)] },
          { id: "ap", cells: [t("دائنون", "Payables"), money(report.payable), money(report.controlPayable), money(report.payableDifference)] }]}/>
      <p role="status">{discrepancy ? t("يوجد فرق. راجع Guardian والحركات على الحسابات الرقابية.", "A difference remains. Review Guardian and entries on the control accounts.") : t("أرصدة الدفتر التجاري تطابق الأستاذ العام.", "Subledger balances match the general ledger.")}</p>
      <Table label={t("الضرائب والدفعات المقدمة", "Tax and advances")} headings={[t("الرقابي", "Control"), t("الدفتر التجاري", "Subledger"), t("الأستاذ العام", "General ledger"), t("الفرق", "Difference")]}
        rows={[...report.taxChecks, ...report.advanceChecks].map(item => ({ id: item.account, cells: [controlName(item.account, t), money(item.subledger), money(item.ledger), money(item.difference)] }))}/>
    </section>
  </>;
}

function controlName(account: string, t: Translate) {
  const labels: Record<string, readonly [string, string]> = {
    inputTax: ["ضريبة المشتريات", "Input tax"], outputTax: ["ضريبة المبيعات", "Output tax"], collectionTax: ["ضريبة التحصيل", "Collection tax"],
    withholdingTax: ["ضريبة الاستقطاع", "Withholding tax"], customerAdvance: ["مقدمات العملاء", "Customer advances"], supplierAdvance: ["مقدمات الموردين", "Supplier advances"],
  };
  return localized(t, labels[account]);
}

function TreasuryReport({ state, report, book, t, open }: Common & { report: ReturnType<typeof commercialReport>; book: CompanyCommercialBook; open(id: string): void }) {
  const lines = report.posted.flatMap(document => (commercialEntry(state, document)?.lines ?? [])
    .filter(line => line.accountId === book.accounts.cash || line.accountId === book.accounts.bank)
    .map(line => ({ id: line.id, cells: [<bdi key="date">{document.date}</bdi>, <button key="open" type="button" className="trial-text" onClick={() => open(document.id)}>{document.reference}</button>,
      line.accountId === book.accounts.cash ? t("الخزنة", "Cash") : t("البنك", "Bank"), money(line.debitMinor), money(line.creditMinor)] })));
  return <section className="trial-card"><h2>{t("حركات الخزنة والبنك التجارية", "Commercial cash and bank movements")}</h2>
    <p>{t("الأرصدة تشمل كل القيود المرحلة على الحسابين التجاريين. الجدول يعرض المستندات التجارية المرتبطة.", "Balances include all posted entries on the two commercial accounts. The table shows linked commercial documents.")}</p>
    {lines.length ? <Table label={t("حركات السيولة", "Treasury movements")} headings={[t("التاريخ", "Date"), t("المستند", "Document"), t("الحساب", "Account"), t("داخل", "In"), t("خارج", "Out")]} rows={lines}/>
      : <p>{t("تظهر الحركة بعد ترحيل سند أو تحويل.", "Post a voucher or transfer to see movements.")}</p>}
  </section>;
}
