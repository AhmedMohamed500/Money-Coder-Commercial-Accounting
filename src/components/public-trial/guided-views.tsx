"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDownToLine, ArrowLeft, ChevronDown, ChevronLeft, CircleCheck, FileText, Printer, ShieldCheck } from "lucide-react";
import { isLedgerEntry } from "@/application/accounting/rules";
import { postedBalance, roleOf, type Pair } from "@/application/public-trial/guidance";
import { acknowledge, addDocument, closePeriod, decimal, findings, removeDocument, saveAccount, type Trial } from "@/application/public-trial/ledger";
import { asCsv, reportViews, sandboxReports, type ReportView } from "@/application/public-trial/reports";
import { latestFinancialYear } from "@/application/public-trial/v7-book";
import type { Account, JournalEntry } from "@/domain/demo/types";
import { AccountEditor, attachmentLabel, onForm, value } from "./editor";
import { classNames, localized, messages, statusNames, type Translate } from "./labels";
import { Numbers } from "./metric-grid";

export type Apply = (change: (state: Trial)=>void, done?:()=>void, reset?:boolean)=>Promise<void>;
export const reportNames: Record<ReportView, Pair> = { dashboard:["المؤشرات","KPIs"], journal:["اليومية","Journal"], ledger:["الأستاذ العام","General ledger"], trial:["ميزان المراجعة","Trial balance"], income:["قائمة الدخل","Income statement"], position:["المركز المالي","Financial position"] };
export const accountName=(account?:Account)=>account ? account.code+" · "+account.name : "—";
const translated=(t:Translate,action:string)=>statusNames[action] ? localized(t,statusNames[action]) : action;

export function ActivityLog({ state,t,open,limit=30 }: {state:Trial;t:Translate;open:(id:string)=>void;limit?:number}) {
  const events=state.history.filter(item=>item.organizationId===state.companyId).slice(-limit).reverse();
  return <section className="trial-card v2-activity"><header><div><h2>{t("سجل النشاط","Activity log")}</h2><p>{t("آخر التغييرات داخل هذه الشركة.","Recent activity for this company.")}</p></div><Activity aria-hidden/></header>
    {events.length ? <ol className="trial-list">{events.map(item=><li key={item.id}><div><strong>{translated(t,item.action)}</strong><small dir="ltr">{item.at.slice(0,10)} · {item.at.slice(11,16)} UTC</small></div>
      {item.entryId && <button className="trial-text" onClick={()=>open(item.entryId!)}>{t("فتح القيد","Open entry")}<ArrowLeft aria-hidden/></button>}</li>)}</ol>
      : <p className="trial-empty">{t("سجل أول عملية عشان تظهر هنا.","Record your first operation to see activity here.")}</p>}
  </section>;
}

export function Trends({ state, t, period="" }: {state:Trial;t:Translate;period?:string}) {
  const data=useMemo(()=>{
    const months=state.financialPeriods.filter(item=>item.organizationId===state.companyId&&(!period||period===item.id));
    const classification=new Map(state.accounts.filter(item=>item.organizationId===state.companyId).map(item=>[item.id,item.type]));
    const values=new Map(months.map(item=>[item.id,{month:item.name,sales:0,cost:0}]));
    for(const entry of state.journals) {
      const month=values.get(entry.periodId);
      if(!month||entry.organizationId!==state.companyId||!isLedgerEntry(entry))continue;
      for(const line of entry.lines) {
        const type=classification.get(line.accountId);
        if(type==="REVENUE")month.sales+=line.creditMinor-line.debitMinor;
        if(type==="EXPENSE")month.cost+=line.debitMinor-line.creditMinor;
      }
    }
    return [...values.values()];
  },[state.accounts,state.journals,state.financialPeriods,state.companyId,period]);
  const ceiling=Math.max(1,...data.flatMap(item=>[Math.abs(item.sales),Math.abs(item.cost)]));
  return <section className="trial-card v2-trends">
    <header><div><h2>{t("الإيرادات والمصروفات","Revenue and expenses")}</h2><p>{t("الحركة المرحّلة حسب الشهر","Posted movement by month")} · EGP</p></div>
      <div className="v2-legend"><span>{t("إيرادات","Revenue")}</span><span>{t("مصروفات","Expenses")}</span></div></header>
    {ceiling===1&&!data.some(item=>item.sales||item.cost) ? <p className="trial-empty">{t("المنحنى يظهر بعد ترحيل أول إيراد أو مصروف.","The chart appears once revenue or an expense is posted.")}</p> :
      <div className="v2-bars" role="img" aria-label={data.map(item=>item.month+": "+t("إيرادات","Revenue")+" "+decimal(item.sales)+", "+t("مصروفات","Expenses")+" "+decimal(item.cost)).join("; ")}>
        {data.map(item=><div key={item.month} aria-hidden="true"><div title={item.month+": "+decimal(item.sales)+" / "+decimal(item.cost)}>
          <i data-negative={item.sales<0} style={{height:Math.abs(item.sales)/ceiling*100+"%"}}/><i data-negative={item.cost<0} style={{height:Math.abs(item.cost)/ceiling*100+"%"}}/></div><small>{item.month.slice(5)}</small></div>)}
      </div>}
  </section>;
}
export function CashSnapshot({ accounts,entries,t,through }: {accounts:Account[];entries:JournalEntry[];t:Translate;through?:string}) {
  const totalFor=(role:"cash"|"bank")=>accounts.filter(account=>roleOf(account)===role).reduce((sum,account)=>sum+postedBalance(entries,account,through),0);
  return <Numbers metrics={[[t("رصيد الخزنة","Cash balance"),totalFor("cash")],[t("أرصدة البنوك","Bank balances"),totalFor("bank")]]}/>;
}

export function Accounts({ accounts,entries,busy,apply,t,ledger }: {accounts:Account[];entries:JournalEntry[];busy:boolean;apply:Apply;t:Translate;ledger:(id:string)=>void}) {
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("");
  const [active,setActive]=useState("");
  const [collapsed,setCollapsed]=useState<string[]>([]);
  const [selected,setSelected]=useState("");
  const [editing,setEditing]=useState(false);
  const current=accounts.find(item=>item.id===selected);
  const drawer=useRef<HTMLElement>(null);
  useEffect(()=>{drawer.current?.focus();},[selected,editing]);
  const children=useMemo(()=>{
    const ordered=new Map<string,Account[]>();
    for(const account of [...accounts].sort((a,b)=>a.code.localeCompare(b.code,"en",{numeric:true}))) {
      const key=account.parentId??"";
      const siblings=ordered.get(key)??[];
      siblings.push(account);ordered.set(key,siblings);
    }
    return ordered;
  },[accounts]);
  const searching=Boolean(query.trim()||filter||active);
  function tree(parent=""):Account[] {
    return (children.get(parent)??[]).flatMap(account=>[account,...(searching||!collapsed.includes(account.id)?tree(account.id):[])]);
  }
  const shown=tree().filter(account=>(!filter||account.type===filter)&&(!active||account.active===(active==="active"))&&(account.code+" "+account.name).toLowerCase().includes(query.trim().toLowerCase()));
  const startEdit=(id="")=>{setSelected(id);setEditing(true);};
  return <section className="trial-card v2-accounts">
    <header><div><h2>{t("دليل الحسابات","Chart of accounts")}</h2><p>{t("نظّم الحسابات وافتح أرصدة الأستاذ حسب الحساب.","Organize accounts and open their ledger balances.")}</p></div>
      <button type="button" onClick={()=>startEdit()}>{t("حساب جديد","New account")}</button></header>
    <div className="trial-fields"><label>{t("بحث بالكود أو الاسم","Search by code or name")}<input value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <label>{t("فلترة التصنيف","Filter class")}<select value={filter} onChange={event=>setFilter(event.target.value)}>
        <option value="">{t("كل التصنيفات","All classes")}</option>{Object.entries(classNames).map(([key,name])=><option key={key} value={key}>{localized(t,name)}</option>)}</select></label>
      <label>{t("حالة الحساب","Account status")}<select value={active} onChange={event=>setActive(event.target.value)}>
        <option value="">{t("كل الحالات","All statuses")}</option><option value="active">{t("نشط","Active")}</option><option value="inactive">{t("غير نشط","Inactive")}</option>
      </select></label></div>
    {shown.length ? <div className="trial-table" tabIndex={0} aria-label={t("جدول الحسابات","Accounts table")}><table><thead><tr>
      {[t("الحساب","Account"),t("التصنيف","Class"),t("الطبيعة","Normal side"),t("حالة الحساب","Status"),t("الرصيد","Balance")].map(name=><th key={name}>{name}</th>)}
    </tr></thead><tbody>{shown.map(account=><tr key={account.id}>
      <td><div className="v2-account-node" style={{paddingInlineStart:account.level*12}}>
        {children.has(account.id)&&<button className="trial-text v2-node-toggle" type="button" aria-expanded={!collapsed.includes(account.id)}
          aria-label={t("طي أو فتح الحساب","Toggle account")+" "+account.code}
          onClick={()=>setCollapsed(current=>current.includes(account.id)?current.filter(id=>id!==account.id):[...current,account.id])}>
          {collapsed.includes(account.id) ? <ChevronLeft aria-hidden/> : <ChevronDown aria-hidden/>}
        </button>}
        <button className="trial-text" onClick={()=>{setSelected(account.id);setEditing(false);}}>{accountName(account)}</button></div>
      </td><td>{localized(t,classNames[account.type])}</td><td>{account.normalBalance==="DEBIT"?t("مدين","Debit"):t("دائن","Credit")}</td>
      <td>{account.active?t("نشط","Active"):t("غير نشط","Inactive")}</td><td dir="ltr">{account.postingAllowed?decimal(postedBalance(entries,account)):"—"}</td>
    </tr>)}</tbody></table></div> : <p className="trial-empty">{t("لا توجد حسابات مطابقة. أضف حسابك الأول أو غيّر الفلاتر.","No matching accounts. Add an account or change the filters.")}</p>}
    {(current||editing)&&<section className="v2-record-panel v2-account-drawer" role="dialog" ref={drawer} tabIndex={-1}
      aria-label={t("تفاصيل الحساب","Account details")} onKeyDown={event=>{if(event.key==="Escape"){setSelected("");setEditing(false);}}}>
      <header><h3>{current?accountName(current):t("إضافة حساب","Add an account")}</h3>
        <button className="trial-text" onClick={()=>{setSelected("");setEditing(false);}}>{t("إغلاق","Close")}</button></header>
      {!editing&&current&&<><dl className="v2-summary-list">
        <div><dt>{t("المجموعة الأم","Parent group")}</dt><dd>{accountName(accounts.find(item=>item.id===current.parentId))}</dd></div>
        <div><dt>{t("حالة الترحيل","Posting restriction")}</dt><dd>{current.postingAllowed?t("قابل للترحيل","Posting account"):t("مجموعة غير قابلة للترحيل","Non-posting group")}</dd></div>
        <div><dt>{t("الرصيد المرحّل","Posted balance")}</dt><dd dir="ltr">{current.postingAllowed?decimal(postedBalance(entries,current)):"—"}</dd></div>
      </dl><div className="trial-actions"><button className="trial-secondary" onClick={()=>setEditing(true)}>{t("تعديل","Edit")}</button>
      {current.postingAllowed&&<button className="trial-text" onClick={()=>ledger(current.id)}>{t("عرض دفتر الأستاذ","View ledger")}</button>}</div></>}
      {editing&&<AccountEditor key={selected} original={current} {...{accounts,t,busy}} save={input=>void apply(asyncState=>{
        saveAccount(asyncState,input);
      },()=>{setEditing(false);setSelected("");})}/>}
    </section>}
  </section>;
}

export function Periods({state,t,busy,apply,openClose}: {state:Trial;t:Translate;busy:boolean;apply:Apply;openClose:()=>void}) {
  const periods=state.financialPeriods.filter(item=>item.organizationId===state.companyId);
  return <section className="trial-card"><header><div><h2>{t("الفترات المالية","Financial periods")}</h2><p>{t("راجع حالة الأشهر ثم اقفل الفترة بعد مراجعة القيود.","Review monthly status and close a period after checking its entries.")}</p></div></header>
      <div className="trial-table" tabIndex={0}><table><thead><tr><th>{t("الفترة","Period")}</th><th>{t("من","From")}</th><th>{t("إلى","To")}</th><th>{t("الحالة","Status")}</th></tr></thead>
        <tbody>{periods.map(item=><tr key={item.id}><td>{item.name}</td><td dir="ltr">{item.startsAt}</td><td dir="ltr">{item.endsAt}</td><td>{item.status==="OPEN"?t("مفتوحة","Open"):t("مقفلة","Closed")}</td></tr>)}</tbody></table></div>
      {state.intelligence?.[state.companyId]?<button type="button" onClick={openClose}>{t("فتح مركز الإقفال","Open Financial Close")}</button>:<form className="trial-fields" onSubmit={event=>onForm(event,form=>{
        if(window.confirm(t("إقفال الفترة يمنع الترحيل إليها. هل تريد المتابعة؟","Closing prevents new postings in the period. Continue?")))void apply(next=>closePeriod(next,value(form,"period")));
      })}><label>{t("فترة للإقفال","Period to close")}<select name="period" required><option value="">{t("اختر فترة مفتوحة","Choose an open period")}</option>
        {periods.filter(item=>item.status==="OPEN").map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <button disabled={busy}>{t("إقفال الفترة","Close period")}</button></form>}
      <p>{t("الفترات المقفلة","Closed periods")}: {periods.filter(item=>item.status==="CLOSED").map(item=>item.name).join("، ")||"—"}</p>
  </section>;
}

export function Documents({state,t,busy,apply}: {state:Trial;t:Translate;busy:boolean;apply:Apply}) {
  const docs=state.documents.filter(item=>item.organizationId===state.companyId);
  return <section className="trial-card"><header><div><h2>{t("مستندات العيّنة","Sample documents")}</h2><p>{t("اربط قيدك بواحدة من العينات الافتراضية المضمّنة.","Link a journal to one of the bundled fictional samples.")}</p></div><FileText aria-hidden/></header>
    <div className="trial-actions">{(["invoice","receipt"] as const).map(kind=><button key={kind} className="trial-secondary" disabled={busy} onClick={()=>void apply(next=>addDocument(next,kind))}>{t("إضافة","Add")} {attachmentLabel(kind,t)}</button>)}</div>
    {docs.length ? <ul className="trial-list">{docs.map(doc=><li key={doc.id}><div><a href={"/sample-"+doc.kind+".svg"} target="_blank" rel="noreferrer">{attachmentLabel(doc.kind,t)}</a><small>SVG · {doc.createdAt.slice(0,10)} · {doc.id.slice(0,6)}</small></div>
      <button className="trial-text" disabled={busy} onClick={()=>void apply(next=>removeDocument(next,doc.id))}>{t("إزالة المرفق","Remove attachment")}</button></li>)}</ul>
      : <p className="trial-empty">{t("اختر فاتورة أو إيصالًا عشان تستخدمه في قيد.","Add an invoice or receipt to attach it to a journal.")}</p>}
  </section>;
}

export function Guardian({state,t,busy,apply,open}: {state:Trial;t:Translate;busy:boolean;apply:Apply;open:(id:string)=>void}) {
  const issues=findings(state);
  const next:Record<string,Pair>={BALANCE:["راجع إجمالي المدين والدائن، واستخدم حسابين مختلفين على الأقل.","Compare debit and credit totals and use at least two distinct accounts."],
    ACCOUNT:["اختار حسابات فعّالة وقابلة للترحيل في الشركة.","Use active posting accounts for this company."],CLOSED:["راجع تاريخ القيد والفترة المالية قبل إعادة المراجعة.","Check the journal date and financial period before resubmitting."]};
  const reviews=state.history.filter(event=>event.organizationId===state.companyId&&event.action==="FINDING_ACKNOWLEDGED").slice(-10).reverse();
  return <section className="trial-card v2-guardian"><header><div><p className="trial-kicker">Guardian</p><h2>{t("الرقابة المحاسبية","Accounting controls")}</h2>
    <p>{t("قواعد محلية تفحص التوازن والحسابات والفترات. راجع القيد وأصلح السبب.","Local rules check balances, accounts and periods. Open the entry and correct the cause.")}</p></div><ShieldCheck aria-hidden/></header>
    {issues.length ? <div className="v2-findings">{issues.map(({entry,rule,acknowledged})=><article key={entry.id+rule}>
      <span className="v2-badge" data-state="warning">{t("يمنع الترحيل","Blocks posting")}</span><h3>{entry.reference} · {entry.memo}</h3>
      <p>{localized(t,messages[rule])}</p><p>{localized(t,next[rule])}</p>
      <div className="trial-actions"><button className="trial-text" onClick={()=>open(entry.id)}>{t("فتح القيد","Open entry")}</button>
        <button className="trial-secondary" disabled={busy||acknowledged} onClick={()=>void apply(nextState=>acknowledge(nextState,entry.id,rule))}>
          {acknowledged?t("تمت المراجعة · الملاحظة قائمة","Acknowledged · issue remains"):t("محاكاة المراجعة","Acknowledge finding")}</button></div>
    </article>)}</div> : <p className="trial-empty">{t("لا توجد ملاحظات من الفحوص الحالية.","No findings from the current checks.")}</p>}
    {reviews.length>0&&<details className="v2-glossary"><summary>{t("سجل مراجعة الملاحظات","Finding review history")}</summary><ul className="trial-list">
      {reviews.map(event=><li key={event.id}><time dir="ltr">{event.at.slice(0,10)}</time>{event.entryId&&<button className="trial-text" onClick={()=>open(event.entryId!)}>{state.journals.find(entry=>entry.id===event.entryId)?.reference??"—"}</button>}</li>)}</ul></details>}
  </section>;
}

export function Reports({state,accounts,report,period,account,choose,changePeriod,changeAccount,open,ledger,documents,t,english}:{
  state:Trial;accounts:Account[];report:ReportView;period:string;account:string;choose:(report:ReportView)=>void;changePeriod:(id:string)=>void;
  changeAccount:(id:string)=>void;open:(id:string)=>void;ledger:(id:string)=>void;documents:()=>void;t:Translate;english:boolean;
}) {
  const [detailId,setDetailId]=useState("");
  const [query,setQuery]=useState("");
  const drawer=useRef<HTMLElement>(null);
  const detail=accounts.find(item=>item.id===detailId);
  useEffect(()=>{drawer.current?.focus();},[detailId]);
  const data=useMemo(()=>sandboxReports(state,period,account,report,english),[state,period,account,report,english]);
  const needle=query.trim().toLocaleLowerCase();
  const matching=needle?data.report.rows.filter(row=>row.cells.some(cell=>(typeof cell==="number"?decimal(cell):cell).toLocaleLowerCase().includes(needle))):data.report.rows;
  const company=state.companies.find(item=>item.id===state.companyId);
  const periods=state.financialPeriods.filter(item=>item.organizationId===state.companyId);
  const latest=latestFinancialYear(state);
  const years=company ? Array.from({length:latest-company.year+1},(_,index)=>company.year+index) : [];
  function download(){
    const blob=new Blob([asCsv({...data.report,rows:matching},english)],{type:"text/csv;charset=utf-8"});
    const href=URL.createObjectURL(blob);const a=document.createElement("a");a.href=href;a.download="money-coder-"+report+".csv";
    a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);
  }
  return <>
    <section className="trial-card trial-report-controls">
      <div className="trial-actions" aria-label={t("اختيار التقرير","Choose a report")}>{reportViews.map(view=>
        <button key={view} className="trial-secondary" aria-pressed={view===report} onClick={()=>{setDetailId("");choose(view);}}>{localized(t,reportNames[view])}</button>)}</div>
      <div className="trial-fields"><label>{t("فترة التقرير","Report period")}<select value={period} onChange={event=>changePeriod(event.target.value)}>
        <option value="">{t("السنة كاملة","Full year")}</option>{years.length>1&&years.map(year=><option key={year} value={`year-${year}`}>{year}</option>)}
        {periods.filter(item=>Number(item.endsAt.slice(0,4))<=latest).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {["journal","ledger","trial"].includes(report)&&<label>{t("حساب التقرير","Report account")}<select value={account} onChange={event=>changeAccount(event.target.value)}>
          <option value="">{report==="ledger"?t("اختر حسابًا","Choose an account"):t("كل الحسابات","All accounts")}</option>
          {accounts.filter(item=>item.postingAllowed).map(item=><option key={item.id} value={item.id}>{accountName(item)}</option>)}</select></label>}
        <label>{t("بحث في سطور التقرير","Search report rows")}<input value={query} onChange={event=>setQuery(event.target.value)}
          placeholder={t("رقم أو حساب أو مرجع","Amount, account or reference")}/></label>
      </div>
      <div className="trial-actions"><button className="trial-secondary" onClick={download}><ArrowDownToLine aria-hidden/>{t("تنزيل CSV","Download CSV")}</button>
        <button className="trial-secondary" onClick={()=>window.print()}><Printer aria-hidden/>{t("طباعة / PDF","Print / PDF")}</button></div>
    </section>
    <section className="trial-card trial-report">
      <header><div><h2>{localized(t,reportNames[report])}</h2><p>{company?.name} · {period.startsWith("year-")?period.slice(5):periods.find(item=>item.id===period)?.name??latest} · EGP · {t("قيود مرحّلة فقط","Posted entries only")}</p></div></header>
      <Numbers metrics={data.metrics}/>
      <p className="trial-reconcile" data-valid={data.checks.trial&&data.checks.position}><CircleCheck aria-hidden/>
        {data.checks.trial&&data.checks.position?t("ميزان المراجعة متوازن، والأصول = الالتزامات + حقوق الملكية.","Trial balance reconciles. Assets = liabilities + equity."):t("تحتاج الأرصدة إلى مراجعة.","The balances need review.")}
        <span dir="ltr">{decimal(data.checks.debit)} = {decimal(data.checks.credit)}</span>
      </p>
      {matching.length ? <div className="trial-table" tabIndex={0} aria-label={t("جدول التقرير","Report table")}><table>
        <thead><tr>{data.report.columns.map((name,i)=><th key={i} scope="col">{localized(t,name)}</th>)}<th scope="col">{t("التفاصيل","Details")}</th></tr></thead>
        <tbody>{matching.map((row,index)=><tr key={index} className={row.entryId||row.accountId?"":"v2-total-row"}>
          {row.cells.map((cell,i)=><td key={i} dir={typeof cell==="number"?"ltr":undefined}>{typeof cell==="number"?decimal(cell):cell}</td>)}
          <td><div className="trial-actions">{row.entryId&&<button className="trial-text" onClick={()=>open(row.entryId!)}>{t("القيد","Entry")}</button>}
            {row.accountId&&<button className="trial-text" onClick={()=>setDetailId(row.accountId!)}>{t("الحساب","Account")}</button>}
            {row.documentId&&<button className="trial-text" onClick={documents}>{t("المرفق","Attachment")}</button>}</div></td>
        </tr>)}</tbody>
      </table></div> : <p className="trial-empty">{t("لا توجد حركة مرحّلة للاختيار الحالي.","No posted activity for the current selection.")}</p>}
    </section>
    {detail&&<section className="v2-record-panel v2-account-drawer" role="dialog" ref={drawer} tabIndex={-1}
      aria-label={t("تفاصيل الحساب","Account details")} onKeyDown={event=>{if(event.key==="Escape")setDetailId("");}}>
      <header><h2>{accountName(detail)}</h2><button className="trial-text" onClick={()=>setDetailId("")}>{t("إغلاق","Close")}</button></header>
      <dl className="v2-summary-list"><div><dt>{t("التصنيف","Class")}</dt><dd>{localized(t,classNames[detail.type])}</dd></div>
        <div><dt>{t("طبيعة الحساب","Normal side")}</dt><dd>{detail.normalBalance==="DEBIT"?t("مدين","Debit"):t("دائن","Credit")}</dd></div>
        <div><dt>{t("الرصيد حتى نهاية الفترة","Balance through period end")}</dt><dd dir="ltr">{decimal(postedBalance(
          state.journals.filter(entry=>entry.organizationId===detail.organizationId),detail,periods.find(item=>item.id===period)?.endsAt))}</dd></div></dl>
      <button className="trial-secondary" onClick={()=>{setDetailId("");ledger(detail.id);}}>{t("عرض دفتر الأستاذ","View ledger")}</button>
    </section>}
    {(report==="dashboard"||report==="income")&&<Trends {...{state,t,period}}/>}
  </>;
}
