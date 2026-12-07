"use client";
import { useState } from "react";
import { allocateMinor, dimensionalReport } from "@/application/public-trial/finance-dimensions";
import { financeBook } from "@/application/public-trial/finance-book";
import { inventoryBook } from "@/application/public-trial/inventory";
import { parseAmount } from "@/application/public-trial/ledger";
import { validFinanceDate } from "@/application/public-trial/v6-math";
import { latestFinancialYear } from "@/application/public-trial/v7-book";
import { AccountField, FinanceExport, FinanceForm, FinanceMetrics, FinanceTable, JournalLink, Options, formText, money, type FinanceProps } from "./finance-v6-ui";

export function DimensionWorkspace({section,state,t,busy,dispatch,openJournal}:FinanceProps&{section:"centers"|"branches"}) {
  const company=state.companies.find(row=>row.id===state.companyId)!;
  const book=financeBook(state);
  const [from,setFrom]=useState(company.openingDate);
  const [through,setThrough]=useState(latestFinancialYear(state)+"-12-31");
  const [journalId,setJournalId]=useState("");
  const [lineId,setLineId]=useState("");
  const [mode,setMode]=useState<"percent"|"fixed">("percent");
  const [full,setFull]=useState(true);
  const [allocations,setAllocations]=useState([{centerId:"",value:""}]);
  const [template,setTemplate]=useState("");
  const [branch,setBranch]=useState("");
  const start=validFinanceDate(from)?from:company.openingDate;
  const stop=validFinanceDate(through)&&through>=start?through:start;
  const report=dimensionalReport(state,start,stop);
  const journal=state.journals.find(row=>row.organizationId===state.companyId&&row.id===journalId&&row.status==="POSTED");
  const line=journal?.lines.find(row=>row.id===lineId);
  const accounts=state.accounts.filter(row=>row.organizationId===state.companyId&&row.active&&row.postingAllowed);
  const bankAccounts=accounts.filter(row=>row.type==="ASSET"&&row.normalBalance==="DEBIT"&&row.statementGroup==="CURRENT_ASSET");
  const branches=book.branches.filter(row=>row.active);
  const centers=book.centers.filter(row=>row.active);
  const amount=Math.abs((line?.debitMinor??0)-(line?.creditMinor??0));
  const input=()=>allocations.filter(row=>row.centerId&&row.value).map(row=>({centerId:row.centerId,value:parseAmount(row.value)}));
  let preview;
  try { if(amount)preview=allocateMinor(amount,mode,input(),full); } catch { /* Show invalid allocation without retaining a stale preview. */ }
  const empty=t("لا توجد سجلات مطابقة.","No matching records.");
  const filters=<div className="finance-fields finance-print-hide">
    <label>{t("من","From")}<input type="date" value={from} onChange={event=>setFrom(event.target.value)}/></label>
    <label>{t("إلى","Through")}<input type="date" value={through} onChange={event=>setThrough(event.target.value)}/></label>
  </div>;
  const name=(id:string)=>accounts.find(row=>row.id===id)?.name??id;
  if(section==="branches") {
    const headers=[t("الفرع","Branch"),t("المبيعات","Revenue"),t("المشتريات المستلمة","Received purchases"),t("تكلفة المبيعات","Cost of sales"),
      t("مجمل الربح","Gross profit"),t("مصروفات التشغيل","Operating expenses"),t("منها موزعة","Of which allocated"),t("المساهمة التشغيلية","Operating contribution"),
      t("المخزون","Inventory"),t("النقدية المرتبطة","Linked cash"),t("صافي الأصول الثابتة","Fixed assets net"),t("المدينون","Receivables"),t("الدائنون","Payables")];
    const rows=[...book.branches.filter(item=>!branch||branch===item.id).map(item=>({name:item.name,totals:report.branches.get(item.id)!})),
      {name:t("غير منسوب إلى فرع","Unassigned"),totals:report.unattributed}].map(({name,totals:r})=>[name,money(r.revenue),money(r.purchase),money(r.cogs),money(r.revenue-r.cogs),
      money(r.expense),money(r.allocatedExpense),money(r.revenue-r.cogs-r.expense),money(r.inventory),money(r.cash),money(r.fixed),money(r.receivable),money(r.payable)]);
    return <>
      <section className="trial-card"><h2>{t("مقارنة الفروع","Branch comparison")}</h2>
        <p>{t("الفروع جزء من شركة واحدة. التحويلات الداخلية لا تولّد إيرادًا أو مصروفًا خارجيًا، وتظهر العمليات التاريخية غير المنسوبة في صف مستقل.",
          "Branches belong to one company. Internal transfers create no external revenue or expense. Historical activity without attribution appears separately.")}</p>
        {filters}<label>{t("تصفية الفرع","Filter branch")}<select value={branch} onChange={event=>setBranch(event.target.value)}>
          <option value="">{t("كل الفروع","All branches")}</option><Options records={book.branches}/></select></label>
        <FinanceTable {...{headers,rows,empty}}/><FinanceExport {...{headers,rows,t}} name="branch-comparison"/>
      </section>
      <section className="trial-card"><h2>{t("إدارة الفروع","Branch management")}</h2>
        <FinanceTable headers={[t("الفرع","Branch"),t("المستودعات","Warehouses"),t("الحسابات","Accounts"),t("الحالة","Status")]} rows={book.branches.map(item=>[
          item.code+" · "+item.name,item.warehouseIds.map(id=>inventoryBook(state)?.warehouses.find(row=>row.id===id)?.name??id).join(" · "),
          item.liquidIds.map(name).join(" · "),<button key="state" className="trial-secondary" disabled={busy} onClick={()=>dispatch({type:"dimension-status",kind:"branch",id:item.id,active:!item.active})}>
            {item.active?t("إيقاف","Deactivate"):t("تنشيط","Activate")}</button>])} empty={empty}/>
        <FinanceForm {...{t,busy}} button={t("إضافة الفرع","Add branch")} onSave={data=>dispatch({type:"branch-add",input:{
          name:formText(data,"name"),address:formText(data,"address"),manager:formText(data,"manager"),warehouseIds:data.getAll("warehouses").map(String),liquidIds:data.getAll("liquid").map(String),
          mappedFrom:formText(data,"mappedFrom")||undefined,
        }})}>
          <label>{t("اسم الفرع","Branch name")}<input name="name" required/></label>
          <label>{t("العنوان","Address")}<input name="address"/></label>
          <label>{t("مدير الفرع","Branch manager")}<input name="manager"/></label>
          <label>{t("تاريخ ربط الحسابات والمستودعات","Mapping effective date")}<input type="date" name="mappedFrom"/></label>
          <label>{t("المستودعات المرتبطة","Linked warehouses")}<select name="warehouses" multiple size={3}><Options records={inventoryBook(state)?.warehouses.filter(row=>row.active)??[]}/></select></label>
          <label>{t("حسابات النقدية المرتبطة","Linked liquid accounts")}<select name="liquid" multiple size={3}><Options records={bankAccounts}/></select></label>
        </FinanceForm>
      </section>
      <section className="trial-card"><h2>{t("تحويل نقدية داخلي","Internal cash transfer")}</h2>
        <FinanceForm {...{t,busy}} button={t("إعداد قيد التحويل","Draft transfer journal")} onSave={data=>dispatch({type:"branch-transfer",input:{
          from:formText(data,"from"),to:formText(data,"to"),fromAccount:formText(data,"fromAccount"),toAccount:formText(data,"toAccount"),
          date:formText(data,"date"),minor:parseAmount(formText(data,"amount")),
        }},openJournal)}>
          <label>{t("من فرع","Sending branch")}<select name="from" required><option value="">—</option><Options records={branches}/></select></label>
          <label>{t("إلى فرع","Receiving branch")}<select name="to" required><option value="">—</option><Options records={branches}/></select></label>
          <AccountField accounts={bankAccounts} name="fromAccount" label={t("الحساب المرسل","Sending account")}/>
          <AccountField accounts={bankAccounts} name="toAccount" label={t("الحساب المستلم","Receiving account")}/>
          <label>{t("التاريخ","Date")}<input name="date" type="date" defaultValue={company.openingDate} required/></label>
          <label>{t("المبلغ","Amount")}<input name="amount" required inputMode="decimal"/></label>
        </FinanceForm>
      </section>
    </>;
  }
  const headers=[t("مركز التكلفة","Cost center"),t("الإيراد","Revenue"),t("تكلفة المبيعات","Cost of sales"),t("الهامش المباشر","Direct margin"),t("المصروفات","Expenses"),
    t("بعد المصروفات الموزعة","After allocated expenses"),t("الموازنة المرجعية","Reference budget"),t("فرق التكلفة عن الموازنة","Cost vs budget")];
  const reportRows=[...book.centers.map(item=>({name:item.code+" · "+item.name,record:report.centers.get(item.id)!,budget:item.budget})),
    {name:t("غير موزّع","Unallocated"),record:report.unallocated,budget:undefined}].map(({name,record:r,budget})=>[name,
    money(r.revenue),money(r.cogs),money(r.revenue-r.cogs),money(r.expense),money(r.revenue-r.cogs-r.expense),
    budget===undefined?"—":money(budget),budget===undefined?"—":money(r.cogs+r.expense-budget)]);
  return <>
    <section className="trial-card"><h2>{t("ربحية مراكز التكلفة","Cost center profitability")}</h2>
      <p>{t("التوزيع تحليل لبند مرحّل في الأستاذ. لا يضيف مصروفًا جديدًا، والجزء المتبقي يظهر غير موزّع.",
        "Allocations analyze a posted ledger line. They create no additional expense. Any remainder stays unallocated.")}</p>
      {filters}<FinanceTable headers={headers} rows={reportRows} empty={empty}/>
      <FinanceMetrics rows={[[t("إيراد الأستاذ","Ledger revenue"),money(report.ledger.revenue)],[t("مصروفات الأستاذ","Ledger operating expenses"),money(report.ledger.expense)],
        [t("مصروف غير موزّع","Unallocated expense"),money(report.unallocated.expense)]]}/>
      <FinanceExport {...{headers,t}} rows={reportRows} name="cost-centers"/>
    </section>
    <section className="trial-card"><h2>{t("مراكز التكلفة","Cost centers")}</h2>
      <FinanceTable headers={[t("المركز","Center"),t("المركز الأب","Parent"),t("الفرع","Branch"),t("الحالة","Status")]} rows={book.centers.map(row=>[
        row.code+" · "+row.name,book.centers.find(parent=>parent.id===row.parentId)?.name??"—",
        book.branches.find(item=>item.id===row.branchId)?.name??"—",<button key="state" disabled={busy} className="trial-secondary" onClick={()=>dispatch({type:"dimension-status",kind:"center",id:row.id,active:!row.active})}>
          {row.active?t("إيقاف","Deactivate"):t("تنشيط","Activate")}</button>])} empty={empty}/>
      <FinanceForm {...{t,busy}} button={t("إضافة مركز","Add center")} onSave={data=>dispatch({type:"center-add",input:{
        name:formText(data,"name"),parentId:formText(data,"parent"),branchId:formText(data,"branch"),manager:formText(data,"manager"),
        budget:formText(data,"budget")?parseAmount(formText(data,"budget")):undefined,
      }})}>
        <label>{t("اسم المركز","Center name")}<input name="name" required/></label>
        <label>{t("المركز الأب","Parent center")}<select name="parent"><option value="">—</option><Options records={centers}/></select></label>
        <label>{t("الفرع","Branch")}<select name="branch"><option value="">—</option><Options records={branches}/></select></label>
        <label>{t("المسؤول","Manager")}<input name="manager"/></label>
        <label>{t("الموازنة المرجعية","Reference budget")}<input name="budget" inputMode="decimal"/></label>
      </FinanceForm>
    </section>
    <section className="trial-card"><h2>{t("محرّر التوزيع التحليلي","Cost allocation editor")}</h2>
      <div className="finance-fields">
        <label>{t("القيد المرحّل","Posted journal")}<select name="postedJournal" value={journalId} onChange={event=>{setJournalId(event.target.value);setLineId("");}}>
          <option value="">—</option><Options records={state.journals.filter(row=>row.organizationId===state.companyId&&row.status==="POSTED")
            .map(row=>({id:row.id,name:row.reference+" · "+row.memo}))}/></select></label>
        <label>{t("سطر القيد","Journal line")}<select name="postedLine" value={lineId} onChange={event=>setLineId(event.target.value)}>
          <option value="">—</option><Options records={(journal?.lines??[]).map(row=>({id:row.id,name:name(row.accountId)+" · "+money(Math.abs(row.debitMinor-row.creditMinor))}))}/></select></label>
        <label>{t("قالب محفوظ","Saved template")}<select value={template} onChange={event=>{
          setTemplate(event.target.value);const row=book.allocationTemplates.find(item=>item.id===event.target.value);
          if(row){setMode(row.mode);setFull(row.full);setAllocations(row.rows.map(item=>({centerId:item.centerId,value:String(item.value/100)})));}
        }}><option value="">—</option><Options records={book.allocationTemplates}/></select></label>
        <label>{t("طريقة التوزيع","Allocation method")}<select value={mode} onChange={event=>setMode(event.target.value==="fixed"?"fixed":"percent")}>
          <option value="percent">{t("نسبة مئوية","Percentage")}</option><option value="fixed">{t("مبلغ ثابت / مباشر","Fixed amount / direct")}</option></select></label>
        <label><input type="checkbox" checked={full} onChange={event=>setFull(event.target.checked)}/>{t("توزيع كامل","Full allocation")}</label>
      </div>
      {allocations.map((row,index)=><div className="finance-fields" key={index}>
        <label>{t("المركز","Center")} {index+1}<select value={row.centerId} onChange={event=>setAllocations(list=>list.map((item,i)=>i===index?{...item,centerId:event.target.value}:item))}>
          <option value="">—</option><Options records={centers}/></select></label>
        <label>{mode==="percent"?t("النسبة %","Percent %"):t("المبلغ","Amount")} {index+1}<input value={row.value} inputMode="decimal"
          onChange={event=>setAllocations(list=>list.map((item,i)=>i===index?{...item,value:event.target.value}:item))}/></label>
        <button type="button" className="trial-secondary" onClick={()=>setAllocations(list=>list.length>1?list.filter((_,i)=>i!==index):[{centerId:"",value:""}])}>{t("إزالة الصف","Remove row")}</button>
      </div>)}
      <button type="button" className="trial-secondary" disabled={allocations.length>=30} onClick={()=>setAllocations(list=>[...list,{centerId:"",value:""}])}>{t("أضف صف توزيع","Add allocation row")}</button>
      {preview&&<FinanceMetrics rows={[[t("المبلغ الأصلي","Source amount"),money(amount)],[t("غير موزّع","Unallocated"),money(preview.unallocated)]]}/>}
      <FinanceForm {...{t}} busy={busy||!preview||allocations.some(row=>Boolean(row.centerId)!==Boolean(row.value))} button={t("حفظ التوزيع","Save allocation")} onSave={data=>dispatch({
        type:"line-analysis",input:{journalId,lineId,branchId:formText(data,"branch"),asOf:formText(data,"effective"),mode,rows:input(),full},
      })}>
        <label>{t("الفرع","Branch")}<select name="branch"><option value="">—</option><Options records={branches}/></select></label>
        <label>{t("فعال من","Effective date")}<input key={journal?.date} name="effective" type="date" required defaultValue={journal?.date??company.openingDate}/></label>
      </FinanceForm>
      <FinanceForm {...{t,busy}} button={t("حفظ كقالب","Save as template")} onSave={data=>dispatch({type:"allocation-template",input:{name:formText(data,"name"),mode,full,rows:input()}})}>
        <label>{t("اسم القالب","Template name")}<input name="name" required/></label>
      </FinanceForm>
      {journal&&<JournalLink entryId={journal.id} {...{state,t,openJournal}}/>}
    </section>
  </>;
}
