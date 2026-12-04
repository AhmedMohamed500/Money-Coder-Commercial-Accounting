import { emptyTrial, findings } from "@/application/public-trial/ledger";
import { createOrangeExampleCompany } from "@/application/public-trial/orange-example-company";
import { sandboxReports, reportViews, type Report, type ReportView } from "@/application/public-trial/reports";

export type OrangeExample = {
  metrics: readonly (readonly [string, number])[];
  monthly: { label: string; revenue: number; expense: number; profit: number }[];
  reports: Record<ReportView, Report>;
  finding: { reference: string; description: string; difference: number };
  accounts: { cash: string; income: string };
  saleAmount: number;
};

const monthNames = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو"];

export function orangeExample(): OrangeExample {
  const state=emptyTrial();
  const {cash,income,draft,saleAmount}=createOrangeExampleCompany(state);
  const result=findings(state).find(item=>item.entry.id===draft.id&&item.rule==="BALANCE");
  if(!result)throw new Error("The Guardian example must fail the balance check.");
  const difference=result.entry.lines.reduce((total,line)=>total+line.debitMinor-line.creditMinor,0);
  const monthly=state.financialPeriods.slice(0,6).map((period,index)=>{
    const {metrics}=sandboxReports(state,period.id,"","dashboard",false);
    return {label:monthNames[index],revenue:metrics[0][1],expense:metrics[1][1],profit:metrics[2][1]};
  });
  const reports=Object.fromEntries(reportViews.map(view=>{
    const data=sandboxReports(state,"",view==="ledger"?cash.id:"",view,false);
    const rows=view==="journal"?data.report.rows.slice(-8):data.report.rows.slice(0,10);
    return [view,{columns:data.report.columns,rows:rows.map(row=>({cells:row.cells}))}];
  })) as Record<ReportView,Report>;
  return {metrics:sandboxReports(state,"","","dashboard",false).metrics, monthly, reports,
    finding:{reference:draft.reference,description:draft.memo,difference},accounts:{cash:cash.name,income:income.name},saleAmount};
}
