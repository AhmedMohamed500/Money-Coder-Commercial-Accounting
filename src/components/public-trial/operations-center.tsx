"use client";

import { useState } from "react";
import { ArrowLeft, ArrowLeftRight, Banknote, CircleHelp, Receipt, Search, WalletCards } from "lucide-react";
import { projection, roles, type View } from "@/application/public-trial/guidance";
import { categories, eligibleFor, mappedLines, operations, type Category } from "@/application/public-trial/operations";
import { canUseDate } from "@/application/public-trial/guidance";
import { activeCompany, TrialError, type EditableLine, type Trial } from "@/application/public-trial/ledger";
import type { Account } from "@/domain/demo/types";
import { attachmentLabel, value, type DraftValues } from "./editor";
import { Impact, TermHint } from "./guided-help";
import { localized, messages, type Translate } from "./labels";

const icons = {selling:Receipt,spending:WalletCards,treasury:ArrowLeftRight,funding:Banknote,adjustments:CircleHelp};
const unavailable = [
  ["مرتجع بيع مرتبط بفاتورة","Invoice-linked sales return"],
  ["شراء مخزون وتكلفته","Inventory purchasing and valuation"],
  ["سحب المالك وتحديد معاملته حسب الشكل القانوني","Owner draws by legal structure"],
  ["حساب الضرائب والفوائد والإهلاك تلقائيًا","Automatic tax, interest and depreciation calculations"],
] as const;
const descriptions:Record<Category,readonly[string,string]>={
  selling:["سجّل الإيراد والتحصيل من العملاء.","Record revenue and customer receipts."],
  spending:["سجّل مصروفات التشغيل والمبالغ المستحقة والسداد للموردين.","Record operating costs, amounts due and supplier payments."],
  treasury:["تابع الحركة بين الخزنة والبنوك والحسابات النقدية.","Track movements between cash and bank accounts."],
  funding:["سجّل رأس المال والأصول ومبالغ التمويل.","Record capital, assets and financing amounts."],
  adjustments:["أثبت التسويات وأثرها على نتائج الفترة.","Record adjustments and their effects on the period."],
};

export function Operations({ state, accounts, selected, choose, save, t, busy, context, navigate }: {
  state: Trial; accounts: Account[]; selected: string; choose: (id: string) => void; save: (draft: DraftValues)=>void;
  t: Translate; busy: boolean; context: (detail: string)=>void; navigate: (view: View)=>void;
}) {
  const [search, setSearch]=useState("");
  const [category,setCategory]=useState<Category | "">("");
  const operation=operations.find(item=>item.id===selected);
  const usage=state.guided?.operationUsage?.[state.companyId];
  const frequent=usage?operations.filter(item=>usage[item.id]>0).sort((a,b)=>usage[b.id]-usage[a.id]).slice(0,3):[];
  function select(id:string,reason:readonly[string,string]){
    choose(id);
    context(localized(t,reason));
  }
  if (operation) return <OperationForm key={operation.id} {...{operation,state,accounts,save,t,busy,context}} back={()=>{choose("");context("");}} setup={()=>navigate("accounts")}/>;
  return <section className="trial-card v2-operations">
    <header><div><p className="trial-kicker">{t("العمليات المالية","Financial operations")}</p>
      <h2>{t("ماذا حدث في شركتك اليوم؟","What happened in your business today?")}</h2>
      <p>{t("اختار اللي حصل وسيب القيد يبدأ من الحسابات المناسبة.","Choose what happened to start from the relevant accounts.")}</p></div></header>
    <div className="trial-fields"><label className="v2-search">{t("ابحث عن عملية","Find an operation")}<span><Search aria-hidden/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={t("مثال: بيع، راتب، إيداع","Example: sale, salary, deposit")} /></span></label>
      <label>{t("تصنيف العملية","Operation category")}<select value={category} onChange={e=>setCategory(e.target.value as Category | "")}><option value="">{t("كل العمليات","All operations")}</option>
        {Object.entries(categories).map(([key,label])=><option key={key} value={key}>{localized(t,label)}</option>)}</select></label></div>
    {!category&&!search.trim()&&frequent.length>0&&<section className="v2-operation-group v3-frequent">
      <h3>{t("عمليات تستخدمها كثيرًا","Frequently used operations")}</h3>
      <div>{frequent.map(item=><button type="button" key={item.id} className="trial-secondary" onClick={()=>select(item.id,item.reason)}
        aria-label={t("استخدم مجددًا","Reuse")+" "+localized(t,item.label)}>{localized(t,item.label)}<ArrowLeft aria-hidden/></button>)}</div>
    </section>}
    {Object.entries(categories).filter(([key])=>!category||category===key).map(([key,label])=>{
      const options=operations.filter(item=>item.category===key&&item.label.some(name=>name.toLowerCase().includes(search.trim().toLowerCase())));
      if(!options.length) return null;
      const Icon=icons[key as Category];
      return <section key={key} className="v2-operation-group"><h3><Icon aria-hidden/>{localized(t,label)}</h3>
        <p>{localized(t,descriptions[key as Category])}</p>
        <div>{options.map(item=><button type="button" key={item.id} className="trial-secondary" onClick={()=>select(item.id,item.reason)}>
          {localized(t,item.label)}<ArrowLeft aria-hidden/></button>)}</div></section>;
    })}
    {search.trim() && !operations.some(item=>(!category||item.category===category)&&item.label.some(name=>name.toLowerCase().includes(search.trim().toLowerCase()))) &&
      <div className="trial-empty">{t("لم نلاقِ عملية بهذا الاسم. جرّب تصنيفًا أو كلمة أخرى.","No matching operation. Try another word or category.")}</div>}
    <section className="v2-operation-group"><h3>{t("إجراءات محاسبية","Accounting actions")}</h3><div>
      <button className="trial-secondary" onClick={()=>navigate("journal")}>{t("قيد يومية يدوي","Manual journal")}</button>
      <button className="trial-secondary" onClick={()=>navigate("posting")}>{t("قيد عكسي لقيد مرحّل","Reverse a posted journal")}</button>
    </div></section>
    <details className="v2-glossary"><summary>{t("العمليات غير المتاحة","Unavailable operations")}</summary><ul>{unavailable.map(label=><li key={label[1]}>{localized(t,label)}</li>)}</ul></details>
  </section>;
}

function OperationForm({ operation, state, accounts, save, t, busy, context, back, setup }: {
  operation: typeof operations[number]; state: Trial; accounts: Account[]; save:(draft:DraftValues)=>void; t:Translate; busy:boolean;
  context:(detail:string)=>void; back:()=>void; setup:()=>void;
}) {
  const company=activeCompany(state)!;
  const allowedDebit=eligibleFor(accounts,operation.debit);
  const allowedCredit=eligibleFor(accounts,operation.credit);
  const available=allowedDebit.some(left=>allowedCredit.some(right=>right.id!==left.id));
  const [debit,setDebit]=useState(allowedDebit[0]?.id ?? "");
  const [credit,setCredit]=useState(allowedCredit.find(item=>item.id!==allowedDebit[0]?.id)?.id ?? "");
  const [amount,setAmount]=useState("");
  const [date,setDate]=useState(company.openingDate);
  const [preview,setPreview]=useState<DraftValues>();
  const [error,setError]=useState("");
  const lines:EditableLine[]=[{accountId:debit,debit:amount,credit:""},{accountId:credit,debit:"",credit:amount}];
  const liveValid=projection(accounts,lines).valid&&canUseDate(state,date);
  const why=localized(t,operation.reason);
  function update(side:string,left:string,right:string,money:string) {
    const account=accounts.find(item=>item.id===side)?.name;
    const other=accounts.find(item=>item.id===(side===left?right:left))?.name;
    context([why,account,other,money ? money+" EGP" : ""].filter(Boolean).join(" · "));
  }
  return <section className="trial-card v2-operation-form"><header><div><p className="trial-kicker">{localized(t,categories[operation.category])}</p>
    <h2>{localized(t,operation.label)}</h2></div><button className="trial-text" type="button" onClick={back}>{t("كل العمليات","All operations")}</button></header>
    <p className="v2-callout">{why}</p>
    {!available ? <div className="trial-empty"><p>{t("الحسابات اللازمة غير متوفرة أو غير نشطة. أضف حسابات مطابقة من دليل الحسابات.","The required accounts are missing or inactive. Add matching posting accounts in the chart.")}</p>
      <p>{operation.debit.map(role=>localized(t,roles[role])).join(" / ")} ← {operation.credit.map(role=>localized(t,roles[role])).join(" / ")}</p>
      <button className="trial-secondary" onClick={setup}>{t("افتح دليل الحسابات","Open chart of accounts")}</button></div> :
      <form className="trial-entry" onSubmit={event=>{
        event.preventDefault();setError("");
        const form=new FormData(event.currentTarget);
        try {
          if(!canUseDate(state,date)) throw new TrialError("CLOSED");
          setPreview({source:"MANUAL",templateId:operation.id,reference:value(form,"reference"),date,memo:value(form,"description"),sourceDocumentId:value(form,"document")||undefined,
            lines:mappedLines(operation,accounts,debit,credit,amount)});
        } catch(cause){setError(cause instanceof TrialError ? cause.message : "ACCOUNT");}
      }}>
      <div className="trial-fields">
        <label>{t("مرجع العملية","Transaction reference")}<input name="reference" maxLength={42} required onChange={()=>setPreview(undefined)}/></label>
        <label>{t("تاريخ العملية","Transaction date")}<input name="date" type="date" required value={date} onChange={e=>{setDate(e.target.value);setPreview(undefined);}}/></label>
        <label>{t("وصف العملية","Transaction description")}<input name="description" required maxLength={240} onChange={()=>setPreview(undefined)}/></label>
        <label>{t("المبلغ (ج.م.)","Amount (EGP)")}<input dir="ltr" inputMode="decimal" required value={amount} onChange={e=>{setAmount(e.target.value);setPreview(undefined);update(debit,debit,credit,e.target.value);}}/></label>
        <label>{t("الحساب المدين","Debit account")}<select required value={debit} onChange={e=>{setDebit(e.target.value);setPreview(undefined);update(e.target.value,e.target.value,credit,amount);}}>
          {allowedDebit.map(account=><option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
        </select></label>
        <label>{t("الحساب الدائن","Credit account")}<select required value={credit} onChange={e=>{setCredit(e.target.value);setPreview(undefined);update(e.target.value,debit,e.target.value,amount);}}>
          <option value="">{t("اختر حسابًا","Choose an account")}</option>{allowedCredit.filter(account=>account.id!==debit||account.id===credit)
            .map(account=><option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
        </select></label>
        <label>{t("مرفق العيّنة","Sample attachment")}<select name="document" onChange={()=>setPreview(undefined)}>
          <option value="">{t("بدون","None")}</option>{state.documents.filter(doc=>doc.organizationId===state.companyId).map(doc=><option key={doc.id} value={doc.id}>{attachmentLabel(doc.kind,t)} · {doc.id.slice(0,6)}</option>)}
        </select></label>
      </div>
      {amount && <Impact {...{accounts,lines,t,state,date}}/>}
      {error && <p role="alert" className="trial-error">{localized(t,messages[error]??messages.ACCOUNT)}</p>}
      {(preview||liveValid)&&<div className={preview?"v2-journal-preview":"v3-live-journal"}><h3>{preview?t("معاينة القيد قبل الحفظ","Journal preview before saving"):t("القيد المقترح","Proposed journal")}</h3>
        {preview&&<p>{preview.reference} · {preview.date} · {preview.memo}</p>}
        <div className="trial-table"><table><thead><tr><th>{t("الحساب","Account")}</th>
          <th>{t("مدين","Debit")}<TermHint label={t("شرح المدين","About debit")}>{t("المدين يزيد عادةً الأصول والمصروفات.","A debit generally increases assets and expenses.")}</TermHint></th>
          <th>{t("دائن","Credit")}<TermHint label={t("شرح الدائن","About credit")}>{t("الدائن يزيد عادةً الالتزامات وحقوق الملكية والإيرادات.","A credit generally increases liabilities, equity and revenue.")}</TermHint></th></tr></thead>
          <tbody>{(preview?.lines??lines).map(line=><tr key={line.accountId}><td>{accounts.find(item=>item.id===line.accountId)?.name}</td><td dir="ltr">{line.debit||"—"}</td><td dir="ltr">{line.credit||"—"}</td></tr>)}</tbody>
        </table></div>
      </div>}
      <div className="trial-actions">{preview ? <button type="button" disabled={busy} onClick={()=>save(preview)}>{t("أكد واحفظ المسودة","Confirm and save draft")}</button>
        : <button disabled={busy}>{t("معاينة القيد","Preview journal")}</button>}</div>
    </form>}
  </section>;
}
