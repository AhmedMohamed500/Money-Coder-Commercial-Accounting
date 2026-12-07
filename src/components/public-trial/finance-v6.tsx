"use client";
import { useState } from "react";
import { financeBook } from "@/application/public-trial/finance-book";
import { financeFindings } from "@/application/public-trial/finance-controls";
import { assetPosition } from "@/application/public-trial/fixed-assets";
import { commercialBook } from "@/application/public-trial/commercial";
import { validFinanceDate } from "@/application/public-trial/v6-math";
import type { Trial } from "@/application/public-trial/ledger";
import type { Translate } from "./labels";
import { AssetWorkspace } from "./finance-v6-assets";
import { BankWorkspace } from "./finance-v6-bank";
import { DimensionWorkspace } from "./finance-v6-dimensions";
import { FinanceForm, FinanceMetrics, FinanceTable, JournalLink, formText, money, type FinanceProps } from "./finance-v6-ui";
import { AnnualGuardian } from "./annual-workspace";
import { latestFinancialYear } from "@/application/public-trial/v7-book";
import "./finance-v6.css";

export type FinanceSection="assets"|"centers"|"branches"|"banking"|"advanced-guardian";
export const financeSections:FinanceSection[]=["assets","centers","branches","banking","advanced-guardian"];
const rules={
  "missing-depreciation":["إهلاك غير مرحّل","Missing depreciation","راجع دفعة الشهر والفترات السابقة.","Review the monthly batch and prior periods."],
  "asset-ledger-difference":["فرق سجل الأصول والأستاذ","Asset register differs from ledger","اربط القيد بالمستند أو صحح سبب الفرق من مسار المراجعة.","Link the journal or review the source difference."],
  "invalid-asset-balance":["رصيد أصل غير سليم","Invalid asset balance","راجع تسلسل الاقتناء والإهلاك والاستبعاد.","Review acquisition, depreciation and disposal."],
  "unallocated-expense":["مصروف غير موزع","Unallocated expense","افتح محرر التوزيع واربط بند الأستاذ بمراكز التكلفة.","Allocate the posted ledger line in the allocation editor."],
  "unassigned-branch":["عملية دون فرع","Unassigned branch","راجع الأبعاد المتاحة واترك السجلات التاريخية غير المؤكدة دون نسب.","Review available dimensions and leave unverified legacy activity unassigned."],
  "over-budget":["تجاوز الموازنة","Budget overrun","راجع النشاط الفعلي والموازنة المرجعية للفترة.","Review actual activity and the reference budget."],
  "bank-unmatched":["حركات بنك غير مطابقة","Unmatched bank items","راجع الكشوف وحدد المطابقات أو التسويات المناسبة.","Review the statement and confirm applicable matches or adjustments."],
  "possible-duplicate-bank-charge":["رسوم ربما تكون مكررة","Possible duplicate bank charge","قارن مراجع الرسوم وأدلة الكشف.","Compare fee references and statement evidence."],
} as const;

function AdvancedGuardian({state,t,busy,dispatch,openJournal}:FinanceProps) {
  const company=state.companies.find(row=>row.id===state.companyId)!;
  const [from,setFrom]=useState(company.openingDate),[through,setThrough]=useState(latestFinancialYear(state)+"-12-31");
  const [selected,setSelected]=useState("");
  const start=validFinanceDate(from)?from:company.openingDate;
  const end=validFinanceDate(through)&&through>=start?through:start;
  const findings=financeFindings(state,start,end);
  const book=financeBook(state), finding=findings.find(row=>row.id===selected);
  const empty=t("لا توجد نتائج للفترة المحددة.","No findings for this period.");
  return <><AnnualGuardian {...{state,t,openJournal}}/><section className="trial-card"><h2>Guardian Advanced</h2>
    <p>{t("فحوص حتمية للسجلات المرحلة. راجع الدليل وعالج السبب في الوحدة المعنية. لا تُجمع المبالغ عبر القواعد المتداخلة.",
      "Deterministic checks on posted records. Review the evidence and resolve the underlying cause. Exposure is not summed across overlapping rules.")}</p>
    <div className="finance-fields">
      <label>{t("من","From")}<input type="date" value={from} onChange={event=>setFrom(event.target.value)}/></label>
      <label>{t("إلى","Through")}<input type="date" value={through} onChange={event=>setThrough(event.target.value)}/></label>
    </div>
    <FinanceMetrics rows={[[t("نتائج الرقابة","Findings"),String(findings.length)],
      [t("تحتاج مراجعة","Require review"),String(findings.filter(row=>row.severity!=="info").length)]]}/>
    <FinanceTable headers={[t("القاعدة","Rule"),t("الشركة والفرع","Company and branch"),t("المرجع","Reference"),t("الأولوية","Severity"),t("الأثر","Impact")]}
      rows={findings.map(row=>{const rule=rules[row.rule as keyof typeof rules];return [
        <button type="button" className="trial-text" key={row.id} onClick={()=>setSelected(row.id)}>{rule?t(rule[0],rule[1]):row.rule}</button>,
        company.name+" · "+(book.branches.find(branch=>branch.id===row.branchId)?.name??t("غير منسوب","Unassigned")),
        row.subject,row.severity==="high"?t("مرتفع","High"):row.severity==="review"?t("مراجعة","Review"):t("معلومة","Info"),
        row.impact===undefined?"—":money(row.impact),
      ];})} empty={empty}/>
    {finding&&<>
      <h3>{t("الدليل والإجراء المقترح","Evidence and suggested action")}</h3>
      <p dir="auto">{finding.evidence}</p>
      {rules[finding.rule as keyof typeof rules]&&<p>{t(rules[finding.rule as keyof typeof rules][2],rules[finding.rule as keyof typeof rules][3])}</p>}
      {finding.journalId&&<JournalLink entryId={finding.journalId} {...{state,t,openJournal}}/>}
      <FinanceForm {...{t,busy}} button={t("حفظ سجل المراجعة","Save review record")} onSave={data=>dispatch({
        type:"finding-review",id:finding.id,from:start,through:end,reviewer:formText(data,"reviewer"),
        action:formText(data,"action") as "assigned"|"note"|"resolved",evidence:formText(data,"evidence"),
      })}>
        <label>{t("المراجع","Reviewer")}<input name="reviewer" required/></label>
        <label>{t("الإجراء","Action")}<select name="action"><option value="assigned">{t("تكليف","Assign")}</option><option value="note">{t("ملاحظة","Note")}</option>
          <option value="resolved">{t("توثيق المعالجة","Record resolution")}</option></select></label>
        <label>{t("دليل الإجراء","Action evidence")}<input name="evidence" maxLength={240} required/></label>
      </FinanceForm>
      <FinanceTable headers={[t("المراجع","Reviewer"),t("الإجراء","Action"),t("الدليل","Evidence"),t("الوقت","Time")]}
        rows={book.reviews.filter(row=>row.findingId===finding.id).map(row=>[row.reviewer,row.action,row.evidence,row.at])} empty={empty}/>
    </>}
  </section>
  <section className="trial-card"><h2>{t("تتبّع السجل المالي","Financial record trace")}</h2>
    <p>{t("تتبع الأصل أو التسوية إلى القيد الذي يغذي الأستاذ والقوائم المالية.", "Trace each asset or adjustment to the journal behind the ledger and financial statements.")}</p>
    <FinanceTable headers={[t("المصدر","Source"),t("السجل","Record"),t("الفرع ومركز التكلفة","Branch and cost center"),t("قيد الأستاذ","Ledger journal")]}
      rows={[
        ...book.assetEvents.filter(row=>row.journalId).map(row=>{
          const asset=book.assets.find(item=>item.id===row.assetId);
          const source=commercialBook(state)?.documents.find(doc=>doc.journalId===row.journalId);
          return [source?.reference??row.kind,asset?.code+" · "+asset?.name,
            [book.branches.find(branch=>branch.id===(row.branchId??asset?.branchId))?.name,book.centers.find(center=>center.id===(row.centerId??asset?.centerId))?.name].filter(Boolean).join(" · "),
            <JournalLink key={row.journalId+row.assetId} entryId={row.journalId} {...{state,t,openJournal}}/>];
        }),
        ...book.bankAdjustments.map(row=>[book.statements.find(item=>item.id===row.statementId)?.rows.find(item=>item.id===row.rowId)?.reference??"—",
          row.kind,"—",<JournalLink key={row.journalId} entryId={row.journalId} {...{state,t,openJournal}}/>]),
      ]} empty={empty}/>
  </section></>;
}
export function FinanceWorkspace({section,...props}:FinanceProps&{section:FinanceSection}) {
  return <div className="finance-v6">
    {section==="assets"?<AssetWorkspace {...props}/>:section==="banking"?<BankWorkspace {...props}/>:
      section==="advanced-guardian"?<AdvancedGuardian {...props}/>:<DimensionWorkspace {...props} section={section}/>}
  </div>;
}
export function AdvancedFinanceSummary({state,t,through}:{state:Trial;t:Translate;through:string}) {
  const book=financeBook(state);
  if(!book.assets.length&&!book.centers.length&&!book.branches.length&&!book.statements.length)return null;
  const positions=book.assets.map(row=>assetPosition(state,row,through));
  return <section className="trial-card"><h2>{t("الإدارة المالية المتقدمة","Advanced financial management")}</h2>
    <FinanceMetrics rows={[[t("تكلفة الأصول","Asset cost"),money(positions.reduce((sum,row)=>sum+row.cost,0))],
      [t("مجمع الإهلاك","Accumulated depreciation"),money(positions.reduce((sum,row)=>sum+row.accumulated,0))],
      [t("صافي الأصول","Net fixed assets"),money(positions.reduce((sum,row)=>sum+row.net,0))],
      [t("كشوف قيد التسوية","Statements being reconciled"),String(book.statements.filter(row=>!row.finalized&&row.from<=through).length)]]}/>
  </section>;
}
