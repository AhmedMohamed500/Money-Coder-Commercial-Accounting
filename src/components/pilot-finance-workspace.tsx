"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FinanceWorkspace, type FinanceSection } from "./public-trial/finance-v6";
import type { FinanceAction } from "@/application/public-trial/finance-commands";
import type { Trial } from "@/application/public-trial/ledger";
import { financeBook } from "@/application/public-trial/finance-book";
import type { PilotFinancePayload } from "@/application/pilot/finance-contracts";

type Snapshot={state:Trial;canDraft:boolean;canReview:boolean;canControl:boolean;people:{id:string;name:string}[]};
export function PilotFinanceWorkspace({initial,english}:{initial:Snapshot;english:boolean}) {
  const router=useRouter();
  const [data,setData]=useState(initial);
  const [section,setSection]=useState<FinanceSection>("assets");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const t=(ar:string,en:string)=>english?en:ar;
  const id=data.state.companyId;
  const lang=english?"en":"ar";
  const endpoint="/api/organizations/"+id+"/advanced-finance";
  const openJournal=(journal:string)=>router.push("/company/"+id+"/accounting?lang="+lang+"&journal="+encodeURIComponent(journal));
  const dispatch=(command:PilotFinancePayload["command"],done?:(id:string)=>void)=>{
    if(lock.current)return;
    lock.current=true;
    setBusy(true);setError("");
    void (async()=>{
      try {
        const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({revision:data.state.revision,command})});
        const outcome=await response.json();
        const refreshed=await fetch(endpoint,{cache:"no-store"});
        if(!refreshed.ok)throw new Error("SESSION_REQUIRED");
        setData(await refreshed.json());
        if(!response.ok)throw new Error(outcome.code);
        done?.(outcome.id);
      }catch(cause){setError(cause instanceof Error?cause.message:"UNAVAILABLE");}
      finally{lock.current=false;setBusy(false);}
    })();
  };
  const items=[
    ["assets",t("الأصول","Fixed assets")],["centers",t("مراكز التكلفة","Cost centers")],["branches",t("الفروع","Branches")],
    ["banking",t("البنك","Bank reconciliation")],["advanced-guardian","Guardian Advanced"],
  ] as const;
  const operate:FinanceAction=dispatch;
  const book=financeBook(data.state);
  return <div className="finance-v6" dir={english?"ltr":"rtl"}>
    <section className="trial-card"><h1>{t("الإدارة المالية المتقدمة · Pilot المحلي","Advanced financial management · local Pilot")}</h1>
      <p>{t("بيانات اصطناعية فقط. الاعتماد والترحيل من دفتر اليومية بصلاحيات منفصلة.","Synthetic data only. Review and post through the journal with separate permissions.")}</p>
      <div className="trial-actions">{items.map(([key,label])=><button type="button" key={key} className="trial-secondary"
        aria-pressed={section===key} onClick={()=>setSection(key)}>{label}</button>)}
      <a href={"/company/"+id+"/accounting/advanced?lang="+(english?"ar":"en")}>{t("English","العربية")}</a></div>
      {error&&<p role="alert">{t("تعذّر حفظ العملية","Cannot save operation")} · {error}</p>}
    </section>
    {section==="branches"&&data.canControl&&data.people.length>0&&<section className="trial-card">
      <h2>{t("صلاحية الاطلاع على الفروع","Branch reporting access")}</h2>
      <p>{t("النطاق المحدد يمنح ملخص الفروع المعيّنة ويحجب الدفاتر الشاملة عن الموظف. مشاركة رابط التقرير تتطلب بقاء صلاحية الحساب نشطة.",
        "The selected scope permits only assigned branch summaries and blocks company-wide books. The report link still requires an active account.")}</p>
      <form className="finance-fields" onSubmit={event=>{
        event.preventDefault();const form=new FormData(event.currentTarget);
        dispatch({type:"branch-scope",userId:String(form.get("staff")??""),branchIds:form.getAll("branches").map(String),clear:form.has("clear")});
      }}>
        <label>{t("الموظف","Employee")}<select name="staff" required>{data.people.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>{t("الفروع المسموحة","Allowed branches")}<select name="branches" multiple>{book.branches.filter(row=>row.active).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label><input type="checkbox" name="clear"/>{t("إزالة القيد والرجوع لصلاحيات الدور","Remove restriction and use role permissions")}</label>
        <button disabled={busy}>{t("حفظ النطاق","Save scope")}</button>
      </form>
      {book.branches.map(branch=><p key={branch.id}><a href={"/company/"+id+"/accounting/advanced?lang="+lang+"&branch="+branch.id}>
        {t("عرض ملخص الفرع","Open branch summary")} · {branch.name}</a></p>)}
    </section>}
    <FinanceWorkspace key={section} state={data.state} {...{section,t,openJournal}} dispatch={operate} allowLocalFiles
      busy={busy||(!data.canDraft&&!data.canControl&&!data.canReview)}/>
  </div>;
}
