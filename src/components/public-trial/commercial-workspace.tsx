"use client";

import { useState, type ReactNode } from "react";
import { addCommercialParty, advanceCommercial, commercialBook, commercialEntry, commercialFindings, commercialReport, createCommercialDocument,
  discardCommercialDraft, gross, initializeCommercial, partyStatement, priceInvoice, setCommercialTax } from "@/application/public-trial/commercial";
import { commercialKinds, type CommercialDocument, type CommercialKind, type CompanyCommercialBook, type DocumentInput,
  type InvoiceFormLine, type PartyKind, type TaxTreatment, type Treasury } from "@/application/public-trial/commercial-types";
import { activeCompany, decimal, type JournalAction, type Trial } from "@/application/public-trial/ledger";
import { onForm, value } from "./editor";
import { accountName, type Apply } from "./guided-views";
import { localized, statusNames, type Translate } from "./labels";

const titles = {
  sale: ["فاتورة مبيعات", "Sales invoice"], purchase: ["فاتورة مشتريات", "Purchase invoice"],
  "sales-credit": ["إشعار دائن / مرتجع بيع", "Sales credit note / return"], "purchase-return": ["مرتجع مشتريات", "Purchase return"],
  receipt: ["سند قبض", "Receipt voucher"], payment: ["سند صرف", "Payment voucher"], transfer: ["تحويل خزنة وبنك", "Cash / bank transfer"],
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
};
const money = (minor: number) => <bdi>{decimal(minor)} EGP</bdi>;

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
      <div><strong>{localized(t, ruleNames[issue.rule])}</strong><small><bdi>{issue.reference}</bdi></small></div>
      {issue.id && <button type="button" className="trial-secondary" onClick={() => open(issue.id!)}>{t("افتح المستند", "Open document")}</button>}
    </li>)}</ul> : <p>{t("لم تظهر ملاحظات تجارية في التاريخ المحدد.", "No commercial findings for the selected date.")}</p>}
  </section>;
}

type Common = { state: Trial; t: Translate; busy: boolean; apply: Apply };
const panels = [["documents", "المستندات", "Documents"], ["parties", "الأطراف والكشوف", "Parties & statements"],
  ["aging", "الأعمار والمطابقة", "Aging & reconciliation"], ["treasury", "الخزنة والبنك", "Cash & bank"], ["tax", "الضريبة والرقابة", "Tax & controls"]] as const;
type Panel = typeof panels[number][0];

export function CommercialWorkspace({ state, t, busy, apply, focusDocument, openJournal }: Common & { focusDocument?: string; openJournal(id: string): void }) {
  const company = activeCompany(state)!;
  const book = commercialBook(state);
  const [panel, setPanel] = useState<Panel>("documents");
  const [selected, setSelected] = useState(focusDocument ?? "");
  const [through, setThrough] = useState(`${company.year}-12-31`);
  const [filter, setFilter] = useState("");
  const showDocument = (id: string) => { setPanel("documents"); setFilter(""); setSelected(id); };

  if (!book) return <section className="trial-card v4-commercial-intro">
    <h2>{t("فواتير الشركة من المستند إلى الأستاذ", "From commercial documents to the ledger")}</h2>
    <p>{t("فعّل دفترًا تدريبيًا مستقلًا للعملاء والموردين والخزنة والبنك. عند التفعيل تُضاف حسابات مخصصة داخل دليل الشركة.", "Enable a practice subledger for customers, suppliers, cash and bank. Setup adds dedicated posting accounts to this company.")}</p>
    <p>{t("لبيانات اصطناعية فقط. نسبة الضريبة الافتراضية 10% للتوضيح ويمكن تغييرها.", "Synthetic data only. The default 10% tax is illustrative and configurable.")}</p>
    <button type="button" disabled={busy} onClick={() => void apply(initializeCommercial)}>{t("تفعيل الدفتر التجاري", "Enable commercial workspace")}</button>
  </section>;

  const report = commercialReport(state, through);
  const document = book.documents.find(item => item.id === selected);
  const common = { state, t, busy, apply };
  return <div className="v4-commercial">
    <section className="trial-card v4-commercial-intro">
      <header><div><p className="trial-kicker">{t("دفتر تجاري تجريبي", "Commercial sandbox")}</p>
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
    {panel === "documents" && <>
      <DocumentForm {...common} book={book} defaultDate={company.openingDate} saved={showDocument}/>
      <section className="trial-card"><header><h2>{t("سجل المستندات التجارية", "Commercial documents")}</h2>
        <label>{t("ابحث بالمرجع", "Find by reference")}<input type="search" value={filter} onChange={event => setFilter(event.target.value)}/></label></header>
        {book.documents.length ? <ul className="trial-list">{book.documents.filter(item => item.reference.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())).slice().reverse().map(item => {
          const status = commercialEntry(state, item)?.status;
          return <li key={item.id}><div><strong><bdi>{item.reference}</bdi></strong><small>{localized(t, titles[item.kind])} · {money(gross(item))}</small></div>
            <span className="v2-badge" data-state={status}>{status ? localized(t, statusNames[status]) : t("قيد مفقود", "Journal missing")}</span>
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
        <form className="trial-fields" onSubmit={event => onForm(event, form => void apply(next => setCommercialTax(next, value(form, "tax"))))}>
          <label>{t("نسبة الضريبة (%)", "Tax rate (%)")}<input name="tax" type="number" required min="0" max="100" step="0.01" defaultValue={decimal(book.rateBps)}/></label>
          <button disabled={busy}>{t("حفظ النسبة", "Save tax rate")}</button>
        </form>
      </section>
      <CommercialControls {...{state, through, t}} open={showDocument}/>
    </>}
  </div>;
}

function DocumentForm({ state, book, t, busy, apply, defaultDate, saved }: Common & { book: CompanyCommercialBook; defaultDate: string; saved(id: string): void }) {
  const [kind, setKind] = useState<CommercialKind>("sale");
  const [treatment, setTreatment] = useState<TaxTreatment>("exclusive");
  const [lines, setLines] = useState<InvoiceFormLine[]>([{ description: "", units: 1, unitPrice: "" }]);
  const invoice = kind === "sale" || kind === "purchase";
  const parties = book.parties.filter(party => party.kind === (kind === "sale" ? "customer" : "supplier"));
  const targets = book.documents.filter(item => item.kind === (kind === "receipt" || kind === "sales-credit" ? "sale" : "purchase") && commercialEntry(state, item)?.status === "POSTED");
  let preview: ReturnType<typeof priceInvoice> | undefined;
  if (invoice) try { preview = priceInvoice(lines, book.rateBps, treatment); } catch { /* Incomplete form rows have no price preview. */ }

  function updateLine(index: number, update: Partial<InvoiceFormLine>) {
    setLines(rows => rows.map((line, position) => position === index ? { ...line, ...update } : line));
  }
  return <section className="trial-card"><h2>{t("مستند تجاري جديد", "New commercial document")}</h2>
    <form className="v4-document-form" onSubmit={event => {
      const main = event.currentTarget;
      onForm(event, form => {
        const base = { reference: value(form, "reference"), date: value(form, "date") };
        const settlement = { amount: value(form, "amount"), treasury: value(form, "treasury") as Treasury };
        const input: DocumentInput = kind === "sale" || kind === "purchase" ? { ...base, kind, partyId: value(form, "party"), dueDate: value(form, "due"), lines, treatment }
          : kind === "transfer" ? { ...base, kind, ...settlement } : { ...base, kind, invoiceId: value(form, "invoice"), ...settlement };
        let id = "";
        void apply(next => { id = createCommercialDocument(next, input).id; }, () => {
          main.reset(); setLines([{ description: "", units: 1, unitPrice: "" }]); saved(id);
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
          <label>{t("تاريخ الاستحقاق", "Due date")}<input name="due" type="date" required defaultValue={defaultDate}/></label>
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
      </> : <div className="trial-fields" key={kind}>
        {kind !== "transfer" && <label>{t("الفاتورة الأصلية", "Original invoice")}<select name="invoice" required defaultValue=""><option value="">{t("اختر فاتورة مرحّلة", "Select a posted invoice")}</option>
          {targets.map(item => <option key={item.id} value={item.id}>{item.reference}</option>)}</select></label>}
        <label>{kind === "sales-credit" || kind === "purchase-return" ? t("قيمة المرتجع قبل الضريبة", "Return amount before tax") : t("المبلغ بالجنيه", "Amount in EGP")}<input name="amount" inputMode="decimal" required/></label>
        <label>{kind === "transfer" ? t("التحويل من", "Transfer from") : t("الخزنة أو البنك", "Cash or bank")}<select name="treasury"><option value="cash">{t("الخزنة", "Cash")}</option><option value="bank">{t("البنك", "Bank")}</option></select></label>
      </div>}
      <button disabled={busy}>{t("حفظ المستند كمسودة", "Save document draft")}</button>
    </form>
  </section>;
}

function DocumentDetail({ state, document, t, busy, apply, openJournal, discarded }: Common & { document: CommercialDocument; openJournal(id: string): void; discarded(): void }) {
  const entry = commercialEntry(state, document);
  const [posting, setPosting] = useState(false);
  const act = (action: JournalAction) => void apply(next => advanceCommercial(next, document.id, action), () => setPosting(false));
  const header = t("معاينة القيد المولّد", "Generated journal preview");
  return <section className="trial-card" data-commercial-detail={document.reference}>
    <header><div><h2>{localized(t, titles[document.kind])} <bdi>{document.reference}</bdi></h2>
      <p><bdi>{document.date}</bdi> · {money(gross(document))}</p></div>
      {entry && <span className="v2-badge" data-state={entry.status}>{localized(t, statusNames[entry.status])}</span>}</header>
    {document.lines && <p>{t("صافي", "Net")} {money(document.netMinor)} · {t("ضريبة", "Tax")} {money(document.taxMinor)}</p>}
    {(document.kind === "sales-credit" || document.kind === "purchase-return") && <p>
      {t("تسوية بالفاتورة", "Applied to invoice")} {money(document.appliedMinor)} · {t("مرتجع نقدي أو بنكي", "Treasury refund")} {money(gross(document) - document.appliedMinor)}
    </p>}
    {entry ? <>
      <h3>{header}</h3>
      <Table label={header} headings={[t("الحساب", "Account"), t("مدين", "Debit"), t("دائن", "Credit")]} rows={entry.lines.map(line => ({ id: line.id,
        cells: [accountName(state.accounts.find(account => account.id === line.accountId && account.organizationId === state.companyId)), money(line.debitMinor), money(line.creditMinor)] }))}/>
      <div className="trial-actions">
        {entry.status === "DRAFT" && <><button type="button" disabled={busy} onClick={() => act("submit")}>{localized(t, actionNames.submit)}</button>
          <button type="button" className="trial-secondary" disabled={busy} onClick={() => {
            if (window.confirm(t("حذف المسودة وقيدها غير المرحّل؟", "Remove this draft and its unposted journal?"))) void apply(next => discardCommercialDraft(next, document.id), discarded);
          }}>{t("حذف المسودة", "Remove draft")}</button></>}
        {entry.status === "PENDING_APPROVAL" && <><button type="button" disabled={busy} onClick={() => act("approve")}>{localized(t, actionNames.approve)}</button>
          <button type="button" className="trial-secondary" disabled={busy} onClick={() => act("return")}>{localized(t, actionNames.return)}</button></>}
        {entry.status === "APPROVED" && <><button type="button" disabled={busy} onClick={() => posting ? act("post") : setPosting(true)}>{posting ? localized(t, actionNames.post) : t("ترحيل المستند", "Post document")}</button>
          {posting ? <button type="button" className="trial-secondary" onClick={() => setPosting(false)}>{t("إلغاء", "Cancel")}</button> :
            <button type="button" className="trial-secondary" disabled={busy} onClick={() => act("return")}>{localized(t, actionNames.return)}</button>}</>}
        <button type="button" className="trial-secondary" onClick={() => openJournal(entry.id)}>{t("عرض في اليومية", "View in journal")}</button>
      </div>
    </> : <p role="alert">{t("قيد المستند غير متاح. راجع Guardian.", "The source journal is missing. Check Guardian.")}</p>}
  </section>;
}

function Parties({ state, book, t, busy, apply, through }: Common & { book: CompanyCommercialBook; through: string }) {
  const [partyId, setParty] = useState("");
  const report = partyId ? partyStatement(state, partyId, through) : [];
  return <section className="trial-card"><h2>{t("العملاء والموردون", "Customers and suppliers")}</h2>
    <form className="trial-fields" onSubmit={event => {
      const main = event.currentTarget;
      onForm(event, form => { let id = ""; void apply(next => { id = addCommercialParty(next, value(form, "role") as PartyKind, value(form, "party-name")).id; }, () => { main.reset(); setParty(id); }); });
    }}>
      <label>{t("نوع الطرف", "Party type")}<select name="role"><option value="customer">{t("عميل", "Customer")}</option><option value="supplier">{t("مورد", "Supplier")}</option></select></label>
      <label>{t("اسم افتراضي", "Fictional name")}<input name="party-name" required maxLength={80}/></label>
      <button disabled={busy}>{t("إضافة طرف", "Add party")}</button>
    </form>
    <label>{t("كشف حساب الطرف", "Party statement")}<select value={partyId} onChange={event => setParty(event.target.value)}><option value="">{t("اختر الطرف", "Select a party")}</option>
      {book.parties.map(party => <option key={party.id} value={party.id}>{party.name} · {party.kind === "customer" ? t("عميل", "Customer") : t("مورد", "Supplier")}</option>)}</select></label>
    {report.length ? <Table label={t("كشف الحساب", "Account statement")} headings={[t("التاريخ", "Date"), t("المستند", "Document"), t("مدين", "Debit"), t("دائن", "Credit"), t("الرصيد", "Balance")]}
      rows={report.map(({ document, balance, debit, credit }) => ({ id: document.id,
        cells: [<bdi key="date">{document.date}</bdi>, document.reference, money(debit), money(credit), money(balance)] }))}/>
      : <p>{t("يظهر الكشف بعد اختيار الطرف وترحيل مستنداته.", "Select a party with posted documents to see the statement.")}</p>}
  </section>;
}

function Aging({ report, book, t }: { report: ReturnType<typeof commercialReport>; book: CompanyCommercialBook; t: Translate }) {
  const parties = new Map(book.parties.map(party => [party.id, party.name]));
  const buckets = [t("غير مستحق", "Not overdue"), "1–30", "31–60", "61–90", "91+"];
  return <>
    <section className="trial-card"><h2>{t("أعمار الديون", "Aging reports")}</h2>
      {(["sale", "purchase"] as const).map(kind => {
        const label = kind === "sale" ? t("مدينون", "Receivables") : t("دائنون", "Payables");
        const items = report.invoices.filter(row => row.document.kind === kind && row.open !== 0);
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
      <p role="status">{report.receivableDifference || report.payableDifference ? t("يوجد فرق. راجع Guardian والحركات على الحسابات الرقابية.", "A difference remains. Review Guardian and entries on the control accounts.") : t("أرصدة الدفتر التجاري تطابق الأستاذ العام.", "Subledger balances match the general ledger.")}</p>
    </section>
  </>;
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
