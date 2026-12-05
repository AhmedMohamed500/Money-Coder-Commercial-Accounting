"use client";

import { useState } from "react";
import { commercialBook, commercialEntry, createGroupDocument, journalEffects, postedCommercial } from "@/application/public-trial/commercial";
import type { CommercialAction } from "@/application/public-trial/commercial-types";
import { stockBalances, stockScale, type InventoryBook } from "@/application/public-trial/inventory";
import type { CountRow, GroupDocument, GroupPlan, InvoiceRow } from "@/application/public-trial/inventory-group";
import { decimal, type Trial } from "@/application/public-trial/ledger";
import type { CommercialDispatch } from "./commercial-workspace";
import { accountName } from "./guided-views";
import { localized, messages, type Translate } from "./labels";
import { readBridgeFile, spreadsheetTemplate } from "@/application/public-trial/spreadsheet";

type Kind = GroupDocument["kind"];
const titles = {
  purchase: ["فاتورة شراء متعددة البنود", "Multi-line purchase"],
  sale: ["فاتورة بيع متعددة البنود", "Multi-line sale"],
  "sales-credit": ["مرتجع بيع حسب البند", "Line-based sales return"],
  "purchase-return": ["مرتجع شراء حسب البند", "Line-based purchase return"],
  count: ["جرد مجموعة أصناف", "Group stock count"],
} as const;
const blank = (): InvoiceRow => ({ itemId: "", quantity: "1", unitPrice: "", discount: "0", recoverable: true });

export function GroupEditor({ state, book, busy, t, dispatch, allowDraft, date, selectSaved }: {
  state: Trial; book: InventoryBook; busy: boolean; t: Translate; dispatch: CommercialDispatch; allowDraft: boolean; date: string;
  selectSaved(id: string): void;
}) {
  const commercial = commercialBook(state)!;
  const [mode, setMode] = useState<Kind>("purchase");
  const [rows, setRows] = useState<InvoiceRow[]>([blank()]);
  const [originalId, setOriginal] = useState("");
  const [returns, setReturns] = useState<Record<number, string>>({});
  const [warehouse, setWarehouse] = useState("");
  const [category, setCategory] = useState("");
  const [count, setCount] = useState<{ capturedCount: number; rows: CountRow[] }>();
  const [preview, setPreview] = useState<{ group: GroupPlan; journal: ReturnType<typeof journalEffects> }>();
  const [error, setError] = useState("");
  const [imported, setImported] = useState(false);
  const purchasing = mode === "purchase" || mode === "purchase-return";
  const returning = mode === "sales-credit" || mode === "purchase-return";
  const items = book.items.filter(item => item.active);
  const warehouses = book.warehouses.filter(item => item.active);
  const parties = commercial.parties.filter(row => row.kind === (purchasing ? "supplier" : "customer"));
  const originals = postedCommercial(state).filter(row => row.group && row.kind === (purchasing ? "purchase" : "sale"));
  const original = originals.find(row => row.id === originalId);
  const categoryOptions = [...new Set(items.filter(row => row.kind === "stock").map(row => row.category).filter(Boolean))];
  const companyDate = date;
  function clear() { setPreview(undefined); setError(""); }
  function line(index: number, change: Partial<InvoiceRow>) {
    setRows(current => current.map((row, position) => position === index ? { ...row, ...change } : row));
  }
  function capture() {
    const selected = items.filter(item => item.kind === "stock" && (!category || item.category === category));
    if (!warehouse || !selected.length || selected.length > 12) { setError("STOCK_FIELDS"); return; }
    const quantities = stockBalances(book).filter(row => row.warehouseId === warehouse);
    setCount({ capturedCount: book.events.length, rows: selected.map(item => ({ itemId: item.id, actual: "", expected: quantities.find(row => row.itemId === item.id)?.quantity ?? 0,
      reason: "", unitPrice: decimal(item.purchaseMinor) })) });
    clear();
  }
  async function readCounts(file?: File) {
    setImported(false);
    clear();
    if (!file || !count) return;
    try {
      const result = await readBridgeFile(file);
      const columns = ["itemCode", "actual", "reason"].map(name => result.headers.findIndex(header => header.trim() === name));
      if (columns.some(column => column < 0)) throw new Error();
      const inputs = result.rows.map(row => ({ code: row[columns[0]]?.trim().toUpperCase(), actual: row[columns[1]] ?? "", reason: row[columns[2]] ?? "" }));
      const codes = new Set(inputs.map(row => row.code));
      if (codes.size !== inputs.length || inputs.some(row => !count.rows.some(entry => items.find(item => item.id === entry.itemId)?.code === row.code))) throw new Error();
      setCount(current => current === count ? { ...count, rows: count.rows.map(entry => {
        const received = inputs.find(row => row.code === items.find(item => item.id === entry.itemId)?.code);
        return received ? { ...entry, actual: received.actual, reason: received.reason } : entry;
      }) } : current);
      setImported(true);
    } catch { setError("BRIDGE_FILE"); }
  }
  function downloadCount() {
    const data = Uint8Array.from(spreadsheetTemplate(["itemCode", "actual", "reason"], "Money Coder Count"));
    const href = URL.createObjectURL(new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    Object.assign(document.createElement("a"), { href, download: "money-coder-count.xlsx" }).click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  function printCount() {
    document.body.dataset.countPrint = "true";
    try { window.print(); } finally { delete document.body.dataset.countPrint; }
  }
  function submit(data: FormData, preflight: boolean) {
    clear();
    try {
      const get = (key: string) => String(data.get(key) ?? "");
      const recordedCount = count;
      let document: GroupDocument;
      if (mode === "count") {
        if (!recordedCount || recordedCount.rows.some(row => row.actual === "" || !row.reason.trim())) throw new Error("STOCK_FIELDS");
        document = { kind: "count", warehouseId: warehouse, ...recordedCount };
      } else if (mode === "sales-credit" || mode === "purchase-return") {
        document = { kind: mode, originalId, treasury: get("treasury") === "bank" ? "bank" : "cash",
          rows: Object.entries(returns).filter(([, quantity]) => quantity.trim() && Number(quantity) !== 0).map(([position, quantity]) => ({ position: Number(position), quantity })) };
      } else {
        document = { kind: mode, partyId: get("party"), dueDate: get("dueDate"), discount: get("discount"), rows };
      }
      const command: Extract<CommercialAction, { action: "stock-group" }> = { action: "stock-group", date: get("date"), reference: get("reference"), document };
      if (!preflight) { dispatch(command, id => { clear(); selectSaved(id); }); return; }
      const dryRun = structuredClone(state);
      const id = createGroupDocument(dryRun, command);
      const doc = commercialBook(dryRun)?.documents.find(row => row.id === id);
      const group = doc?.group ?? dryRun.inventory?.[state.companyId].orders.find(row => row.id === id)?.group;
      if (group) setPreview({ group, journal: doc ? commercialEntry(dryRun, doc)!.lines : [] });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "STOCK_FIELDS"); }
  }
  return <section className="trial-card inventory-group-editor">
    <h3>{t("فواتير وجرد متعدد البنود", "Multi-line invoices and stock counts")}</h3>
    <p className="inventory-guide">{t("جهّز البنود وراجع أثرها معًا. الترحيل يلتزم بالكمية والتكلفة وصلاحية الفترة لكل بند.", "Prepare and preview the lines together. Posting rechecks every quantity, cost, and accounting period.")}</p>
    <form className="trial-fields" onChange={clear} onSubmit={event => {
      event.preventDefault();
      const clicked = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
      submit(new FormData(event.currentTarget), clicked?.value !== "save");
    }}>
      <label>{t("المستند", "Group operation")}<select name="groupKind" value={mode} onChange={event => { setMode(event.target.value as Kind); setOriginal(""); setReturns({}); setCount(undefined); }}>
        {(Object.keys(titles) as Kind[]).map(kind => <option key={kind} value={kind}>{localized(t, titles[kind])}</option>)}</select></label>
      <label>{t("المرجع", "Group reference")}<input name="reference" required maxLength={36}/></label>
      <label>{t("التاريخ", "Group date")}<input type="date" name="date" required defaultValue={companyDate}/></label>
      {mode === "count" ? <>
        <label>{t("المستودع", "Count warehouse")}<select name="countWarehouse" value={warehouse} required onChange={event => { setWarehouse(event.target.value); setCount(undefined); }}>
          <option value="">{t("اختر مستودعًا", "Choose a warehouse")}</option>{warehouses.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>{t("الفئة", "Count category")}<select value={category} onChange={event => { setCategory(event.target.value); setCount(undefined); }}>
          <option value="">{t("كل الأصناف", "All items")}</option>{categoryOptions.map(name => <option key={name}>{name}</option>)}</select></label>
        <button type="button" className="trial-secondary" disabled={!warehouse} onClick={capture}>{t("التقاط الكميات المتوقعة", "Capture expected stock")}</button>
        {count && <>
          <button type="button" className="trial-secondary" onClick={downloadCount}>{t("تنزيل قالب نتيجة الجرد", "Download count results template")}</button>
          <button type="button" className="trial-secondary" onClick={printCount}>{t("طباعة ورقة الجرد", "Print count sheet")}</button>
          <label>{t("استيراد نتيجة CSV أو Excel", "Import CSV or Excel count results")}<input type="file" accept=".csv,.xlsx" onChange={event => void readCounts(event.target.files?.[0])}/></label>
          {imported && <p role="status">{t("تحديث حقول العد. راجعها قبل الحفظ.", "Count fields populated. Review them before saving.")}</p>}
          <fieldset className="inventory-group-lines inventory-count-print"><legend>{t("ورقة الجرد", "Count sheet")}</legend>
          <p>{warehouses.find(row => row.id === warehouse)?.name}</p>
          {count.rows.map((row, index) => <fieldset key={row.itemId} className="trial-fields inventory-group-row"><legend>{items.find(item => item.id === row.itemId)?.name}</legend>
            <p><bdi>{items.find(item => item.id === row.itemId)?.code}</bdi> · {t("المتوقع", "Expected")} <bdi>{row.expected / stockScale}</bdi> · {row.actual === "" ? t("لم يتم العد", "Count missing") : t("تم إدخال العد", "Count entered")}</p>
            {([["actual", "العد الفعلي", "Actual quantity"], ["reason", "سبب الفرق أو تأكيد عدم وجود فرق", "Reason or confirmation"], ["unitPrice", "تكلفة وحدة لزيادة على رصيد فارغ", "Unit cost for a new balance"]] as const).map(([key, ar, en]) =>
              <label key={key}>{t(ar, en)}<input value={row[key] ?? ""} required={key !== "unitPrice"} onChange={event => setCount({
                ...count, rows: count.rows.map((item, pos) => pos === index ? { ...item, [key]: event.target.value } : item),
              })}/></label>)}
          </fieldset>)}
        </fieldset></>}
      </> : returning ? <>
        <label>{t("الفاتورة الأصلية", "Group original invoice")}<select value={originalId} onChange={event => { setOriginal(event.target.value); setReturns({}); }} required>
          <option value="">{t("اختر فاتورة", "Choose an invoice")}</option>{originals.map(row => <option value={row.id} key={row.id}>{row.reference}</option>)}</select></label>
        <label>{t("رد المتبقي", "Refund remaining balance")}<select name="treasury"><option value="cash">{t("صندوق", "Cash")}</option><option value="bank">{t("بنك", "Bank")}</option></select></label>
        {original?.group?.rows.map((row, index) => <label key={index}>{row.label} · <bdi>{row.quantity / stockScale} {row.unit}</bdi>
          <input aria-label={t("كمية مرتجعة", "Return quantity") + " " + (index + 1)} value={returns[index] ?? ""}
            onChange={event => setReturns({ ...returns, [index]: event.target.value })}/></label>)}
      </> : <>
        <label>{t("الطرف", "Group counterparty")}<select name="party" required><option value="">{t("اختر طرفًا", "Choose a party")}</option>
          {parties.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>{t("الاستحقاق", "Group due date")}<input name="dueDate" type="date"/></label>
        <label>{t("خصم الفاتورة", "Invoice discount")}<input name="discount" inputMode="decimal" defaultValue="0"/></label>
        <fieldset className="inventory-group-lines"><legend>{t("بنود الفاتورة", "Invoice lines")}</legend>
          {rows.map((row, index) => {
            const item = items.find(item => item.id === row.itemId);
            return <fieldset className="trial-fields inventory-group-row" key={index} data-group-line={index + 1}><legend>{t("البند", "Line")} {index + 1}</legend>
              <label>{t("الصنف أو الخدمة", "Item or service")}<select name="itemId" required value={row.itemId} onChange={event => {
                const selected = items.find(item => item.id === event.target.value);
                line(index, { itemId: event.target.value, warehouseId: undefined, alternate: false,
                  unitPrice: selected ? decimal(mode === "sale" ? selected.salesMinor : selected.purchaseMinor) : "" });
              }}><option value="">{t("اختر صنفًا", "Choose an item")}</option>
                {items.map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
              {item?.kind === "stock" && <label>{t("المستودع", "Line warehouse")}<select name="warehouseId" required value={row.warehouseId ?? ""} onChange={event => line(index, { warehouseId: event.target.value || undefined })}>
                <option value="">{t("اختر مستودعًا", "Choose a warehouse")}</option>{warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
              {item?.alternateUnit && <label>{t("الوحدة", "Unit")}<select value={row.alternate ? "alternate" : "base"} onChange={event => line(index, { alternate: event.target.value === "alternate" })}>
                <option value="base">{item.unit}</option><option value="alternate">{item.alternateUnit}</option></select></label>}
              {([["quantity", "الكمية", "Line quantity"], ["unitPrice", "سعر الوحدة", "Line unit price"], ["discount", "الخصم", "Line discount"]] as const).map(([key, ar, en]) =>
                <label key={key}>{t(ar, en)}<input name={key} value={row[key]} inputMode="decimal" onChange={event => line(index, { [key]: event.target.value })} required={key !== "discount"}/></label>)}
              {mode === "purchase" && <label className="inventory-check"><input type="checkbox" checked={row.recoverable !== false} onChange={event => line(index, { recoverable: event.target.checked })}/>
                {t("ضريبة قابلة للاسترداد", "Recoverable input tax")}</label>}
              {rows.length > 1 && <button type="button" className="trial-secondary" onClick={() => { setRows(rows.filter((_, pos) => pos !== index)); clear(); }}>
                {t("حذف البند", "Remove line")}</button>}
            </fieldset>;
          })}
          <button type="button" className="trial-secondary" disabled={rows.length >= 12} onClick={() => { setRows([...rows, blank()]); clear(); }}>{t("إضافة بند", "Add line")}</button>
        </fieldset>
      </>}
      <button type="submit" value="preview" className="trial-secondary">{t("معاينة كل البنود", "Preview all lines")}</button>
      <button type="submit" value="save" disabled={busy || !allowDraft}>{t("حفظ للمراجعة", "Save for review")}</button>
    </form>
    {error && <p role="alert">{messages[error] ? localized(t, messages[error]) : t("أكمل بيانات المستند والبنود.", "Complete the document and its lines.")}</p>}
    {preview && <div className="inventory-detail" role="status">
      <h4>{t("الأثر قبل الترحيل", "Impact before posting")}</h4>
      <p>{t("الصافي", "Net")} <bdi>{decimal(preview.group.net)}</bdi> · {t("الضريبة", "Tax")} <bdi>{decimal(preview.group.tax)}</bdi> · {t("التكلفة", "Cost")} <bdi>{decimal(preview.group.cost)} EGP</bdi></p>
      <ul>{preview.group.rows.map((row, index) => <li key={index}>{row.label} · <bdi>{row.quantity / stockScale} {row.unit}</bdi>
        {row.event?.plan.movements.map(move => <span key={move.warehouseId}>{warehouses.find(warehouse => warehouse.id === move.warehouseId)?.name}
          {" · "}<bdi>{move.quantity / stockScale} · {decimal(move.value)} EGP</bdi></span>)}</li>)}</ul>
      <ul>{preview.journal.map(row => <li key={row.accountId}>{accountName(state.accounts.find(account => account.id === row.accountId))} ·
        {row.debitMinor ? t("مدين", "Debit") : t("دائن", "Credit")} <bdi>{decimal(row.debitMinor || row.creditMinor)} EGP</bdi></li>)}</ul>
    </div>}
  </section>;
}
