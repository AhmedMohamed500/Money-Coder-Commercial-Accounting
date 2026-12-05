"use client";

import { useState } from "react";
import { commercialBook, commercialEntry, createTradeDocument, journalEffects, postedCommercial } from "@/application/public-trial/commercial";
import type { TaxTreatment } from "@/application/public-trial/commercial-types";
import { inventoryBook, stockScale, type InventoryItem } from "@/application/public-trial/inventory";
import { decimal, type Trial } from "@/application/public-trial/ledger";
import { operationLimits } from "@/application/public-trial/operation-limits";
import { matchProgress, tradeProgress, type TradeInput, type TradeLineInput, type TradeSide } from "@/application/public-trial/trade-operations";
import { tradeControls } from "@/application/public-trial/trade-controls";
import type { CommercialDispatch } from "./commercial-workspace";
import { onForm, value } from "./editor";
import { localized, messages, statusNames, type Translate } from "./labels";

type Props = { state: Trial; busy: boolean; t: Translate; dispatch: CommercialDispatch; date: string;
  access?: { draft: boolean; review: boolean; control: boolean; authored: string[] } };
const blank = (): TradeLineInput => ({ itemId: "", warehouseId: "", quantity: "1", price: "" });
const stageLabels = {
  REQUEST: ["طلب شراء", "Purchase request"], QUOTATION: ["عرض بيع", "Sales quotation"],
  ORDER: ["أمر مؤكد", "Confirmed order"], CANCELLED: ["ملغى", "Cancelled"],
} as const;

export function ProductPicker({ items, selected, select, t, name, required = true }: { items: InventoryItem[]; selected: string; select(id: string): void; t: Translate; name: string; required?: boolean }) {
  const [term, setTerm] = useState("");
  const query = term.trim().toLowerCase();
  const found = (query ? items.filter(item => [item.name, item.code, item.sku, item.barcode].some(text => text.toLowerCase().includes(query))) : items).slice(0, 30);
  const current = items.find(item => item.id === selected);
  const choices = current && !found.some(item => item.id === selected) ? [current, ...found] : found;
  return <div className="trade-product-picker">
    <label>{t("بحث بالاسم أو الكود أو الباركود", "Search name, code or barcode")}
      <input type="search" inputMode="search" value={term} onChange={event => setTerm(event.target.value)} onKeyDown={event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        const exact = items.find(item => query && [item.code.toLowerCase(), item.barcode.toLowerCase(), item.sku.toLowerCase()].includes(query));
        if (exact) { select(exact.id); setTerm(""); }
      }}/></label>
    <label>{t("الصنف", "Product")}<select name={name} value={selected} onChange={event => select(event.target.value)} required={required}>
      <option value="">{t("اختر صنفًا", "Choose product")}</option>
      {choices.map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
    </select></label>
  </div>;
}

export function TradeWorkspace({ state, busy, t, dispatch, date, access }: Props) {
  const stock = inventoryBook(state)!;
  const book = commercialBook(state)!;
  const [side, setSide] = useState<TradeSide>("purchase");
  const [lines, setLines] = useState<TradeLineInput[]>([blank()]);
  const [selected, setSelected] = useState("");
  const [step, setStep] = useState("fulfill");
  const [entered, setEntered] = useState<Record<string, string>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [choice, setChoice] = useState("");
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const canDraft = !access || access.draft, control = !access || access.control;
  const current = stock.tradeOrders?.find(order => order.id === selected);
  const open = (id: string) => { setSelected(id); setEntered({}); setPrices({}); setStep("fulfill"); setChoice(""); setPreview(""); };
  const posted = postedCommercial(state);
  const candidates = posted.filter(row => row.operation?.input.orderId === selected && row.operation.input.kind === (current?.side === "purchase" ? "receipt" : "delivery"));
  const invoices = posted.filter(row => row.operation?.input.orderId === selected && row.operation.input.kind === (current?.side === "purchase" ? "supplier-invoice" : "customer-invoice"));
  const documents = book.documents.filter(row => row.operation?.input.orderId === selected);
  const controls = tradeControls(state, state.financialPeriods.filter(row => row.organizationId === state.companyId).at(-1)?.endsAt ?? date);
  const items = stock.items.filter(row => row.active && row.kind === "stock");
  const parties = book.parties.filter(row => row.kind === (side === "purchase" ? "supplier" : "customer"));
  const sourceInvoice = invoices.find(row => row.id === choice);
  const amountFor = (key: string) => entered[key]?.trim();
  const purchase = current?.side === "purchase";
  const remaining = current ? tradeProgress(current, candidates).map((quantity, index) => current.lines[index].quantity - quantity) : [];
  const hasRemaining = remaining.some(quantity => quantity > 0);
  const linesFulfilled = current && remaining.filter((quantity, index) => quantity < current.lines[index].quantity).length;
  const canSubmitTrade = Object.values(entered).some(quantity => quantity.trim());

  function changeLine(i: number, patch: Partial<TradeLineInput>) {
    setLines(rows => rows.map((row, pos) => pos === i ? { ...row, ...patch } : row));
  }
  function makeTrade(data: FormData, preflight: boolean) {
    if (!current) return;
    let input: TradeInput;
    if (step === "fulfill") input = { kind: purchase ? "receipt" : "delivery", orderId: current.id,
      lines: current.lines.flatMap((_, position) => amountFor(String(position)) ? [{ position, quantity: amountFor(String(position)) }] : []) };
    else if (step === "return") input = { kind: purchase ? "supplier-return" : "customer-return", orderId: current.id, invoiceId: choice,
      treasury: value(data, "treasury") === "bank" ? "bank" : "cash",
      deferRefund: data.has("deferRefund"),
      lines: (sourceInvoice?.operation?.rows ?? []).flatMap((_, position) => amountFor(String(position)) ? [{ position, quantity: amountFor(String(position)) }] : []) };
    else input = { kind: purchase ? "supplier-invoice" : "customer-invoice", orderId: current.id, recognition: value(data, "recognition"),
      lines: candidates.flatMap(doc => (doc.operation?.rows ?? []).flatMap((_, position) => {
        const key = doc.id + ":" + position, quantity = amountFor(key);
        const selectedTax = value(data, "tax");
        const tax: TaxTreatment = selectedTax === "inclusive" || selectedTax === "exclusive" ? selectedTax : "exempt";
        return quantity ? [{ fulfillmentId: doc.id, position, quantity, unitPrice: prices[key] || undefined, tax }] : [];
      })) };
    const command = { action: "trade-document", date: value(data, "date"), reference: value(data, "reference"), input } as const;
    setError(""); setPreview("");
    if (!preflight) { dispatch(command, () => { setEntered({}); setPrices({}); }); return; }
    try {
      const copy = structuredClone(state), id = createTradeDocument(copy, command);
      const draft = commercialBook(copy)!.documents.find(row => row.id === id)!;
      const entries = journalEffects(book, draft);
      setPreview(entries.map(line => {
        const account = state.accounts.find(row => row.id === line.accountId);
        return (account?.name ?? line.accountId) + " · " + t("مدين", "Debit") + " " + decimal(line.debitMinor) + " · " + t("دائن", "Credit") + " " + decimal(line.creditMinor);
      }).join("\n"));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "TRADE_FIELDS"); }
  }

  if (!stock.tradeAccounts) return <section className="trial-card"><h3>{t("الشراء والبيع بالتسليم المنفصل", "Purchasing and sales fulfillment")}</h3>
    <p>{t("فعّل حسابات البضاعة المستلمة غير المفوترة وتكلفة التسليم المعلقة لتبدأ.", "Set up goods-received-not-invoiced and delivered-cost clearing accounts.")}</p>
    <button type="button" disabled={busy || !control} onClick={() => dispatch({ action: "trade-setup" })}>{t("تفعيل أوامر التجارة", "Enable trade orders")}</button>
  </section>;
  return <>
    <section className="trial-card"><h3>{t("طلب شراء أو عرض بيع", "Purchase request or sales quotation")}</h3>
      <form className="trial-fields" onSubmit={event => onForm(event, form => dispatch({ action: "trade-order", side, date: value(form, "date"),
        reference: value(form, "reference"), partyId: value(form, "party"), lines }, open))}>
        <label>{t("المسار", "Trade side")}<select name="side" value={side} onChange={event => { setSide(event.target.value as TradeSide); setLines([blank()]); }}>
          <option value="purchase">{t("شراء", "Purchase")}</option><option value="sale">{t("بيع", "Sales")}</option></select></label>
        <label>{t("الطرف", "Trade party")}<select name="party" required><option value="">{t("اختر طرفًا", "Choose a party")}</option>
          {parties.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}</select></label>
        <label>{t("مرجع الطلب", "Order reference")}<input name="reference" required maxLength={36}/></label>
        <label>{t("تاريخ الطلب", "Order date")}<input name="date" type="date" required defaultValue={date}/></label>
        <fieldset className="inventory-group-lines"><legend>{t("بنود الأمر بوحدة الأساس", "Order lines in base units")}</legend>
          {lines.map((row, pos) => <fieldset key={pos} className="trial-fields inventory-group-row"><legend>{t("بند", "Line")} {pos + 1}</legend>
            <ProductPicker items={items} selected={row.itemId} t={t} name="tradeItem" select={id => {
              const item = items.find(row => row.id === id);
              changeLine(pos, { itemId: id, price: item ? decimal(side === "purchase" ? item.purchaseMinor : item.salesMinor) : "" });
            }}/>
            <label>{t("المستودع", "Trade warehouse")}<select value={row.warehouseId} onChange={event => changeLine(pos, { warehouseId: event.target.value })} required>
              <option value="">{t("اختر مستودعًا", "Choose a warehouse")}</option>
              {stock.warehouses.filter(row => row.active).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label>{t("الكمية", "Order quantity")}<input value={row.quantity} onChange={event => changeLine(pos, { quantity: event.target.value })} required/></label>
            <label>{t("السعر قبل الضريبة", "Unit price before tax")}<input value={row.price} onChange={event => changeLine(pos, { price: event.target.value })} required/></label>
            {lines.length > 1 && <button type="button" className="trial-secondary" onClick={() => setLines(lines.filter((_, index) => pos !== index))}>{t("حذف", "Remove")}</button>}
          </fieldset>)}
          <button type="button" className="trial-secondary" disabled={lines.length >= operationLimits.order} onClick={() => setLines([...lines, blank()])}>{t("إضافة بند للأمر", "Add order line")}</button>
        </fieldset>
        <button type="submit" disabled={busy || !canDraft}>{t("حفظ الطلب أو العرض", "Save request or quote")}</button>
      </form>
    </section>
    <section className="trial-card"><h3>{t("متابعة الأوامر والمطابقة", "Order progress and matching")}</h3>
      <label>{t("أمر التجارة", "Trade order")}<select name="tradeOrder" value={selected} onChange={event => open(event.target.value)}>
        <option value="">{t("اختر أمرًا", "Choose an order")}</option>{stock.tradeOrders?.map(row =>
          <option value={row.id} key={row.id}>{row.reference} · {localized(t, stageLabels[row.stage])}</option>)}</select></label>
      {current && <>
        <p>{localized(t, stageLabels[current.stage])} · {book.parties.find(party => party.id === current.partyId)?.name}</p>
        {current.stage === "ORDER" && <p>{hasRemaining ? linesFulfilled ? t("تنفيذ جزئي", "Partially fulfilled") : t("بانتظار التنفيذ", "Awaiting fulfillment")
          : t("اكتمل تنفيذ الكميات", "All ordered quantities fulfilled")}</p>}
        <div className="trial-actions">
          {(current.stage === "REQUEST" || current.stage === "QUOTATION") && <button type="button" disabled={busy || !control}
            onClick={() => dispatch({ action: "trade-order-stage", id: current.id, version: current.version, step: "confirm" })}>{t("تحويل إلى أمر مؤكد", "Confirm trade order")}</button>}
          {current.stage !== "CANCELLED" && !documents.length && <button type="button" className="trial-secondary" disabled={busy || !control}
            onClick={() => dispatch({ action: "trade-order-stage", id: current.id, version: current.version, step: "cancel" })}>{t("إلغاء الأمر", "Cancel order")}</button>}
        </div>
        {current.stage === "ORDER" && <form className="trial-fields" onChange={() => setPreview("")} onSubmit={event => {
          const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          onForm(event, data => makeTrade(data, submitter?.value === "preview"));
        }}>
          <label>{t("الإجراء", "Trade action")}<select name="tradeStep" value={step} onChange={event => { setStep(event.target.value); setEntered({}); setPrices({}); }}>
            <option value="fulfill">{purchase ? t("استلام البضاعة", "Receive goods") : t("إذن تسليم", "Record delivery")}</option>
            <option value="match">{purchase ? t("مطابقة فاتورة المورد", "Match supplier invoice") : t("مطابقة فاتورة العميل", "Match customer invoice")}</option>
            <option value="return">{t("مرتجع الفاتورة المطابقة", "Return matched invoice lines")}</option></select></label>
          <label>{t("مرجع المستند", "Trade document reference")}<input name="reference" maxLength={36} required/></label>
          <label>{t("تاريخ المستند", "Trade document date")}<input name="date" type="date" defaultValue={date} required/></label>
          {step === "return" && <>
            <label>{t("فاتورة المرتجع", "Original matched invoice")}<select value={choice} required onChange={event => { setChoice(event.target.value); setEntered({}); }}>
              <option value="">{t("اختر فاتورة", "Choose an invoice")}</option>{invoices.map(row => <option key={row.id} value={row.id}>{row.reference}</option>)}</select></label>
            <label>{t("رد المتبقي عن طريق", "Refund excess via")}<select name="treasury"><option value="cash">{t("الصندوق", "Cash")}</option><option value="bank">{t("البنك", "Bank")}</option></select></label>
            <label><input name="deferRefund" type="checkbox"/> {t("احتفظ بالمبلغ المتبقي لرد مستقل", "Hold excess for separate refund approval")}</label>
          </>}
          {step === "match" && <>
            <label>{t("معالجة الضريبة على البنود", "Tax treatment for lines")}<select name="tax">
              <option value="exempt">{t("معفى", "Exempt")}</option><option value="exclusive">{t("غير شامل", "Exclusive")}</option><option value="inclusive">{t("شامل", "Inclusive")}</option></select></label>
            {!purchase && <label>{t("دليل تحقق الاعتراف بالإيراد", "Revenue recognition evidence")}<input name="recognition" required maxLength={240}/></label>}
          </>}
          <fieldset className="inventory-group-lines"><legend>{t("الكميات المتاحة للإجراء", "Quantities available for this action")}</legend>
            {step === "fulfill" && current.lines.map((row, pos) => {
              const rest = remaining[pos];
              return <label key={pos}>{items.find(item => item.id === row.itemId)?.name} · {t("المتبقي", "Remaining")} {rest / stockScale}
                <input aria-label={t("كمية أمر", "Order line quantity") + " " + (pos + 1)} value={entered[pos] ?? ""} disabled={!rest}
                  onChange={event => setEntered({ ...entered, [pos]: event.target.value })}/></label>;
            })}
            {step === "match" && candidates.map(doc => {
              const progress = matchProgress(doc, posted);
              return <fieldset key={doc.id} className="trial-fields inventory-group-row"><legend>{doc.reference}</legend>
                {doc.operation?.rows.map((row, pos) => {
                  const key = doc.id + ":" + pos, rest = row.quantity - progress[pos];
                  return <div key={key}><label>{items.find(item => item.id === row.itemId)?.name} · {t("غير مفوتر", "Uninvoiced")} {rest / stockScale}
                    <input aria-label={t("كمية مطابقة", "Matched quantity") + " " + doc.reference + " " + (pos + 1)} disabled={!rest}
                      value={entered[key] ?? ""} onChange={event => setEntered({ ...entered, [key]: event.target.value })}/></label>
                    <label>{t("سعر الفاتورة (اختياري)", "Invoice price (optional)")}<input disabled={!rest}
                      value={prices[key] ?? ""} onChange={event => setPrices({ ...prices, [key]: event.target.value })}/></label></div>;
                })}
              </fieldset>;
            })}
            {step === "return" && sourceInvoice?.operation?.rows.map((row, pos) => <label key={pos}>
              {items.find(item => item.id === row.itemId)?.name} · {row.quantity / stockScale}
              <input value={entered[pos] ?? ""} onChange={event => setEntered({ ...entered, [pos]: event.target.value })}/></label>)}
          </fieldset>
          <button type="submit" value="preview" disabled={!canSubmitTrade} className="trial-secondary">{t("معاينة قيد المطابقة", "Preview trade journal")}</button>
          <button type="submit" value="save" disabled={busy || !canDraft || !canSubmitTrade}>{t("حفظ مسودة التجارة", "Save trade draft")}</button>
        </form>}
        {error && <p role="alert">{messages[error] ? localized(t, messages[error]) : error}</p>}
        {preview && <div role="status" className="inventory-detail" style={{ whiteSpace: "pre-line" }}>{preview}</div>}
        <ul className="trial-list">{documents.map(doc => {
          const entry = commercialEntry(state, doc);
          if (!entry) return null;
          const author = !access || access.authored.includes(entry.id);
          const review = !access || (access.review && !author);
          const act = (action: "submit" | "approve" | "post" | "return" | "discard") => dispatch({ action, id: doc.id, version: entry.revision });
          return <li key={doc.id}><span><strong>{doc.reference}</strong> · {localized(t, statusNames[entry.status])}</span>
            <span>{doc.operation!.rows.filter(row => row.difference).length} {t("بند بفرق سعر", "price difference lines")}</span>
            <div className="trial-actions">
              {entry.status === "DRAFT" && author && canDraft && <>
                <button disabled={busy} type="button" onClick={() => act("submit")}>{t("إرسال مستند التجارة للمراجعة", "Submit trade review")}</button>
                <button className="trial-secondary" disabled={busy} type="button" onClick={() => act("discard")}>{t("إلغاء المسودة", "Discard trade draft")}</button></>}
              {entry.status === "PENDING_APPROVAL" && review && <button disabled={busy} type="button" onClick={() => act("approve")}>{t("اعتماد مستند التجارة", "Approve trade document")}</button>}
              {["PENDING_APPROVAL", "APPROVED"].includes(entry.status) && review && <button type="button" disabled={busy} className="trial-secondary"
                onClick={() => act("return")}>{t("إرجاع للمسودة", "Return trade draft")}</button>}
              {entry.status === "APPROVED" && control && <button disabled={busy} type="button" onClick={() => act("post")}>{t("ترحيل مستند التجارة", "Post trade document")}</button>}
            </div></li>;
        })}</ul>
      </>}
    </section>
    {controls && <section className="trial-card"><h3>{t("Guardian · مقاصة التجارة", "Guardian · Trade clearing")}</h3>
      <p>{t("استلام غير مفوتر", "Goods received not invoiced")} <bdi>{decimal(controls.grni.expected)} EGP</bdi> ·
        {" "}{t("تسليم غير مفوتر", "Delivered cost pending invoicing")} <bdi>{decimal(controls.delivered.expected)} EGP</bdi></p>
      <p>{t("فرق حسابي المقاصة", "Clearing account differences")} <bdi>{decimal(controls.grni.difference)} / {decimal(controls.delivered.difference)} EGP</bdi></p>
      <ul className="trial-list">{controls.findings.map(issue => <li key={issue.rule + issue.reference}>
        <strong>{issue.reference}</strong><span>{localized(t, ({
          "unmatched-receipt": ["استلام بانتظار مطابقة فاتورة المورد", "Receipt awaiting supplier invoice matching"],
          "uninvoiced-delivery": ["تسليم بانتظار مراجعة الاعتراف بالإيراد", "Delivery awaiting revenue recognition review"],
          "price-variance": ["راجع فرق السعر المرحّل", "Review the recorded price variance"],
          "clearing-difference": ["تتبع فرق حساب المقاصة", "Trace the clearing account difference"],
        } as const)[issue.rule])}</span><bdi>{issue.evidence}{issue.exposure > 0 ? " · " + decimal(issue.exposure) + " EGP" : ""}</bdi></li>)}</ul>
    </section>}
  </>;
}
