"use client";

import { useRef, useState } from "react";
import { applyBridge, reviewBridge, templates, type BridgeImport, type BridgeTemplate } from "@/application/public-trial/excel-bridge";
import { decimal, type Trial } from "@/application/public-trial/ledger";
import { csvTemplate, readBridgeFile, spreadsheetTemplate } from "@/application/public-trial/spreadsheet";
import { intelligence } from "@/application/public-trial/v7-book";
import { applyPlanningImport, isPlanning, planningTemplates, reviewPlanningImport, type PlanningBatch, type PlanningTemplate } from "@/application/public-trial/v7-import";
import type { Apply } from "./guided-views";
import { localized, messages, type Translate } from "./labels";

const labels = {
  accounts: ["دليل الحسابات", "Chart of accounts"], customers: ["العملاء", "Customers"], suppliers: ["الموردون", "Suppliers"],
  products: ["الأصناف", "Products"], warehouses: ["المستودعات", "Warehouses"], "opening-stock": ["مخزون افتتاحي", "Opening stock"],
  "customer-opening": ["أرصدة العملاء الافتتاحية", "Customer opening balances"], "supplier-opening": ["أرصدة الموردين الافتتاحية", "Supplier opening balances"],
  "opening-trial": ["ميزان افتتاحي", "Opening trial balance"], "historical-journals": ["قيود تاريخية", "Historical journals"],
  "v6-assets": ["سجل الأصول والأرصدة الافتتاحية", "Fixed assets and opening amounts"],
  "v6-branches": ["الفروع", "Branches"], "v6-centers": ["مراكز التكلفة", "Cost centers"],
  "v6-allocations": ["التوزيعات التحليلية", "Analytical allocations"], "v6-bank-statements": ["كشوف البنك الاصطناعية", "Synthetic bank statements"],
  "v7-budget": ["بنود الموازنة", "Budget lines"], "v7-adjustments": ["جداول التسويات", "Adjustment schedules"],
  "v7-cash-mapping": ["تصنيف التدفقات النقدية", "Cash-flow classifications"],
  "v71-provisions": ["مسودات المخصصات", "Provision drafts"],
  "v71-reversals": ["جدولة عكس الاستحقاقات", "Accrual reversal schedules"],
} as const;
type Template = BridgeTemplate | PlanningTemplate;
type Batch = BridgeImport | PlanningBatch;
type Loaded = Awaited<ReturnType<typeof readBridgeFile>>;
type Reviewed = Pick<ReturnType<typeof reviewBridge>, "errors" | "count" | "drafts" | "debit" | "credit"> & { batch: Batch };
const planningBatch = (batch: Batch): batch is PlanningBatch => isPlanning(batch.template);
const save = (blob: Blob, name: string) => {
  const href = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
};
export function ExcelBridge({ state, apply, busy, t, remote }: { state: Trial; apply?: Apply; busy: boolean; t: Translate;
  remote?: { advanced?:boolean; preview(batch: BridgeImport): Promise<Omit<Reviewed, "batch">>; stage(batch: BridgeImport): Promise<void> } }) {
  const [template, setTemplate] = useState<Template>("accounts");
  const [data, setData] = useState<Loaded>();
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [review, setReview] = useState<Reviewed>();
  const [approved, setApproved] = useState(false);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [staged, setStaged] = useState(false);
  const pending = useRef(0);
  const columns = [...(isPlanning(template) ? planningTemplates[template] : templates[template])];
  const history = [...(state.bridge?.[state.companyId] ?? []), ...(intelligence(state).imports ?? [])].sort((a, b) => a.at.localeCompare(b.at));
  function reset() { setData(undefined); setMapping({}); setReview(undefined); setApproved(false); setError(""); }
  function download(xlsx: boolean) {
    const name = "money-coder-" + template;
    if (xlsx) save(new Blob([Uint8Array.from(spreadsheetTemplate(columns, "Money Coder Import"))], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }), name + ".xlsx");
    else save(new Blob([csvTemplate(columns)], { type: "text/csv;charset=utf-8" }), name + ".csv");
  }
  async function open(file: File | undefined) {
    const key = ++pending.current;
    reset();
    if (!file) return;
    try {
      const loaded = await readBridgeFile(file);
      if (pending.current !== key) return;
      setData(loaded);
      setMapping(Object.fromEntries(columns.map(column => [column, loaded.headers.findIndex(key => key.trim().toLowerCase() === column.toLowerCase())])));
    } catch { if (pending.current === key) setError("BRIDGE_FILE"); }
  }
  async function validate() {
    if (!data) return;
    setApproved(false); setReview(undefined); setError("");
    try {
      const chosen = columns.map(column => mapping[column] ?? -1);
      if (chosen.some(index => index < 0) || new Set(chosen).size !== columns.length) throw new Error("BRIDGE_MAPPING");
      const batch: Batch = { template, fingerprint: data.fingerprint, records: data.rows.map(row => Object.fromEntries(columns.map(column => [column, row[mapping[column]] ?? ""]))) };
      setWorking(true);
      const result = planningBatch(batch) ? reviewPlanningImport(state, batch) : remote ? await remote.preview(batch) : reviewBridge(state, batch);
      setReview({ ...result, batch });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "BRIDGE_FILE"); }
    finally { setWorking(false); }
  }
  async function saveBatch(batch: Batch) {
    if (!remote && apply) { await apply(next => planningBatch(batch) ? applyPlanningImport(next, batch) : applyBridge(next, batch), reset); return; }
    if (planningBatch(batch)) return;
    if (!remote) return;
    setWorking(true); setStaged(false); setError("");
    try { await remote.stage(batch); reset(); setStaged(true); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "BRIDGE_FILE"); }
    finally { setWorking(false); }
  }
  return <div className="v5-inventory">
    <section className="trial-card"><h2>{t("مركز ترحيل Excel", "Excel Bridge")}</h2>
      <p className="inventory-guide">{remote ? t("استخدم ملفًا افتراضيًا فقط. يُقرأ الملف محليًا وتُرسل السطور المُعيّنة للمراجعة قبل الالتزام.",
        "Use fictional data only. The file is read locally and mapped rows are staged for independent review before commit.") :
        t("استخدم ملفات تدريب افتراضية. القراءة والمعاينة تتمان على جهازك. القيود والأرصدة المالية تُحفظ كمسودات للمتابعة.", "Use fictional training files. Reading and validation happen on this device. Financial entries are saved as drafts for review.")}</p>
      <div className="trial-fields">
        <label>{t("نوع الترحيل", "Import template")}<select name="bridgeTemplate" value={template} onChange={event => {
          pending.current++; reset(); setTemplate(event.target.value as Template);
        }}>{(Object.keys(labels) as Template[]).filter(key=>!remote||!isPlanning(key)&&(remote.advanced||!key.startsWith("v6-")))
          .map(key => <option value={key} key={key}>{localized(t, labels[key])}</option>)}</select></label>
        <button className="trial-secondary" type="button" onClick={() => download(false)}>{t("تنزيل قالب CSV", "Download CSV template")}</button>
        <button className="trial-secondary" type="button" onClick={() => download(true)}>{t("تنزيل قالب Excel", "Download Excel template")}</button>
        <label>{t("ملف افتراضي", "Fictional file")}<input key={template} type="file" name="bridgeFile" accept=".xlsx,.csv"
          onChange={event => void open(event.target.files?.[0])}/></label>
      </div>
      {template === "v71-provisions" && <p>{t("اكتب YES في أعمدة الحدث السابق والترجيح والقياس. نوع الالتزام legal أو constructive. الحفظ ينشئ مسودة قيد.",
        "Enter YES for PastEvent, Probable and Reliable. Obligation is legal or constructive. The import creates journal drafts.")}</p>}
      {error && <p role="alert">{messages[error] ? localized(t, messages[error]) : t("تعذرت قراءة الملف أو التحقق منه.", "The file could not be read or validated.")}</p>}
      {staged && <p role="status">{t("الدفعة في انتظار اعتماد مستقل.", "Batch staged for independent approval.")}</p>}
    </section>
    {data && <section className="trial-card"><h3>{t("معاينة وربط الأعمدة", "Preview and map columns")}</h3>
      <p>{t("عدد الصفوف", "Rows")} {data.rows.length} · <bdi title={data.fingerprint}>{data.fingerprint.slice(0, 12)}</bdi></p>
      <div className="trial-fields">{columns.map(column => <label key={column}><bdi>{column}</bdi><select value={mapping[column] ?? -1} onChange={event => {
        setMapping({ ...mapping, [column]: Number(event.target.value) }); setReview(undefined); setApproved(false);
      }}><option value={-1}>{t("اختر عمودًا", "Choose a column")}</option>{data.headers.map((name, index) => <option key={index} value={index}>{name}</option>)}</select></label>)}</div>
      <div className="trial-table inventory-table" tabIndex={0} role="region" aria-label={t("أول 8 صفوف", "First 8 rows")}>
        <table><thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
          <tbody>{data.rows.slice(0, 8).map((row, index) => <tr key={index}>{columns.map(column => <td key={column}>{row[mapping[column]] || "—"}</td>)}</tr>)}</tbody></table>
      </div>
      <button type="button" disabled={working || busy} onClick={() => void validate()}>{working ? t("جارٍ التحقق", "Validating") : t("تحقق دون حفظ", "Validate without saving")}</button>
    </section>}
    {review && <section className="trial-card"><h3>{t("نتيجة التحقق والمطابقة", "Validation and reconciliation")}</h3>
      <p>{t("صفوف", "Rows")} {review.count} · {t("مسودات", "Drafts")} {review.drafts} · {t("مدين", "Debit")} <bdi>{decimal(review.debit)}</bdi>
        {" · "}{t("دائن", "Credit")} <bdi>{decimal(review.credit)} EGP</bdi></p>
      {review.errors.length ? <ol>{review.errors.map(issue => <li key={issue.row + issue.code}>{t("الصف", "Row")} {issue.row} ·
        {" "}{messages[issue.code] ? localized(t, messages[issue.code]) : issue.code}</li>)}</ol> : <>
        <p>{remote ? t("الدفعة صالحة للتقديم إلى المراجع.", "The batch is ready for independent review.") :
          t("الدفعة اجتازت التحقق. لو وافقت، تُحفظ الدفعة كاملة للشركة المختارة.", "Validation passed. Approve to save the entire batch to the selected company.")}</p>
        <label className="inventory-check"><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)}/>
          {remote ? t("راجعت الصفوف الافتراضية وأريد تقديمها للمراجعة", "I checked the fictional rows and want to submit them for review") :
            t("راجعت البيانات وأوافق على الحفظ التجريبي", "I reviewed the fictional batch and approve saving it")}</label>
        <button type="button" disabled={busy || working || !approved} onClick={() => void saveBatch(review.batch)}>
          {remote ? t("تقديم الدفعة للمراجعة", "Stage batch for review") : t("حفظ دفعة الترحيل", "Save import batch")}</button>
      </>}
    </section>}
    {!remote && <section className="trial-card"><h3>{t("سجل دفعات الشركة", "Company import history")}</h3>
      {history.length ? <ul className="trial-list">{history.map(row => <li key={row.template+row.fingerprint}><span>{localized(t, labels[row.template])} · {row.count}</span>
        <bdi>{row.at.slice(0, 10)} · {row.fingerprint.slice(0, 12)}</bdi></li>)}</ul> : <p>{t("لا توجد دفعات محفوظة.", "No saved batches.")}</p>}
    </section>}
  </div>;
}
