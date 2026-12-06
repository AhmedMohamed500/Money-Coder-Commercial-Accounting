"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { decimal, type Trial } from "@/application/public-trial/ledger";
import type { FinanceAction } from "@/application/public-trial/finance-commands";
import { spreadsheetTemplate } from "@/application/public-trial/spreadsheet";
import type { Account } from "@/domain/demo/types";
import type { Translate } from "./labels";

export type FinanceProps={state:Trial;t:Translate;busy:boolean;dispatch:FinanceAction;openJournal:(id:string)=>void;allowLocalFiles?:boolean};
export const formText=(form:FormData,name:string)=>String(form.get(name)??"").trim();
export const money=(value:number)=>decimal(value)+" EGP";
export function Options({records}:{records:{id:string;name:string;code?:string}[]}) {
  return <>{records.map(row=><option key={row.id} value={row.id}>{row.code?row.code+" · ":""}{row.name}</option>)}</>;
}
export function AccountField({accounts,name,label,required=true,preferred}:{accounts:Account[];name:string;label:string;required?:boolean;preferred?:string}) {
  return <label>{label}<select name={name} required={required} key={preferred} defaultValue={preferred??""}>
    <option value="">—</option><Options records={accounts}/></select></label>;
}
export function FinanceForm({children,onSave,button,busy,t}:{children?:ReactNode;onSave:(data:FormData)=>void;button:string;busy:boolean;t:Translate}) {
  const [invalid,setInvalid]=useState(false);
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInvalid(false);
    try { onSave(new FormData(event.currentTarget)); } catch { setInvalid(true); }
  }
  return <form className="finance-form" onSubmit={submit}>
    <div className="finance-fields">{children}</div>
    {invalid&&<p role="alert">{t("راجع التواريخ والأرقام والحقول المطلوبة.","Check dates, amounts and required fields.")}</p>}
    <button disabled={busy}>{button}</button>
  </form>;
}
export function FinanceTable({headers,rows,empty}:{headers:ReactNode[];rows:ReactNode[][];empty:string}) {
  return <div className="finance-table" tabIndex={0}><table><thead><tr>{headers.map((name,index)=><th scope="col" key={index}>{name}</th>)}</tr></thead>
    <tbody>{rows.length?rows.map((row,index)=><tr key={index}>{row.map((value,column)=><td key={column}>{value}</td>)}</tr>):
      <tr><td colSpan={headers.length}>{empty}</td></tr>}</tbody></table></div>;
}
export function FinanceMetrics({rows}:{rows:[string,string][]}) {
  return <dl className="finance-metrics">{rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd dir="auto">{value}</dd></div>)}</dl>;
}
const neutral=(cell:string)=>/^[\s\uFEFF]*[=+\-@＝＋－＠\r\n\t]/u.test(cell)&&!/^-?\d+(\.\d+)?$/.test(cell)?"'"+cell:cell;
function download(name:string,data:BlobPart,type:string) {
  const url=URL.createObjectURL(new Blob([data],{type}));
  const link=document.createElement("a");
  link.href=url;link.download=name;link.click();
  queueMicrotask(()=>URL.revokeObjectURL(url));
}
export function FinanceExport({name,headers,rows,t,context=[]}:{name:string;headers:string[];rows:string[][];t:Translate;context?:string[][]}) {
  const safe=rows.map(row=>row.map(neutral));
  const layout=[...context.map(row=>row.map(neutral)),headers,...safe];
  return <div className="trial-actions finance-print-hide">
    <button type="button" className="trial-secondary" onClick={()=>download(name+".csv","\ufeff"+layout.map(row=>row.map(cell=>'"'+cell.replaceAll('"','""')+'"').join(",")).join("\r\n"),"text/csv;charset=utf-8")}>CSV</button>
    <button type="button" className="trial-secondary" onClick={()=>download(name+".xlsx",new Uint8Array(spreadsheetTemplate(layout[0],"Report",layout.slice(1))).buffer,"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}>XLSX</button>
    <button type="button" className="trial-secondary" onClick={event=>{
      const report=event.currentTarget.closest<HTMLElement>(".finance-v6 .trial-card");
      if(report){
        report.dataset.financePrintTarget="";
        window.addEventListener("afterprint",()=>{delete report.dataset.financePrintTarget;},{once:true});
      }
      window.print();
    }}>{t("طباعة / PDF","Print / PDF")}</button>
  </div>;
}
export function JournalLink({entryId,state,t,openJournal}:Pick<FinanceProps,"state"|"t"|"openJournal">&{entryId:string}) {
  const row=state.journals.find(entry=>entry.id===entryId&&entry.organizationId===state.companyId);
  if(!row)return <span>—</span>;
  return <button type="button" className="trial-text" onClick={()=>openJournal(entryId)}>
    <bdi>{row.reference}</bdi> · {t("عرض القيد","View journal")}</button>;
}
