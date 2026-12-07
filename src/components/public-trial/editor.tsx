"use client";

import { useState, type FormEvent } from "react";
import { latestFinancialYear } from "@/application/public-trial/v7-book";
import { classes, decimal, normal, type AccountInput, type EditableLine, type LocalCompany, type Trial } from "@/application/public-trial/ledger";
import { expectedSide, roleClass, roleOf, roles, type AccountRole } from "@/application/public-trial/guidance";
import type { AccountClass, NormalBalance } from "@/domain/accounting/types";
import type { Account, JournalEntry } from "@/domain/demo/types";
import { classNames, localized, type Translate } from "./labels";
import { Impact } from "./guided-help";

export const value = (data: FormData, name: string) => String(data.get(name) ?? "");
export function onForm(event: FormEvent<HTMLFormElement>, action: (data: FormData) => void) {
  event.preventDefault();
  action(new FormData(event.currentTarget));
}
const blank = (): EditableLine => ({ accountId: "", debit: "", credit: "" });
export type DraftValues = { id?: string; source: "OPENING" | "MANUAL"; reference: string; date: string; memo: string; sourceDocumentId?: string; templateId?: string; lines: EditableLine[] };
export const attachmentLabel = (kind: "invoice" | "receipt", t: Translate) => kind === "invoice" ? t("فاتورة عيّنة", "Sample invoice") : t("إيصال عيّنة", "Sample receipt");

export function AccountEditor({ original, accounts, t, busy, save }: { original?: Account; accounts: Account[]; t: Translate; busy: boolean; save: (input: AccountInput) => void }) {
  const [type, setType] = useState<AccountClass>(original?.type ?? "ASSET");
  const [selectedRole,setRole]=useState<AccountRole | "">(original ? roleOf(original) ?? "" : "");
  const [side,setSide]=useState<NormalBalance | "">(original?.normalBalance ?? "");
  return <form className="trial-fields" onSubmit={event => onForm(event, form => save({
    id: original?.id, code: value(form, "code"), name: value(form, "name"), type,
    normalBalance: side || normal[type], trialRole:selectedRole || null,
    parentId: value(form, "parent") || undefined, postable: !form.has("group"), active: form.has("active"),
  }))}>
    <label>{t("كود الحساب", "Account code")}<input name="code" maxLength={24} required defaultValue={original?.code} dir="ltr" /></label>
    <label>{t("اسم الحساب", "Account name")}<input name="name" maxLength={120} required defaultValue={original?.name} /></label>
    <label>{t("التصنيف", "Class")}<select name="type" value={type} onChange={event => { setType(event.target.value as AccountClass); setRole(""); setSide(""); }}>
      {classes.map(item => <option key={item} value={item}>{localized(t, classNames[item])}</option>)}</select></label>
    <label>{t("دور الحساب في العمليات","Operation mapping role")}<select value={selectedRole} onChange={event=>{
      const role=event.target.value as AccountRole | "";setRole(role);if(role)setSide(expectedSide(role));
    }}>
      <option value="">{t("حساب عام","General account")}</option>{(Object.keys(roles) as AccountRole[]).filter(role=>roleClass[role]===type).map(role=><option key={role} value={role}>{localized(t,roles[role])}</option>)}
    </select></label>
    <label>{t("طبيعة الحساب", "Normal side")}<select name="side" value={side} onChange={event=>{setSide(event.target.value as NormalBalance | "");if(selectedRole&&expectedSide(selectedRole)!==(event.target.value||normal[type]))setRole("");}}>
      <option value="">{t("حسب التصنيف", "Class default")}</option><option value="DEBIT">{t("مدين", "Debit")}</option><option value="CREDIT">{t("دائن", "Credit")}</option></select></label>
    <label>{t("المجموعة الأم", "Parent group")}<select key={type} name="parent" defaultValue={original?.type === type ? original.parentId ?? "" : ""}>
      <option value="">{t("بدون", "None")}</option>{accounts.filter(item => item.type === type && !item.postingAllowed && item.id !== original?.id)
        .map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
    <label className="trial-check"><input name="group" type="checkbox" defaultChecked={original ? !original.postingAllowed : false} />{t("مجموعة غير قابلة للترحيل", "Non-posting group")}</label>
    <label className="trial-check"><input name="active" type="checkbox" defaultChecked={original?.active ?? true} />{t("نشط", "Active")}</label>
    <button disabled={busy}>{original ? t("حفظ الحساب", "Save account") : t("إضافة حساب", "Add account")}</button>
  </form>;
}

export function DraftEditor({ opening, original, accounts, documents, company, busy, t, save, state, explain }: {
  opening: boolean; original?: JournalEntry; accounts: Account[]; documents: Trial["documents"]; company: LocalCompany; busy: boolean; t: Translate; save: (draft: DraftValues) => void;
  state?: Trial; explain?: (lines:EditableLine[])=>void;
}) {
  const [lines, setLines] = useState<EditableLine[]>(original?.lines.map(line => ({ accountId: line.accountId, debit: decimal(line.debitMinor), credit: decimal(line.creditMinor) })) ?? [blank(), blank()]);
  const year=state?latestFinancialYear(state):company.year;
  const [date,setDate]=useState(original?.date??(opening||year===company.year?company.openingDate:year+"-01-01"));
  const eligible = accounts.filter(account => account.active && account.postingAllowed && (!opening || !["REVENUE", "EXPENSE"].includes(account.type)));
  function edit(index: number, field: keyof EditableLine, text: string) {
    const next=lines.map((line,i)=>i===index ? {...line,[field]:text} : line);setLines(next);explain?.(next);
  }
  return <form className="trial-entry" data-opening={opening || undefined} onSubmit={event => onForm(event, form => save({
    id: original?.id, source: opening ? "OPENING" : "MANUAL", reference: value(form, "reference"), date: opening ? company.openingDate : value(form, "date"),
    memo: value(form, "description"), lines, sourceDocumentId: value(form, "document") || undefined,
  }))}>
    <div className="trial-fields">
      <label>{t("مرجع القيد", "Journal reference")}<input name="reference" required maxLength={42} defaultValue={original?.reference ?? (opening ? "OPENING" : "")} /></label>
      <label>{t("تاريخ القيد", "Journal date")}<input name="date" type="date" required readOnly={opening} value={date} onChange={event=>setDate(event.target.value)} /></label>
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
    {lines.some(line=>line.debit||line.credit) && <Impact {...{accounts,lines,t,state,date}}/>}
    <div className="trial-actions"><button type="button" className="trial-secondary" disabled={lines.length >= 24} onClick={() => setLines(previous => [...previous, blank()])}>{t("إضافة سطر", "Add line")}</button>
      <button disabled={busy || eligible.length < 2}>{t("حفظ مسودة", "Save draft")}</button></div>
  </form>;
}
