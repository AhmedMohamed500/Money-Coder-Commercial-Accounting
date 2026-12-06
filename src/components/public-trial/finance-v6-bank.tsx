"use client";
import { useState } from "react";
import { detectBankColumns, parseBankTable, reconcileBank, suggestBankMatches, unmatchedRows, type AdjustmentKind, type ColumnMapping } from "@/application/public-trial/bank-reconciliation";
import { financeBook } from "@/application/public-trial/finance-book";
import { parseAmount } from "@/application/public-trial/ledger";
import { readBridgeFile, readCsv, readSpreadsheet, spreadsheetTemplate } from "@/application/public-trial/spreadsheet";
import { AccountField, FinanceExport, FinanceForm, FinanceMetrics, FinanceTable, JournalLink, Options, formText, money, type FinanceProps } from "./finance-v6-ui";

const kinds=[
  ["charge","رسوم بنكية","Bank charge"],["interest","فوائد بنكية","Bank interest"],["deposit","إيداع عميل مباشر","Direct customer deposit"],
  ["withdrawal","خصم مباشر","Direct bank withdrawal"],["unidentified","مقبوض غير محدد · حساب وسيط","Unidentified deposit · suspense"],
  ["ledger-error","تصحيح قيد الدفتر","Ledger error"],
] as const;
const maps=[
  ["date","التاريخ","Date"],["amount","صافي المبلغ الموقّع","Signed net amount"],["debit","السحب","Withdrawals"],
  ["credit","الإيداع","Deposits"],["reference","المرجع","Reference"],["description","البيان","Description"],
] as const;
const emptySelection={bank:[] as string[],ledger:[] as string[]};
const signAmount=(value:string)=>value.startsWith("-")?-parseAmount(value.slice(1)):parseAmount(value);

export function BankWorkspace({state,t,busy,dispatch,openJournal,allowLocalFiles}:FinanceProps) {
  const book=financeBook(state);
  const company=state.companies.find(row=>row.id===state.companyId)!;
  const accounts=state.accounts.filter(row=>row.organizationId===state.companyId&&row.active&&row.postingAllowed);
  const [bankId,setBank]=useState("");
  const [statementId,setStatement]=useState("");
  const [csv,setCsv]=useState("");
  const [table,setTable]=useState<string[][]>([]);
  const [mapping,setMapping]=useState<ColumnMapping>(()=>detectBankColumns([]));
  const [source,setSource]=useState("");
  const [detectedBank,setDetectedBank]=useState("");
  const [parseError,setParseError]=useState(false);
  const [reading,setReading]=useState(false);
  const [selection,setSelection]=useState(emptySelection);
  const [limits,setLimits]=useState<Record<string,string>>({});
  const [timing,setTiming]=useState<string[]>([]);
  const activeBank=book.banks.find(row=>row.id===bankId)??book.banks[0];
  const statements=book.statements.filter(row=>row.bankId===activeBank?.id);
  const statement=statements.find(row=>row.id===statementId)??statements.at(-1);
  const open=statement?unmatchedRows(state,statement.id):{bank:[],ledger:[]};
  const availableTiming=timing.filter(id=>open.ledger.some(row=>row.id===id));
  const adjustments=statement?book.bankAdjustments.filter(row=>row.statementId===statement.id):[];
  const drafts=adjustments.filter(row=>state.journals.some(entry=>entry.id===row.journalId&&["DRAFT","PENDING_APPROVAL","APPROVED"].includes(entry.status)));
  const result=statement?reconcileBank(state,statement.id,availableTiming,drafts.map(row=>row.journalId)):undefined;
  const empty=t("لا توجد حركات في الاختيار الحالي.","No transactions in this selection.");
  const changeBank=(id:string)=>{setBank(id);setStatement("");setSelection(emptySelection);setTiming([]);setLimits({});};
  const changeStatement=(id:string)=>{setStatement(id);setSelection(emptySelection);setTiming([]);setLimits({});};
  function loadTable(rows:string[][],label:string,detected="") {
    setTable(rows);setMapping(detectBankColumns(rows[0]??[]));setParseError(false);setSource(label);setDetectedBank(detected);
  }
  const sample=()=>{
    const prefix=company.openingDate.slice(0,7);
    return [["Date","Reference","Description","Withdrawals","Deposits"],[prefix+"-18","FEE-001","Synthetic bank charge","500.00",""],
      [prefix+"-19","DEP-001","Synthetic direct customer deposit","","1500.00"]];
  };
  async function pdfSample() {
    setReading(true);setParseError(false);
    try {
      const {readSyntheticBankPdf,syntheticBankPdf}=await import("@/application/public-trial/bank-pdf");
      loadTable(await readSyntheticBankPdf(syntheticBankPdf(sample())),"synthetic.pdf","Money Coder Example Bank");
    } catch {setParseError(true);setTable([]);}
    finally{setReading(false);}
  }
  async function localFile(file:File) {
    setReading(true);setParseError(false);
    try {
      if(/\.pdf$/i.test(file.name)) {
        if(file.size>512*1024)throw new Error("PDF too large");
        const {readSyntheticBankPdf}=await import("@/application/public-trial/bank-pdf");
        loadTable(await readSyntheticBankPdf(new Uint8Array(await file.arrayBuffer())),"synthetic.pdf");
      } else {
        const sheet=await readBridgeFile(file);
        loadTable([sheet.headers,...sheet.rows],/\.xlsx$/i.test(file.name)?"synthetic.xlsx":"synthetic.csv");
      }
    } catch {setParseError(true);setTable([]);}
    finally{setReading(false);}
  }
  let parsed:ReturnType<typeof parseBankTable>=[];
  let invalidMapping=false;
  try { if(table.length)parsed=parseBankTable(table,mapping); } catch { invalidMapping=true; }
  const validRows=parsed.flatMap(row=>row.date!==undefined?[{date:row.date,minor:row.minor,reference:row.reference,description:row.description}]:[]);
  const mismatch=Boolean(detectedBank&&activeBank&&detectedBank!==activeBank.bankName);
  const focused=open.bank.find(row=>row.id===selection.bank[0]);
  const suggestions=focused&&activeBank?suggestBankMatches(focused,open.ledger,activeBank.tolerance):[];
  const toggle=(side:"bank"|"ledger",id:string)=>setSelection(value=>({...value,[side]:value[side].includes(id)?value[side].filter(row=>row!==id):[...value[side],id]}));
  const rowsFor=(side:"bank"|"ledger")=>open[side].map(row=>[
    row.date,row.reference,row.description,money(Math.sign(row.minor)*row.remaining),<label key="pick">
      <input type="checkbox" checked={selection[side].includes(row.id)} aria-label={t("حدد للمطابقة","Select for matching")+" "+row.reference}
        onChange={()=>toggle(side,row.id)} disabled={Boolean(statement?.finalized)}/>{t("اختيار","Select")}</label>,
    selection[side].includes(row.id)?<input key="limit" aria-label={t("مبلغ المطابقة","Match amount")+" "+row.reference} inputMode="decimal"
      value={limits[row.id]??String(row.remaining/100)} onChange={event=>setLimits(value=>({...value,[row.id]:event.target.value}))}/>:null,
  ]);
  return <>
    <section className="trial-card"><h2>{t("الحسابات البنكية","Bank accounts")}</h2>
      <p>{t("التسوية تفصل فروق التوقيت عن الحركات التي تحتاج قيدًا. لا يوجد اتصال بالبنك. استخدم بيانات اصطناعية فقط.",
        "Reconciliation separates timing differences from items that need a journal. No live bank connection. Use synthetic data only.")}</p>
      <label>{t("الحساب البنكي","Bank account")}<select value={activeBank?.id??""} onChange={event=>changeBank(event.target.value)}>
        {!activeBank&&<option value="">—</option>}<Options records={book.banks.map(row=>({id:row.id,name:row.label+" · "+row.masked}))}/></select></label>
      <FinanceForm {...{t,busy}} button={t("إضافة حساب بنكي","Add bank account")} onSave={data=>dispatch({type:"bank-add",input:{
        label:formText(data,"label"),bankName:formText(data,"bankName"),last4:formText(data,"last4"),accountId:formText(data,"account"),
        tolerance:Number(formText(data,"tolerance")),
      }},changeBank)}>
        <label>{t("اسم الحساب","Account label")}<input name="label" required/></label>
        <label>{t("اسم البنك","Bank name")}<input name="bankName" required/></label>
        <label>{t("آخر 4 أرقام فقط","Last 4 digits only")}<input name="last4" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required/></label>
        <AccountField accounts={accounts.filter(row=>row.type==="ASSET"&&row.normalBalance==="DEBIT")} name="account" label={t("حساب الأستاذ","Ledger bank account")}/>
        <label>{t("سماحية التاريخ بالأيام","Date tolerance in days")}<input name="tolerance" type="number" min={0} max={31} defaultValue={3} required/></label>
      </FinanceForm>
    </section>
    {activeBank&&<section className="trial-card"><h2>{t("استيراد كشف البنك","Bank statement import")}</h2>
      <div className="trial-actions">
        <button type="button" className="trial-secondary" onClick={()=>{const rows=sample();setCsv(rows.map(row=>row.join(",")).join("\n"));loadTable(rows,"synthetic.csv","Money Coder Example Bank");}}>
          {t("تحميل عينة CSV","Load synthetic CSV")}</button>
        <button type="button" className="trial-secondary" onClick={()=>{const [columns,...data]=sample();loadTable(readSpreadsheet(spreadsheetTemplate(columns,"Synthetic",data)),"synthetic.xlsx","Money Coder Example Bank");}}>
          {t("تحميل عينة XLSX","Load synthetic XLSX")}</button>
        <button type="button" className="trial-secondary" disabled={reading} onClick={()=>void pdfSample()}>
          {t("تحميل عينة PDF نصية","Load synthetic text PDF")}</button>
      </div>
      {allowLocalFiles&&<label>{t("ملف اختبار اصطناعي محلي","Local synthetic test file")}
        <input type="file" accept=".csv,.xlsx,.pdf" disabled={reading} onChange={event=>{const file=event.target.files?.[0];if(file)void localFile(file);}}/></label>}
      {reading&&<p role="status">{t("جارٍ الفحص المحلي…","Reading locally…")}</p>}
      <p>{t("PDF النصي المدعوم يستخدم أعمدة مفصولة بعلامة |. استخدم Excel للكشوف الممسوحة أو القوالب الأخرى.",
        "Supported text PDFs use pipe-separated columns. Use Excel for scanned statements or other layouts.")}</p>
      <label>{t("نص CSV اصطناعي","Synthetic CSV text")}<textarea rows={4} value={csv} onChange={event=>setCsv(event.target.value)} maxLength={100_000}/></label>
      <button type="button" disabled={!csv} onClick={()=>{try{loadTable(readCsv(csv),"synthetic-pasted.csv");}catch{setParseError(true);setTable([]);}}}>{t("معاينة CSV","Preview CSV")}</button>
      {parseError&&<p role="alert">{t("تعذّرت قراءة الجدول.","Could not read the table.")}</p>}
      {table.length>0&&<>
        <p>{t("عيّن الأعمدة وراجع اتجاه الإيداعات والسحوبات.","Map the columns and review the direction of deposits and withdrawals.")}</p>
        <div className="finance-fields">{maps.map(([key,ar,en])=><label key={key}>{t(ar,en)}<select value={mapping[key]}
          onChange={event=>setMapping(value=>({...value,[key]:Number(event.target.value)}))}>
          <option value={-1}>—</option>{table[0].map((header,index)=><option key={index} value={index}>{header || index+1}</option>)}</select></label>)}
          <label>{t("صيغة التاريخ","Date format")}<select value={mapping.dateOrder} onChange={event=>setMapping(value=>({...value,dateOrder:event.target.value as ColumnMapping["dateOrder"]}))}>
            <option value="iso">YYYY-MM-DD</option><option value="dmy">DD/MM/YYYY</option><option value="mdy">MM/DD/YYYY</option></select></label>
        </div>
        {invalidMapping&&<p role="alert">{t("راجع تعيين الأعمدة. اختر عمود صافي واحدًا أو عمودي سحب وإيداع.","Choose one signed amount column or separate withdrawal and deposit columns.")}</p>}
        <FinanceTable headers={[t("التاريخ / الصف","Date / row"),t("المرجع","Reference"),t("البيان","Description"),t("المبلغ","Amount")]}
          rows={parsed.map(row=>"error" in row?[row.row,"—",t("صف غير صالح","Invalid row"),"—"]:[row.date,row.reference,row.description,money(row.minor)])} empty={empty}/>
        {mismatch&&<p role="alert">{t("اسم البنك المقروء يختلف عن الحساب المختار.","The detected bank differs from the selected account.")} {detectedBank} · {activeBank.bankName}</p>}
        <FinanceForm {...{t}} busy={busy||!validRows.length||validRows.length!==parsed.length} button={t("حفظ كشف العينة","Save synthetic statement")} onSave={data=>dispatch({
          type:"statement-add",input:{bankId:activeBank.id,from:formText(data,"from"),through:formText(data,"through"),opening:signAmount(formText(data,"opening")),
            closing:signAmount(formText(data,"closing")),rows:validRows,source:{label:source,detectedBank,confirmedBankMismatch:data.has("confirm"),table}},
        },changeStatement)}>
          <label>{t("بداية الكشف","Statement start")}<input name="from" type="date" defaultValue={company.openingDate} required/></label>
          <label>{t("نهاية الكشف","Statement end")}<input name="through" type="date" defaultValue={company.openingDate.slice(0,7)+"-28"} required/></label>
          <label>{t("رصيد أول المدة","Opening balance")}<input name="opening" inputMode="decimal" required/></label>
          <label>{t("رصيد آخر المدة","Closing balance")}<input name="closing" inputMode="decimal" required/></label>
          {mismatch&&<label><input type="checkbox" name="confirm" required/>{t("أؤكد الحساب المختار رغم اختلاف الاسم","Confirm the selected account despite the name mismatch")}</label>}
        </FinanceForm>
      </>}
    </section>}
    {statement&&result&&<>
      <section className="trial-card"><h2>{t("مساحة المطابقة الذكية","Smart matching workspace")}</h2>
        <label>{t("الكشف","Statement")}<select value={statement.id} onChange={event=>changeStatement(event.target.value)}>
          <Options records={statements.map(row=>({id:row.id,name:row.from+" — "+row.through}))}/></select></label>
        <p>{t("النتيجة درجة قواعد تعتمد على المبلغ والاتجاه والتاريخ والمرجع. راجع الاختيار قبل التأكيد؛ لا يتم الربط تلقائيًا.",
          "The rule score uses amount, direction, date and reference. Review the selection before confirming; no match is applied automatically.")}</p>
        <h3>{t("حركات البنك غير المطابقة","Unmatched bank transactions")}</h3>
        <FinanceTable headers={[t("التاريخ","Date"),t("المرجع","Reference"),t("البيان","Description"),t("المتبقي","Remaining"),t("التحديد","Selection"),t("مبلغ المطابقة","Match amount")]} rows={rowsFor("bank")} empty={empty}/>
        <h3>{t("حركات الأستاذ غير المطابقة","Unmatched ledger transactions")}</h3>
        <FinanceTable headers={[t("التاريخ","Date"),t("المرجع","Reference"),t("البيان","Description"),t("المتبقي","Remaining"),t("التحديد","Selection"),t("مبلغ المطابقة","Match amount")]} rows={rowsFor("ledger")} empty={empty}/>
        <FinanceTable headers={[t("الاقتراح","Suggestion"),t("درجة القواعد","Rule score"),t("الدليل","Evidence"),t("اختيار","Select")]}
          rows={suggestions.map(row=>[row.ids.map(id=>open.ledger.find(item=>item.id===id)?.reference??id).join(" · "),String(row.score),
            row.evidence.join(" · "),<button type="button" key={row.ids.join()} className="trial-secondary" onClick={()=>setSelection(value=>({...value,ledger:row.ids}))} disabled={Boolean(statement.finalized)}>
              {t("راجع الاقتراح","Review suggestion")}</button>])} empty={t("حدد حركة بنكية لعرض الاقتراحات.","Select a bank transaction to see suggestions.")}/>
        {!statement.finalized&&<FinanceForm {...{t}} busy={busy||!selection.bank.length||!selection.ledger.length} button={t("تأكيد المطابقة","Confirm matching")} onSave={()=>{
          const chosen=(side:"bank"|"ledger")=>selection[side].map(id=>({id,amount:limits[id]===undefined?open[side].find(row=>row.id===id)?.remaining??0:parseAmount(limits[id])}));
          dispatch({type:"bank-match",statementId:statement.id,selection:{bank:chosen("bank"),ledger:chosen("ledger")}},()=>{setSelection(emptySelection);setLimits({});});
        }}/>}
        <h3>{t("سجل المطابقات","Matching history")}</h3>
        <FinanceTable headers={[t("وقت الاعتماد","Confirmed at"),t("عدد حركات البنك","Bank rows"),t("عدد حركات الأستاذ","Ledger rows"),t("المبلغ","Amount")]}
          rows={book.settlements.filter(row=>row.statementId===statement.id).map(row=>[row.at,String(row.bank.length),String(row.ledger.length),money(row.bank.reduce((sum,item)=>sum+item.amount,0))])} empty={empty}/>
      </section>
      <section className="trial-card"><h2>{t("التسويات وقيودها","Adjustments and journals")}</h2>
        {!statement.finalized&&<FinanceForm {...{t,busy}} button={t("إعداد مسودة تسوية","Draft adjustment")} onSave={data=>dispatch({
          type:"bank-adjustment",statementId:statement.id,rowId:formText(data,"row"),kind:formText(data,"kind") as AdjustmentKind,
          accountId:formText(data,"counter"),counterparty:formText(data,"counterparty"),
        },openJournal)}>
          <label>{t("حركة البنك","Bank transaction")}<select name="row" required><option value="">—</option><Options records={open.bank.map(row=>({id:row.id,name:row.reference+" · "+money(row.minor)}))}/></select></label>
          <label>{t("سبب القيد","Adjustment reason")}<select name="kind">{kinds.map(([key,ar,en])=><option key={key} value={key}>{t(ar,en)}</option>)}</select></label>
          <AccountField accounts={accounts.filter(row=>row.id!==activeBank?.accountId)} name="counter" label={t("الحساب المقابل","Counter account")}/>
          <label>{t("الطرف المقابل أو مبرر الحساب الوسيط","Counterparty or suspense explanation")}<input name="counterparty" maxLength={120}/></label>
        </FinanceForm>}
        <FinanceTable headers={[t("السبب","Reason"),t("الطرف","Counterparty"),t("القيد","Journal")]}
          rows={adjustments.map(row=>[row.kind,row.counterparty,<JournalLink key={row.journalId} entryId={row.journalId} {...{state,t,openJournal}}/>])} empty={empty}/>
      </section>
      <section className="trial-card"><h2>{t("بيان التسوية البنكية","Bank reconciliation statement")}</h2>
        <p>{company.name} · {activeBank.label} · <bdi>{statement.from} / {statement.through} · EGP</bdi> · {t("بيانات افتراضية","Fictional data")}</p>
        <p>{t("علّم إيداعات الطريق والشيكات المعلقة من حركات الأستاذ. فروق التوقيت لا تنتج قيودًا جديدة.",
          "Mark deposits in transit and outstanding checks from the ledger. Timing differences do not create new journals.")}</p>
        {!statement.finalized&&open.ledger.map(row=><label key={row.id}><input type="checkbox" checked={availableTiming.includes(row.id)}
          onChange={()=>setTiming(values=>values.includes(row.id)?values.filter(id=>id!==row.id):[...values,row.id])}/>
          {row.reference} · {row.minor>0?t("إيداع بالطريق","Deposit in transit"):t("شيك معلق","Outstanding payment")} · {money(row.remaining)}</label>)}
        <FinanceMetrics rows={[[t("رصيد كشف البنك","Statement balance"),money(result.closing)],[t("رصيد الأستاذ","Ledger balance"),money(result.ledger)],
          [t("البنك بعد التسوية","Adjusted bank"),money(statement.finalized?.adjustedBank??result.adjustedBank)],
          [t("الأستاذ بعد التسوية","Adjusted ledger"),money(statement.finalized?.adjustedLedger??result.adjustedLedger)],
          [t("فرق التسوية","Reconciliation difference"),money(statement.finalized?.difference??result.difference)]]}/>
        <p>{statement.finalized? t("تسوية مكتملة","Reconciliation finalized")+" · "+statement.finalized.at :
          t("المبالغ المقترحة لا تدخل الأستاذ قبل الترحيل اليدوي.","Proposed amounts do not enter the ledger until manually posted.")}</p>
        {!statement.finalized&&<button disabled={busy||!!drafts.length||!!result.difference||!!result.unresolvedBank||!!result.unclassifiedLedger}
          onClick={()=>dispatch({type:"bank-finalize",statementId:statement.id,timing:availableTiming})}>{t("اعتماد التسوية","Finalize reconciliation")}</button>}
        <FinanceExport {...{t}} name="bank-reconciliation" headers={[t("البند","Item"),t("المبلغ","Amount")]} rows={
          [[t("البنك بعد التسوية","Adjusted bank"),money(statement.finalized?.adjustedBank??result.adjustedBank)],
            [t("الأستاذ بعد التسوية","Adjusted ledger"),money(statement.finalized?.adjustedLedger??result.adjustedLedger)],
            [t("الفرق","Difference"),money(statement.finalized?.difference??result.difference)]]}/>
      </section>
    </>}
  </>;
}
