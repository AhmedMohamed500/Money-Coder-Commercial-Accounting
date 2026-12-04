"use client";

import { useState, type FormEvent } from "react";
import { classes, decimal, normal, type AccountInput, type EditableLine, type LocalCompany, type Trial } from "@/application/public-trial/ledger";
import type { AccountClass, NormalBalance } from "@/domain/accounting/types";
import type { Account, JournalEntry } from "@/domain/demo/types";
import { classNames, localized, type Translate } from "./labels";

export const value = (data: FormData, name: string) => String(data.get(name) ?? "");
export function onForm(event: FormEvent<HTMLFormElement>, action: (data: FormData) => void) {
  event.preventDefault();
  action(new FormData(event.currentTarget));
}
const blank = (): EditableLine => ({ accountId: "", debit: "", credit: "" });
export type DraftValues = { id?: string; source: "OPENING" | "MANUAL"; reference: string; date: string; memo: string; sourceDocumentId?: string; lines: EditableLine[] };
export const attachmentLabel = (kind: "invoice" | "receipt", t: Translate) => kind === "invoice" ? t("فاتورة عيّنة", "Sample invoice") : t("إيصال عيّنة", "Sample receipt");

export function AccountEditor({ original, accounts, t, busy, save }: { original?: Account; accounts: Account[]; t: Translate; busy: boolean; save: (input: AccountInput) => void }) {
  const [type, setType] = useState<AccountClass>(original?.type ?? "ASSET");
  return <form className="trial-fields" onSubmit={event => onForm(event, form => save({
    id: original?.id, code: value(form, "code"), name: value(form, "name"), type,
    normalBalance: (value(form, "side") || normal[type]) as NormalBalance,
    parentId: value(form, "parent") || undefined, postable: !form.has("group"), active: form.has("active"),
  }))}>
    <label>{t("كود الحساب", "Account code")}<input name="code" maxLength={24} required defaultValue={original?.code} dir="ltr" /></label>
    <label>{t("اسم الحساب", "Account name")}<input name="name" maxLength={120} required defaultValue={original?.name} /></label>
    <label>{t("التصنيف", "Class")}<select name="type" value={type} onChange={event => setType(event.target.value as AccountClass)}>
      {classes.map(item => <option key={item} value={item}>{localized(t, classNames[item])}</option>)}</select></label>
    <label>{t("طبيعة الحساب", "Normal side")}<select name="side" defaultValue={original?.normalBalance ?? ""}>
      <option value="">{t("حسب التصنيف", "Class default")}</option><option value="DEBIT">{t("مدين", "Debit")}</option><option value="CREDIT">{t("دائن", "Credit")}</option></select></label>
    <label>{t("المجموعة الأم", "Parent group")}<select key={type} name="parent" defaultValue={original?.type === type ? original.parentId ?? "" : ""}>
      <option value="">{t("بدون", "None")}</option>{accounts.filter(item => item.type === type && !item.postingAllowed && item.id !== original?.id)
        .map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
    <label className="trial-check"><input name="group" type="checkbox" defaultChecked={original ? !original.postingAllowed : false} />{t("مجموعة غير قابلة للترحيل", "Non-posting group")}</label>
    <label className="trial-check"><input name="active" type="checkbox" defaultChecked={original?.active ?? true} />{t("نشط", "Active")}</label>
    <button disabled={busy}>{original ? t("حفظ الحساب", "Save account") : t("إضافة حساب", "Add account")}</button>
  </form>;
}

export function DraftEditor({ opening, original, accounts, documents, company, busy, t, save }: {
  opening: boolean; original?: JournalEntry; accounts: Account[]; documents: Trial["documents"]; company: LocalCompany; busy: boolean; t: Translate; save: (draft: DraftValues) => void;
}) {
  const [lines, setLines] = useState<EditableLine[]>(original?.lines.map(line => ({ accountId: line.accountId, debit: decimal(line.debitMinor), credit: decimal(line.creditMinor) })) ?? [blank(), blank()]);
  const eligible = accounts.filter(account => account.active && account.postingAllowed && (!opening || !["REVENUE", "EXPENSE"].includes(account.type)));
  function edit(index: number, field: keyof EditableLine, text: string) { setLines(previous => previous.map((line, i) => i === index ? { ...line, [field]: text } : line)); }
  return <form className="trial-entry" onSubmit={event => onForm(event, form => save({
    id: original?.id, source: opening ? "OPENING" : "MANUAL", reference: value(form, "reference"), date: opening ? company.openingDate : value(form, "date"),
    memo: value(form, "description"), lines, sourceDocumentId: value(form, "document") || undefined,
  }))}>
    <div className="trial-fields">
      <label>{t("مرجع القيد", "Journal reference")}<input name="reference" required maxLength={42} defaultValue={original?.reference ?? (opening ? "OPENING" : "")} /></label>
      <label>{t("تاريخ القيد", "Journal date")}<input name="date" type="date" required readOnly={opening} defaultValue={original?.date ?? company.openingDate} /></label>
      <label>{t("وصف القيد", "Journal description")}<input name="description" required maxLength={240} defaultValue={original?.memo} /></label>
      <label>{t("مرفق العيّنة", "Sample attachment")}<select name="document" defaultValue={original?.sourceDocumentId ?? ""}>
        <option value="">{t("بدون", "None")}</option>{documents.map(doc => <option key={doc.id} value={doc.id}>{attachmentLabel(doc.kind, t)} · {doc.id.slice(0, 6)}</option>)}
      </select></label>
    </div>
    <div className="trial-lines">{lines.map((line, index) => <fieldset className="trial-line" key={index}>
      <legend>{t("سطر", "Line")} {index + 1}</legend>
      <label>{t("الحساب", "Account")} {index + 1}<select name="lineAccount" required value={line.accountId} onChange={event => edit(index, "accountId", event.target.value)}>
        <option value="">{t("اختر حسابًا", "Choose account")}</option>{eligible.map(account => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></label>
      <label>{t("مدين", "Debit")}<input name="debit" dir="ltr" inputMode="decimal" value={line.debit} onChange={event => edit(index, "debit", event.target.value)} /></label>
      <label>{t("دائن", "Credit")}<input name="credit" dir="ltr" inputMode="decimal" value={line.credit} onChange={event => edit(index, "credit", event.target.value)} /></label>
      {lines.length > 2 && <button type="button" className="trial-secondary" onClick={() => setLines(previous => previous.filter((_, i) => index !== i))}>{t("إزالة سطر", "Remove line")}</button>}
    </fieldset>)}</div>
    <div className="trial-actions"><button type="button" className="trial-secondary" disabled={lines.length >= 24} onClick={() => setLines(previous => [...previous, blank()])}>{t("إضافة سطر", "Add line")}</button>
      <button disabled={busy || eligible.length < 2}>{t("حفظ مسودة", "Save draft")}</button></div>
  </form>;
}

const templates = [
  ["sale", ["بيع نقدي / بنكي", "Cash or bank sale"], "ASSET", "REVENUE", ["النقدية أو البنك", "Cash or bank"], ["إيراد المبيعات", "Sales revenue"]],
  ["expense", ["مصروف إداري مدفوع", "Paid administration expense"], "EXPENSE", "ASSET", ["المصروف الإداري", "Administration expense"], ["النقدية أو البنك", "Cash or bank"]],
  ["cash", ["مصروف نقدي", "Cash expense payment"], "EXPENSE", "ASSET", ["المصروف", "Expense"], ["النقدية", "Cash"]],
  ["bank", ["مصروف من البنك", "Bank expense payment"], "EXPENSE", "ASSET", ["المصروف", "Expense"], ["البنك", "Bank"]],
  ["receipt", ["تحصيل من عميل", "Customer receipt"], "ASSET", "ASSET", ["النقدية أو البنك", "Cash or bank"], ["العملاء: حساب مدين سابق", "Existing receivable"]],
  ["supplier", ["سداد مورد", "Supplier payment"], "LIABILITY", "ASSET", ["الموردون: التزام سابق", "Existing supplier payable"], ["النقدية أو البنك", "Cash or bank"]],
] as const;
export function TemplateEditor({ accounts, company, t, busy, save }: { accounts: Account[]; company: LocalCompany; t: Translate; busy: boolean; save: (draft: DraftValues) => void }) {
  const [kind, setKind] = useState<string>(templates[0][0]);
  const [mappingError, setMappingError] = useState(false);
  const selected = templates.find(item => item[0] === kind) ?? templates[0];
  function options(type: AccountClass) { return accounts.filter(item => item.active && item.postingAllowed && !item.contra && item.type === type); }
  return <form className="trial-fields" onSubmit={event => onForm(event, form => {
    const amount = value(form, "amount");
    const debit = options(selected[2]).find(item => item.id === value(form, "debitAccount"));
    const credit = options(selected[3]).find(item => item.id === value(form, "creditAccount"));
    if (!debit || !credit || debit.id === credit.id) {
      setMappingError(true);
      return;
    }
    setMappingError(false);
    save({ source: "MANUAL", reference: value(form, "reference"), date: value(form, "date"), memo: value(form, "description"),
      lines: [{ accountId: debit.id, debit: amount, credit: "" }, { accountId: credit.id, debit: "", credit: amount }] });
  })}>
    <label>{t("نوع العملية", "Transaction type")}<select value={kind} onChange={event => { setKind(event.target.value); setMappingError(false); }}>
      {templates.map(item => <option key={item[0]} value={item[0]}>{localized(t, item[1])}</option>)}</select></label>
    <label>{t("مرجع العملية", "Transaction reference")}<input name="reference" maxLength={42} required /></label>
    <label>{t("تاريخ العملية", "Transaction date")}<input name="date" type="date" defaultValue={company.openingDate} required /></label>
    <label>{t("وصف العملية", "Transaction description")}<input name="description" maxLength={240} required /></label>
    <label>{t("المبلغ (EGP)", "Amount (EGP)")}<input name="amount" dir="ltr" inputMode="decimal" required /></label>
    <label>{t("مدين", "Debit")} · {localized(t, selected[4])}<select key={kind + "debit"} name="debitAccount" required>
      <option value="">{t("اختر", "Choose")}</option>{options(selected[2]).map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
    <label>{t("دائن", "Credit")} · {localized(t, selected[5])}<select key={kind + "credit"} name="creditAccount" required>
      <option value="">{t("اختر", "Choose")}</option>{options(selected[3]).map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
    {mappingError && <p role="alert" className="trial-error trial-wide">{t("اختر حسابين مختلفين للعملية.", "Select two different accounts for this transaction.")}</p>}
    <button disabled={busy}>{t("إنشاء مسودة العملية", "Create transaction draft")}</button>
  </form>;
}
