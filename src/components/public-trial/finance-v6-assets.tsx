"use client";
import { useState } from "react";
import { financeBook } from "@/application/public-trial/finance-book";
import { assetCategories, assetPosition, assetSchedule, depreciationPreview, reconcileAssets } from "@/application/public-trial/fixed-assets";
import { parseAmount } from "@/application/public-trial/ledger";
import { monthEnd, validFinanceDate } from "@/application/public-trial/v6-math";
import { latestFinancialYear } from "@/application/public-trial/v7-book";
import { AccountField, FinanceExport, FinanceForm, FinanceMetrics, FinanceTable, JournalLink, Options, formText, money, type FinanceProps } from "./finance-v6-ui";

const labels=[
  ["مبانٍ","Buildings"],["آلات","Machinery"],["مركبات","Vehicles"],["أثاث","Furniture"],["حواسيب","Computers"],
  ["معدات مكتبية","Office equipment"],["أراضٍ","Land"],["مشروعات تحت التنفيذ","Construction in progress"],["أخرى","Other"],
] as const;
export function AssetWorkspace(props:FinanceProps) {
  const {state,t,busy,dispatch,openJournal}=props;
  const company=state.companies.find(row=>row.id===state.companyId)!;
  const book=financeBook(state), accounts=state.accounts.filter(row=>row.organizationId===state.companyId&&row.active&&row.postingAllowed);
  const year=latestFinancialYear(state);
  const [reportDate,setReportDate]=useState(year+"-12-31");
  const [month,setMonth]=useState(year===company.year?company.openingDate.slice(0,7):year+"-01");
  const [selected,setSelected]=useState("");
  const [partial,setPartial]=useState("");
  const [preview,setPreview]=useState(false);
  const [branchFilter,setBranchFilter]=useState("");
  const [search,setSearch]=useState("");
  const through=validFinanceDate(reportDate)?reportDate:year+"-12-31";
  const cutoff=preview&&validFinanceDate(partial)&&partial.startsWith(month+"-")?partial:undefined;
  const rows=book.assets.map(asset=>({asset,position:assetPosition(state,asset,through)}));
  const filtered=rows.filter(({asset,position})=>(!branchFilter||position.branchId===branchFilter)&&
    (!search||(asset.code+" "+asset.name+" "+asset.serial).toLowerCase().includes(search.toLowerCase())));
  const selectedRow=rows.find(row=>row.asset.id===selected);
  const proposed=preview&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month)?depreciationPreview(state,month,cutoff,cutoff?selected:undefined):[];
  const balances=rows.reduce((sum,{position})=>({cost:sum.cost+position.cost,accumulated:sum.accumulated+position.accumulated,net:sum.net+position.net}),{cost:0,accumulated:0,net:0});
  const postedInMonth=rows.reduce((sum,{position})=>sum+position.events.filter(row=>row.kind==="depreciation"&&row.date.startsWith(month+"-"))
    .reduce((value,row)=>value+row.accumulated,0),0);
  const accountsFor=(role:string)=>accounts.find(row=>row.trialRole===role)?.id;
  const nonCurrent=accounts.filter(row=>row.statementGroup==="NON_CURRENT_ASSET");
  const liquid=accounts.filter(row=>row.type==="ASSET"&&row.normalBalance==="DEBIT"&&!nonCurrent.includes(row));
  const empty=t("لا توجد سجلات في الاختيار الحالي.","No records in the current selection.");
  const choose=(id:string)=>{setSelected(id);setPreview(false);setPartial("");};
  const registerHeaders=[t("الكود","Code"),t("الأصل","Asset"),t("التصنيف","Category"),t("التكلفة","Cost"),t("مجمع الإهلاك","Accumulated depreciation"),t("صافي القيمة","Net book value"),t("الحالة","Status")];
  const categoryName=(category:string)=>{const label=labels[assetCategories.findIndex(value=>value===category)];return label?t(label[0],label[1]):category;};
  const status=(row:typeof rows[number])=>row.position.disposed?t("مستبعد","Disposed"):!row.position.recognized?t("غير مرحّل","Not posted"):
    row.asset.method!=="none"&&row.position.net===(row.asset.estimates.at(-1)?.residual??row.asset.residual)?t("مهلك بالكامل","Fully depreciated"):t("مثبت","Recognized");
  const register=filtered.map(row=>[row.asset.code,row.asset.name,categoryName(row.asset.category),money(row.position.cost),money(row.position.accumulated),money(row.position.net),status(row)]);
  return <>
    <section className="trial-card"><h2>{t("لوحة الأصول الثابتة","Fixed asset dashboard")}</h2>
      <p>{t("الإهلاك يزيد المصروف ومجمع الإهلاك دون خروج نقدية. احسب الفترة، راجع القيد، ثم اعتمده ورحّله من دفتر اليومية.","Depreciation debits expense and credits accumulated depreciation without a cash payment. Calculate, review and approve the journal before posting.")}</p>
      <label>{t("الأرصدة حتى","Balances as of")} <input type="date" value={reportDate} onChange={event=>setReportDate(event.target.value)}/></label>
      <FinanceMetrics rows={[[t("تكلفة الأصول","Asset cost"),money(balances.cost)],[t("مجمع الإهلاك","Accumulated depreciation"),money(balances.accumulated)],
        [t("صافي القيمة الدفترية","Net book value"),money(balances.net)],[t("إهلاك الفترة المرحّل","Period depreciation posted"),money(postedInMonth)]]}/>
      <FinanceTable headers={[t("التصنيف","Category"),t("صافي القيمة","Net book value")]} rows={[...new Set(rows.map(row=>row.asset.category))].map(category=>
        [categoryName(category),money(rows.filter(row=>row.asset.category===category).reduce((total,row)=>total+row.position.net,0))])} empty={empty}/>
    </section>
    <section className="trial-card"><h2>{t("سجل الأصول","Asset register")}</h2>
      <p>{company.name} · <bdi>{through} · EGP</bdi> · {t("بيانات افتراضية","Fictional data")}</p>
      <div className="finance-fields"><label>{t("البحث في الأصول","Search assets")}<input value={search} onChange={event=>setSearch(event.target.value)}/></label>
        <label>{t("الفرع","Branch")}<select value={branchFilter} onChange={event=>setBranchFilter(event.target.value)}><option value="">{t("كل الفروع","All branches")}</option><Options records={book.branches}/></select></label></div>
      <FinanceTable headers={registerHeaders} rows={filtered.map((row,index)=>[
        <span key="open"><button type="button" className="trial-text" onClick={()=>choose(row.asset.id)}>{row.asset.code}</button><bdi className="finance-print-only">{row.asset.code}</bdi></span>,...register[index].slice(1),
      ])} empty={empty}/>
      <FinanceExport {...{t}} name="asset-register" headers={registerHeaders} rows={register}/>
      <details><summary>{t("إضافة أصل ثابت","Add fixed asset")}</summary>
        {(!accountsFor("fixed")||!accountsFor("accumulated")||!accountsFor("depreciation"))&&
          <button className="trial-secondary" type="button" disabled={busy} onClick={()=>dispatch({type:"asset-accounts"})}>{t("تجهيز حسابات أصول نموذجية","Set up example asset accounts")}</button>}
        <FinanceForm {...{t,busy}} button={t("حفظ الأصل والقيد","Save asset and journal")} onSave={data=>{
          const f=(key:string)=>formText(data,key);
          const command={type:"asset-add" as const,input:{name:f("name"),category:f("category")==="other"?(f("custom")||"other"):f("category"),description:f("description"),
            serial:f("serial"),acquired:f("acquired"),available:f("available"),acquisition:parseAmount(f("cost")),attributable:parseAmount(f("direct")),
            residual:parseAmount(f("residual")),months:Number(f("months")),method:f("method") as "straight"|"declining"|"none",
            annualBasisPoints:parseAmount(f("rate")),convention:f("convention") as "actual-days"|"next-month",custodian:f("custodian"),location:f("location"),
            branchId:f("branch"),centerId:f("center"),fixedId:f("fixed"),accumulatedId:f("accumulated"),expenseId:f("expense"),fundingId:f("funding"),
            relatedJournalId:f("related")||undefined,taxId:f("taxAccount"),tax:parseAmount(f("tax")),openingAccumulated:parseAmount(f("opening")),
            ledgerDate:f("ledgerDate")||undefined}};
          dispatch(command,choose);
        }}>
          <label>{t("اسم الأصل","Asset name")}<input name="name" required maxLength={120}/></label>
          <label>{t("التصنيف","Category")}<select name="category">{assetCategories.map((value,index)=><option value={value} key={value}>{t(labels[index][0],labels[index][1])}</option>)}</select></label>
          <label>{t("تصنيف مخصص عند اختيار أخرى","Custom category when Other is selected")}<input name="custom" maxLength={48}/></label>
          <label>{t("الوصف","Description")}<input name="description" maxLength={240}/></label>
          <label>{t("الرقم المسلسل","Serial number")}<input name="serial" maxLength={120}/></label>
          <label>{t("تاريخ الاقتناء","Acquisition date")}<input name="acquired" type="date" defaultValue={company.openingDate} required/></label>
          <label>{t("متاح للاستخدام من","Available for use from")}<input name="available" type="date" defaultValue={company.openingDate} required/></label>
          <label>{t("تكلفة الاقتناء","Acquisition cost")}<input name="cost" inputMode="decimal" required/></label>
          <label>{t("تكاليف مباشرة","Direct costs")}<input name="direct" inputMode="decimal"/></label>
          <label>{t("القيمة المتبقية","Residual value")}<input name="residual" inputMode="decimal"/></label>
          <label>{t("العمر بالأشهر","Useful life in months")}<input name="months" type="number" min={1} max={600} defaultValue={60} required/></label>
          <label>{t("الطريقة","Method")}<select name="method"><option value="straight">{t("القسط الثابت","Straight line")}</option>
            <option value="declining">{t("الرصيد المتناقص","Declining balance")}</option><option value="none">{t("غير قابل للإهلاك","Not depreciable")}</option></select></label>
          <label>{t("المعدل السنوي للرصيد المتناقص %","Declining balance annual rate %")}<input name="rate" inputMode="decimal"/></label>
          <label>{t("الفترة الجزئية","Partial-period policy")}<select name="convention"><option value="actual-days">{t("حسب أيام الشهر","Actual days in month")}</option>
            <option value="next-month">{t("من أول الشهر التالي إذا بدأ في منتصف شهر","Next month if in use after the first")}</option></select></label>
          <label>{t("المسؤول","Custodian")}<input name="custodian"/></label><label>{t("الموقع","Location")}<input name="location"/></label>
          <label>{t("الفرع","Branch")}<select name="branch"><option value="">—</option><Options records={book.branches.filter(row=>row.active)}/></select></label>
          <label>{t("مركز التكلفة","Cost center")}<select name="center"><option value="">—</option><Options records={book.centers.filter(row=>row.active)}/></select></label>
          <AccountField accounts={nonCurrent.filter(row=>row.normalBalance==="DEBIT")} name="fixed" label={t("حساب الأصل","Asset account")} preferred={accountsFor("fixed")}/>
          <AccountField accounts={nonCurrent.filter(row=>row.normalBalance==="CREDIT")} name="accumulated" label={t("حساب مجمع الإهلاك","Accumulated depreciation account")} preferred={accountsFor("accumulated")}/>
          <AccountField accounts={accounts.filter(row=>row.type==="EXPENSE")} name="expense" label={t("حساب مصروف الإهلاك","Depreciation expense account")} preferred={accountsFor("depreciation")}/>
          <AccountField accounts={[...liquid,...accounts.filter(row=>row.type==="LIABILITY"||row.type==="EQUITY")]} required={false} name="funding" label={t("حساب التمويل للقيد الجديد","Funding account for new journal")}/>
          <label>{t("ربط قيد مرحّل قائم","Link an existing posted journal")}<select name="related"><option value="">—</option><Options records={state.journals.filter(row=>row.organizationId===state.companyId&&row.status==="POSTED"&&row.lines.some(line=>nonCurrent.some(account=>account.id===line.accountId)&&line.debitMinor>0))
            .map(row=>({id:row.id,name:row.reference+" · "+row.memo}))}/></select></label>
          <label>{t("مجمع الإهلاك الافتتاحي","Opening accumulated depreciation")}<input name="opening" inputMode="decimal"/></label>
          <label>{t("تاريخ إثبات الرصيد الافتتاحي","Opening recognition date")}<input name="ledgerDate" type="date"/></label>
          <label>{t("ضريبة قابلة للاسترداد","Recoverable tax")}<input name="tax" inputMode="decimal"/></label>
          <AccountField accounts={liquid} required={false} name="taxAccount" label={t("حساب الضريبة","Tax account")}/>
        </FinanceForm>
      </details>
    </section>
    {selectedRow&&<section className="trial-card"><h2>{selectedRow.asset.code} · {selectedRow.asset.name}</h2>
      <p>{selectedRow.asset.description}</p><p>{[selectedRow.asset.serial,selectedRow.asset.available,selectedRow.asset.custodian,selectedRow.position.location].filter(Boolean).join(" · ")}</p>
      <h3>{t("سجل حركة الأصل","Asset movement register")}</h3>
      <FinanceTable headers={[t("التاريخ","Date"),t("الحركة","Event"),t("التكلفة","Cost"),t("الإهلاك","Depreciation"),t("القيد","Journal")]}
        rows={book.assetEvents.filter(row=>row.assetId===selected).map(row=>[row.date,row.kind,money(row.cost),money(row.accumulated),
          <JournalLink key={row.journalId} entryId={row.journalId} {...{state,t,openJournal}}/>])} empty={empty}/>
      <details><summary>{t("جدول الإهلاك","Depreciation schedule")}</summary>
        <FinanceTable headers={[t("الفترة","Period"),t("حتى","Through"),t("الإهلاك","Depreciation"),t("صافي القيمة","Net book value")]}
          rows={assetSchedule(selectedRow.asset,undefined,state).filter(row=>!selectedRow.position.disposed||row.through<=(selectedRow.position.events.find(event=>event.kind==="disposal")?.date??through)).map(row=>[row.month,row.through,money(row.amount),money(row.net)])} empty={empty}/></details>
      <details><summary>{t("تعديل التقدير مستقبليًا","Prospective estimate change")}</summary>
        <FinanceForm {...{t,busy}} button={t("حفظ التقدير","Save estimate")} onSave={data=>dispatch({type:"asset-estimate",assetId:selected,
          effective:formText(data,"date"),residual:parseAmount(formText(data,"residual")),months:Number(formText(data,"months"))})}>
          <label>{t("أول يوم في شهر غير مرحّل","First day of an unposted month")}<input name="date" type="date" required/></label>
          <label>{t("القيمة المتبقية","Residual value")}<input name="residual" required/></label>
          <label>{t("الأشهر المتبقية","Remaining months")}<input name="months" type="number" min="1" max="600" required/></label>
        </FinanceForm>
      </details>
      <details><summary>{t("تحويل أصل","Transfer asset")}</summary>
        <FinanceForm {...{t,busy}} button={t("تسجيل التحويل","Save transfer")} onSave={data=>dispatch({type:"asset-transfer",assetId:selected,
          date:formText(data,"date"),branchId:formText(data,"branch"),centerId:formText(data,"center"),location:formText(data,"location")})}>
          <label>{t("تاريخ التحويل","Transfer date")}<input name="date" type="date" required/></label>
          <label>{t("فرع الاستلام","Receiving branch")}<select name="branch"><option value="">—</option><Options records={book.branches.filter(row=>row.active)}/></select></label>
          <label>{t("مركز التكلفة","Cost center")}<select name="center"><option value="">—</option><Options records={book.centers.filter(row=>row.active)}/></select></label>
          <label>{t("الموقع","Location")}<input name="location"/></label>
        </FinanceForm>
      </details>
      <details><summary>{t("إضافة رأسمالية أو انخفاض قيمة","Capital addition or impairment")}</summary>
        <FinanceForm {...{t,busy}} button={t("إعداد مسودة التعديل","Draft value adjustment")} onSave={data=>dispatch({type:"asset-value",input:{
          assetId:selected,date:formText(data,"date"),kind:formText(data,"kind")==="addition"?"addition":"impairment",
          minor:parseAmount(formText(data,"amount")),offsetId:formText(data,"offset"),residual:parseAmount(formText(data,"residual")),months:Number(formText(data,"months")),
        }},openJournal)}>
          <label>{t("نوع التعديل","Adjustment type")}<select name="kind"><option value="addition">{t("إضافة رأسمالية","Capital addition")}</option>
            <option value="impairment">{t("انخفاض القيمة","Impairment")}</option></select></label>
          <label>{t("أول يوم في الشهر","First day of month")}<input name="date" type="date" required/></label>
          <label>{t("المبلغ","Amount")}<input name="amount" required inputMode="decimal"/></label>
          <AccountField accounts={accounts.filter(row=>["ASSET","LIABILITY","EXPENSE"].includes(row.type))} name="offset" label={t("الحساب المقابل","Counter account")}/>
          <label>{t("القيمة المتبقية الجديدة","New residual value")}<input name="residual" required inputMode="decimal"/></label>
          <label>{t("العمر المتبقي بالأشهر","Remaining life in months")}<input name="months" type="number" min={1} max={600} required/></label>
        </FinanceForm>
      </details>
      <details><summary>{t("بيع أو استبعاد الأصل","Sell or dispose of asset")}</summary>
        <FinanceForm {...{t,busy}} button={t("إعداد قيد الاستبعاد","Draft disposal journal")} onSave={data=>dispatch({type:"asset-dispose",assetId:selected,
          date:formText(data,"date"),proceeds:parseAmount(formText(data,"proceeds")),receiptId:formText(data,"receipt"),
          gainId:formText(data,"gain"),lossId:formText(data,"loss")},openJournal)}>
          <label>{t("تاريخ الاستبعاد","Disposal date")}<input name="date" type="date" required/></label>
          <label>{t("المتحصلات","Proceeds")}<input name="proceeds" inputMode="decimal"/></label>
          <AccountField accounts={liquid} name="receipt" required={false} label={t("حساب التحصيل","Proceeds account")}/>
          <AccountField accounts={accounts.filter(row=>row.type==="REVENUE")} name="gain" required={false} label={t("حساب الربح","Gain account")}/>
          <AccountField accounts={accounts.filter(row=>row.type==="EXPENSE")} name="loss" required={false} label={t("حساب الخسارة","Loss account")}/>
        </FinanceForm>
      </details>
    </section>}
    <section className="trial-card"><h2>{t("دفعة الإهلاك الشهرية","Monthly depreciation batch")}</h2>
      <div className="finance-fields"><label>{t("شهر الإهلاك","Depreciation month")}<input type="month" value={month} onChange={event=>{setMonth(event.target.value);setPreview(false);setPartial("");}}/></label>
      {selectedRow&&<label>{t("تاريخ جزئي للأصل المحدد","Partial date for the selected asset")}<input type="date" value={partial}
        onChange={event=>{setPartial(event.target.value);setPreview(false);}}/></label>}</div>
      <button type="button" onClick={()=>setPreview(true)} disabled={!/^\d{4}-\d{2}$/.test(month)||Boolean(partial&&!partial.startsWith(month+"-"))}>{t("احسب واعرض القيد","Calculate and preview journal")}</button>
      {preview&&<><h3>{t("معاينة قيد الإهلاك","Depreciation journal preview")}</h3>
        <FinanceTable headers={[t("الأصل","Asset"),t("حساب المصروف المدين","Debit expense account"),t("حساب المجمع الدائن","Credit accumulated account"),t("القيمة","Amount"),t("الفترات السابقة","Earlier periods")]}
          rows={proposed.map(row=>[row.asset.name,accounts.find(account=>account.id===row.asset.expenseId)?.name,accounts.find(account=>account.id===row.asset.accumulatedId)?.name,money(row.amount),
            row.priorPosted?t("مكتملة","Complete"):t("يلزم ترحيلها أولًا","Post earlier periods first")])} empty={empty}/>
        <button disabled={busy||!proposed.length||proposed.some(row=>!row.priorPosted)} type="button"
          onClick={()=>dispatch({type:"asset-depreciation",month,cutoff,assetId:cutoff?selected:undefined},openJournal)}>
          {t("أنشئ مسودة للمراجعة","Create draft for review")}</button>
      </>}
    </section>
    <section className="trial-card"><h2>{t("مطابقة سجل الأصول مع الأستاذ","Asset-to-ledger reconciliation")}</h2>
      <FinanceTable headers={[t("الحساب","Account"),t("السجل","Register"),t("الأستاذ","Ledger"),t("الفرق","Difference")]} rows={reconcileAssets(state,through)
        .map(row=>[accounts.find(account=>account.id===row.accountId)?.name??row.accountId,money(row.expected),money(row.actual),money(row.difference)])} empty={empty}/>
      <p>{t("يُحتسب الرصيد من القيود المرحلة حتى التاريخ المحدد.","Balances use only posted journals through the selected date.")} · {through || monthEnd(month)}</p>
    </section>
  </>;
}
