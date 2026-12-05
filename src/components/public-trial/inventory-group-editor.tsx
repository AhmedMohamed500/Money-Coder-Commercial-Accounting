"use client";

import { useMemo, useState } from "react";
import { commercialBook, commercialEntry, createGroupDocument, journalEffects, postedCommercial } from "@/application/public-trial/commercial";
import type { CommercialAction } from "@/application/public-trial/commercial-types";
import { stockBalances, stockScale, type InventoryBook } from "@/application/public-trial/inventory";
import type { CountRow, GroupDocument, GroupPlan, InvoiceRow } from "@/application/public-trial/inventory-group";
import { decimal, type Trial } from "@/application/public-trial/ledger";
import type { CommercialDispatch } from "./commercial-workspace";
import { accountName } from "./guided-views";
import { localized, messages, type Translate } from "./labels";
import { readBridgeFile, spreadsheetTemplate } from "@/application/public-trial/spreadsheet";
import { activeLimits } from "@/application/public-trial/operation-limits";
import { ProductPicker } from "./trade-workspace";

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
  const [page, setPage] = useState(0);
  const [batchCodes, setBatchCodes] = useState("");
  const [chosenItems, setChosenItems] = useState<string[]>([]);
  const limit = activeLimits(book.limits);
  const pageSize = 20;
  const purchasing = mode === "purchase" || mode === "purchase-return";
  const returning = mode === "sales-credit" || mode === "purchase-return";
  const items = useMemo(() => book.items.filter(item => item.active), [book.items]);
  const itemsById = useMemo(() => new Map(items.map(item => [item.id, item])), [items]);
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
    const chosen = new Set(chosenItems);
    const selected = items.filter(item => item.kind === "stock" && (!category || item.category === category) &&
      (!chosen.size || chosen.has(item.id)));
    if (!warehouse || !selected.length || selected.length > limit.count) { setError("STOCK_FIELDS"); return; }
    const quantities = new Map(stockBalances(book).filter(row => row.warehouseId === warehouse).map(row => [row.itemId, row.quantity]));
    setCount({ capturedCount: book.events.length, rows: selected.map(item => ({ itemId: item.id, actual: "", expected: quantities.get(item.id) ?? 0,
      reason: "", unitPrice: decimal(item.purchaseMinor) })) });
    setPage(0);
    clear();
  }
  function addCodes() {
    const codes = [...new Set(batchCodes.split(/[\s,;]+/).map(code => code.trim().toLowerCase()).filter(Boolean))];
    const selected = codes.map(code => items.find(item => [item.code, item.barcode, item.sku].some(value => value.toLowerCase() === code)));
    const activeRows = rows.filter(row => row.itemId);
    if (!codes.length || selected.some(item => !item) || activeRows.length + selected.length > limit.invoice) { setError("STOCK_FIELDS"); return; }
    setRows([...activeRows, ...selected.map(item => ({ ...blank(), itemId: item!.id,
      unitPrice: decimal(mode === "sale" ? item!.salesMinor : item!.purchaseMinor), warehouseId: item!.kind === "stock" && warehouses.length === 1 ? warehouses[0].id : undefined }))]);
    setBatchCodes(""); clear();
  }
  function paging(total: number) {
    return total > pageSize && <div className="trial-actions inventory-group-lines">
      <button type="button" className="trial-secondary" disabled={!page} onClick={() => setPage(page - 1)}>{t("السابق", "Previous")}</button>
      <bdi>{page + 1} / {Math.ceil(total / pageSize)}</bdi>
      <button type="button" className="trial-secondary" disabled={(page + 1) * pageSize >= total}
        onClick={() => setPage(page + 1)}>{t("التالي", "Next")}</button>
    </div>;
  }
  async function readCounts(file?: File) {
    setImported(false);
    clear();
    if (!file || !count) return;
    try {
      const result = await readBridgeFile(file);
      const columns = ["itemCode", "actual", "reason"].map(name => result.headers.findIndex(header => header.trim() === name));
      if (columns.some(column => column < 0)) throw new Error();
      const inputs = new Map(result.rows.map(row => [row[columns[0]]?.trim().toUpperCase(), { actual: row[columns[1]] ?? "", reason: row[columns[2]] ?? "" }]));
      const captured = new Set(count.rows.map(entry => itemsById.get(entry.itemId)?.code));
      if (inputs.size !== result.rows.length || [...inputs.keys()].some(code => !code || !captured.has(code))) throw new Error();
      setCount(current => current === count ? { ...count, rows: count.rows.map(entry => {
        const code = itemsById.get(entry.itemId)?.code;
        const received = code ? inputs.get(code) : undefined;
        return received ? { ...entry, ...received } : entry;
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
        <label>{t("المستند", "Group operation")}<select name="groupKind" value={mode} onChange={event => { setMode(event.target.value as Kind); setOriginal(""); setReturns({}); setCount(undefined); setPage(0); }}>
        {(Object.keys(titles) as Kind[]).map(kind => <option key={kind} value={kind}>{localized(t, titles[kind])}</option>)}</select></label>
      <label>{t("المرجع", "Group reference")}<input name="reference" required maxLength={36}/></label>
      <label>{t("التاريخ", "Group date")}<input type="date" name="date" required defaultValue={companyDate}/></label>
      {mode === "count" ? <>
        <label>{t("المستودع", "Count warehouse")}<select name="countWarehouse" value={warehouse} required onChange={event => { setWarehouse(event.target.value); setCount(undefined); }}>
          <option value="">{t("اختر مستودعًا", "Choose a warehouse")}</option>{warehouses.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>{t("الفئة", "Count category")}<select value={category} onChange={event => { setCategory(event.target.value); setCount(undefined); }}>
          <option value="">{t("كل الأصناف", "All items")}</option>{categoryOptions.map(name => <option key={name}>{name}</option>)}</select></label>
        <ProductPicker name="countPick" t={t} items={items.filter(item => item.kind === "stock" && !chosenItems.includes(item.id))}
          selected="" required={false} select={id => { if (id) { setChosenItems([...chosenItems, id]); setCount(undefined); } }}/>
        {chosenItems.length > 0 && <button className="trial-secondary" type="button" onClick={() => { setChosenItems([]); setCount(undefined); }}>
          {t("مسح الاختيار", "Clear selected items")} · {chosenItems.length}</button>}
        <button type="button" className="trial-secondary" disabled={!warehouse} onClick={capture}>{t("التقاط الكميات المتوقعة", "Capture expected stock")}</button>
        {count && <>
          <button type="button" className="trial-secondary" onClick={downloadCount}>{t("تنزيل قالب نتيجة الجرد", "Download count results template")}</button>
          <button type="button" className="trial-secondary" onClick={printCount}>{t("طباعة ورقة الجرد", "Print count sheet")}</button>
          <label>{t("استيراد نتيجة CSV أو Excel", "Import CSV or Excel count results")}<input type="file" accept=".csv,.xlsx" onChange={event => void readCounts(event.target.files?.[0])}/></label>
          {imported && <p role="status">{t("تحديث حقول العد. راجعها قبل الحفظ.", "Count fields populated. Review them before saving.")}</p>}
          <fieldset className="inventory-group-lines inventory-count-print"><legend>{t("ورقة الجرد", "Count sheet")}</legend>
          <p>{warehouses.find(row => row.id === warehouse)?.name}</p>
          <p>{t("العناصر المعدودة", "Counted items")} {count.rows.filter(row => row.actual !== "").length} / {count.rows.length}</p>
          {count.rows.slice(page * pageSize, (page + 1) * pageSize).map((row, relative) => {
            const index = page * pageSize + relative;
            return <fieldset key={row.itemId} className="trial-fields inventory-group-row"><legend>{itemsById.get(row.itemId)?.name}</legend>
            <p><bdi>{itemsById.get(row.itemId)?.code}</bdi> · {t("المتوقع", "Expected")} <bdi>{row.expected / stockScale}</bdi> · {row.actual === "" ? t("لم يتم العد", "Count missing") : t("تم إدخال العد", "Count entered")}</p>
            {([["actual", "العد الفعلي", "Actual quantity"], ["reason", "سبب الفرق أو تأكيد عدم وجود فرق", "Reason or confirmation"], ["unitPrice", "تكلفة وحدة لزيادة على رصيد فارغ", "Unit cost for a new balance"]] as const).map(([key, ar, en]) =>
              <label key={key}>{t(ar, en)}<input value={row[key] ?? ""} required={key !== "unitPrice"} onChange={event => setCount({
                ...count, rows: count.rows.map((item, pos) => pos === index ? { ...item, [key]: event.target.value } : item),
              })}/></label>)}
          </fieldset>;})}
          {count.rows.length > pageSize && <table className="inventory-count-paper"><thead><tr>
            <th>{t("الكود", "Code")}</th><th>{t("متوقع", "Expected")}</th><th>{t("فعلي", "Actual")}</th><th>{t("سبب", "Reason")}</th>
          </tr></thead><tbody>{count.rows.map(row => <tr key={row.itemId}><td>{itemsById.get(row.itemId)?.code}</td>
            <td>{row.expected / stockScale}</td><td>{row.actual}</td><td>{row.reason}</td></tr>)}</tbody></table>}
        </fieldset></>}
        {count && paging(count.rows.length)}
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
        <label>{t("إضافة أكواد متعددة", "Bulk add codes or barcodes")}<input value={batchCodes} onChange={event => setBatchCodes(event.target.value)}/></label>
        <button className="trial-secondary" type="button" onClick={addCodes}>{t("إضافة الأكواد", "Add codes")}</button>
        <fieldset className="inventory-group-lines"><legend>{t("بنود الفاتورة", "Invoice lines")}</legend>
          {rows.slice(page * pageSize, (page + 1) * pageSize).map((row, relative) => {
            const index = page * pageSize + relative;
            const item = items.find(item => item.id === row.itemId);
            return <fieldset className="trial-fields inventory-group-row" key={index} data-group-line={index + 1}><legend>{t("البند", "Line")} {index + 1}</legend>
              <ProductPicker name="itemId" t={t} items={items} selected={row.itemId} select={id => {
                const selected = items.find(item => item.id === id);
                line(index, { itemId: id, warehouseId: undefined, alternate: false,
                  unitPrice: selected ? decimal(mode === "sale" ? selected.salesMinor : selected.purchaseMinor) : "" });
              }}/>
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
          {paging(rows.length)}
          <button type="button" className="trial-secondary" disabled={rows.length >= limit.invoice} onClick={() => { setRows([...rows, blank()]); setPage(Math.floor(rows.length / pageSize)); clear(); }}>{t("إضافة بند", "Add line")}</button>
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
