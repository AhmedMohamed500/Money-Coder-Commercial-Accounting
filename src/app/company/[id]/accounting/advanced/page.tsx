import { notFound } from "next/navigation";
import { z } from "zod";
import { DashboardShell } from "@/components/dashboard-shell";
import { PilotFinanceWorkspace } from "@/components/pilot-finance-workspace";
import { requireUser } from "@/lib/auth";
import { PilotError } from "@/lib/pilot-access";
import { readPilotBranchAnalytics, readPilotFinance } from "@/lib/pilot-finance";
import { pilotFinanceEnabled } from "@/lib/pilot-finance-access";
import { decimal } from "@/application/public-trial/ledger";

export default async function AdvancedFinancePage({params,searchParams}:{
  params:Promise<{id:string}>;searchParams:Promise<{lang?:string;branch?:string;from?:string;through?:string}>;
}) {
  if(!pilotFinanceEnabled())notFound();
  const [user,{id},{lang,branch,from,through}]=await Promise.all([requireUser(),params,searchParams]);
  if(!user.emailVerifiedAt||!z.uuid().safeParse(id).success)notFound();
  const scope={organizationId:id,actorUserId:user.id};
  const denied=(error:unknown):never=>{
    if(error instanceof PilotError)notFound();
    throw error;
  };
  if(branch) {
    if(!z.uuid().safeParse(branch).success)notFound();
    const year=new Date().getUTCFullYear();
    const result=await readPilotBranchAnalytics(scope,branch,from??year+"-01-01",through??year+"-12-31").catch(denied);
    const t=(ar:string,en:string)=>lang==="en"?en:ar;
    return <DashboardShell user={user}><section className="trial-card" dir={lang==="en"?"ltr":"rtl"}>
      <h1>{t("ملخص الفرع","Branch summary")} · {result.branch.name}</h1>
      <form className="trial-fields">
        <input type="hidden" name="branch" value={branch}/><input type="hidden" name="lang" value={lang??"ar"}/>
        <label>{t("من","From")}<input type="date" name="from" defaultValue={result.from}/></label>
        <label>{t("حتى","Through")}<input type="date" name="through" defaultValue={result.through}/></label>
        <button>{t("عرض","View")}</button>
      </form>
      {result.totals&&<dl className="finance-metrics">
        {[[t("المبيعات","Revenue"),result.totals.revenue],[t("تكلفة المبيعات","Cost of sales"),result.totals.cogs],
          [t("المصروفات التشغيلية","Operating expenses"),result.totals.expense],[t("النقدية المرتبطة","Linked cash"),result.totals.cash],
          [t("صافي الأصول","Net fixed assets"),result.totals.fixed]].map(([label,value])=>
          <div key={label}><dt>{label}</dt><dd><bdi>{decimal(Number(value))} EGP</bdi></dd></div>)}
      </dl>}
    </section></DashboardShell>;
  }
  const data=await readPilotFinance(scope).catch(denied);
  return <DashboardShell user={user}><PilotFinanceWorkspace key={id+lang} initial={data} english={lang==="en"}/></DashboardShell>;
}
