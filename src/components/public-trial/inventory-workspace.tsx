"use client";

import { useState, type ReactNode } from "react";
import { Boxes, ChartNoAxesCombined, ClipboardCheck, Package, Warehouse as WarehouseIcon } from "lucide-react";
import { commercialBook, commercialEntry, createStockDocument, journalEffects } from "@/application/public-trial/commercial";
import type { CommercialAction } from "@/application/public-trial/commercial-types";
import { inventoryBook, inventoryKinds, stockBalances, stockScale, type InventoryBook, type InventoryKind, type InventoryMethod, type ItemInput, type StockInput, type StockPlan } from "@/application/public-trial/inventory";
import { inventoryFindings, inventoryReport, type StockFilter } from "@/application/public-trial/inventory-reports";
import { activeCompany, decimal, type Trial } from "@/application/public-trial/ledger";
import { onForm, value } from "./editor";
import { accountName } from "./guided-views";
import { localized, messages, statusNames, type Translate } from "./labels";
import type { CommercialDispatch } from "./commercial-workspace";
import { GroupEditor } from "./inventory-group-editor";
import { TradeWorkspace } from "./trade-workspace";
import { activeLimits, operationLimits } from "@/application/public-trial/operation-limits";
import "./inventory-workspace.css";

type Pair = readonly [string, string];
const operationNames: Record<InventoryKind, Pair> = {
  purchase: ["استلام بفاتورة مشتريات", "Purchase invoice and receipt"], sale: ["صرف بفاتورة مبيعات", "Sales invoice and issue"],
  "sales-credit": ["مرتجع مبيعات", "Sales return"], "purchase-return": ["مرتجع مشتريات", "Purchase return"],
  opening: ["مخزون افتتاحي", "Opening stock"], transfer: ["تحويل مخزني", "Warehouse transfer"],
  count: ["جرد فعلي", "Physical count"], damage: ["تالف", "Damage"], "write-off": ["شطب مخزون", "Stock write-off"],
};
const explanations: Record<InventoryKind, Pair> = {
  purchase: ["الترحيل يستلم البضاعة ويحمّل المخزون بالتكلفة المؤهلة ويفتح ذمة المورد. الضريبة القابلة للاسترداد تظهر منفصلة.", "Posting receives the goods, capitalizes eligible costs, and records the supplier payable. Recoverable tax is separate."],
  sale: ["الترحيل يصرف الكمية، ويسجل إيراد وذمة العميل، ويحمّل تكلفة البضاعة من طبقات المخزون أو المتوسط.", "Posting issues stock, recognizes the receivable and revenue, and records cost from FIFO layers or the weighted average."],
  "sales-credit": ["اختر الفاتورة الأصلية. الكمية ترجع للمخزون بالتكلفة التاريخية ويُعدّل الإيراد والضريبة والذمة.", "Choose the original invoice. Stock returns at historical cost and the credit adjusts revenue, tax, and receivables."],
  "purchase-return": ["اختر الشراء الأصلي. تُخصم الكمية من المستودع ويُخفض رصيد المورد أو تُسجل قيمة مستردة.", "Choose the original purchase. The return removes stock and reduces the payable or records a refund."],
  opening: ["أدخل الرصيد المعتمد في تاريخ افتتاح الشركة. الزيادة تقابل حساب الأرصدة الافتتاحية للمخزون.", "Enter the signed-off quantity on the opening date. The inventory opening equity account offsets the receipt."],
  transfer: ["الكمية والتكلفة تنتقل بين مستودعين. إجمالي قيمة مخزون الشركة والربح لا يتغيران.", "Quantity and carrying cost move between warehouses. Company stock value and profit stay the same."],
  count: ["قارن الرصيد المتوقع بالكمية المعدودة. الاعتماد ثم الترحيل يضيف حركة فرق تحفظ أثر الجرد.", "Compare expected and counted quantities. After approval, posting records a traceable variance movement."],
  damage: ["إخراج التالف يخفض الأصل ويسجّل فرق تكلفة منفصلًا عن هامش المبيعات.", "The damaged goods leave inventory and the carrying cost goes to inventory adjustments."],
  "write-off": ["اكتب سبب الشطب. الترحيل يخفض المخزون بالتكلفة الحالية بعد المراجعة.", "Record the reason for the write-off. Posting reduces inventory at its carrying cost after review."],
};
const tabs = { summary: ["لوحة المخزون", "Inventory dashboard"], catalog: ["الأصناف والمستودعات", "Items and warehouses"],
  operations: ["العمليات والمراجعة", "Operations and review"], trade: ["أوامر الشراء والبيع", "Purchase and sales orders"],
  reports: ["التقارير والرقابة", "Reports and controls"] } as const;
type Tab = keyof typeof tabs;
type Access = { draft: boolean; review: boolean; control: boolean; authored: string[]; authoredOrders?: string[] };
type Props = { state: Trial; t: Translate; busy: boolean; dispatch: CommercialDispatch; professional?: boolean; initialTab?: Tab; access?: Access; openJournal(id: string): void; loadExample?(method: InventoryMethod): void };
type LocalProps = Props & { book: InventoryBook };
type Row = { id: string; cells: ReactNode[] };
const qty = (quantity: number) => <bdi>{(quantity / stockScale).toLocaleString("en", { maximumFractionDigits: 3 })}</bdi>;
const money = (minor: number) => <bdi>{decimal(minor)} EGP</bdi>;
const asOf = (state: Trial) => {
  const company = activeCompany(state);
  const today = new Date().toISOString().slice(0, 10);
  return company?.year === Number(today.slice(0, 4)) && today >= company.openingDate ? today : company?.openingDate ?? today;
};
function Table({ fields, rows, label }: { fields: string[]; rows: Row[]; label: string }) {
  return <div className="trial-table inventory-table" role="region" aria-label={label} tabIndex={0}>
    <table><caption className="v4-visually-hidden">{label}</caption><thead><tr>{fields.map(item => <th scope="col" key={item}>{item}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>{row.cells.map((cell, index) => <td key={fields[index]}>{cell}</td>)}</tr>)}</tbody></table>
  </div>;
}

function TextField({ name, label, initial, required, limit = 36, direction }: { name: string; label: string; initial?: string; required?: boolean; limit?: number; direction?: "ltr" }) {
  return <label>{label}<input name={name} defaultValue={initial} required={required} maxLength={limit} dir={direction}/></label>;
}

export function InventoryWorkspace(props: Props) {
  const { state, t, busy, dispatch, access, loadExample } = props;
  const [tab, setTab] = useState<Tab>(props.initialTab ?? "summary");
  const [savedGroup, setSavedGroup] = useState("");
  const book = inventoryBook(state);
  const through = state.financialPeriods.filter(period => period.organizationId === state.companyId).at(-1)?.endsAt ?? asOf(state);
  const icons = { summary: Boxes, catalog: WarehouseIcon, operations: ClipboardCheck, trade: Package, reports: ChartNoAxesCombined };
  return <div className="v5-inventory">
    <header className="trial-card inventory-heading">
      <Package aria-hidden="true" size={30}/><div><h2>{t("المخزون والتكاليف", "Inventory and cost management")}</h2>
        <p>{t("المستودعات وحركة البضاعة والأثر المالي في دفتر واحد.", "Warehouses, stock movements, and financial impact in one workspace.")}</p></div>
    </header>
    {loadExample && tab === "summary" && <section className="trial-card inventory-examples">
      <h3>{t("قارن طرق التقييم ببيانات افتراضية", "Compare costing methods with sample data")}</h3>
      <p>{t("كل مثال يفتح شركة تدريب مستقلة بشراء ٢٠٠ وحدة وبيع ١٢٠. تقدر ترجع لأي شركة من قائمة الشركات.", "Each example opens a separate practice company that buys 200 units and sells 120. Switch between them from Companies.")}</p>
      <div className="trial-actions">
        <button type="button" className="trial-secondary" disabled={busy} onClick={() => loadExample("average")}>{t("مثال المتوسط المرجّح", "Weighted average example")}</button>
        <button type="button" className="trial-secondary" disabled={busy} onClick={() => loadExample("fifo")}>{t("مثال FIFO", "FIFO example")}</button>
      </div>
    </section>}
    {!commercialBook(state) ? <section className="trial-card"><p>{t("فعّل الدفتر التجاري لربط المخزون بالمبيعات والمشتريات والأستاذ.", "Enable the commercial book to link stock with sales, purchases, and the ledger.")}</p>
      <button type="button" disabled={busy || (access && !access.control)} onClick={() => dispatch({ action: "initialize" })}>{t("تفعيل الدفتر التجاري", "Enable commercial workspace")}</button></section>
      : !book ? <Policy {...props}/> : <>
        <nav className="trial-actions inventory-nav" aria-label={t("أقسام المخزون", "Inventory sections")}>
          {(Object.keys(tabs) as Tab[]).map(item => { const Icon = icons[item]; return <button key={item} type="button"
            className={item === tab ? "" : "trial-secondary"} aria-pressed={item === tab} onClick={() => setTab(item)}><Icon aria-hidden="true" size={17}/>{localized(t, tabs[item])}</button>; })}
        </nav>
        {tab === "summary" && <><Summary {...props} through={through}/><Policy {...props} book={book}/>
          {(!access || access.control) && <WorkloadPolicy {...props} book={book}/>}</>}
        {tab === "catalog" && <Catalog {...props} book={book}/>}
        {tab === "operations" && <><GroupEditor {...props} book={book} allowDraft={!access || access.draft} date={asOf(state)} selectSaved={setSavedGroup}/>
          <Orders key={savedGroup} {...props} book={book} initial={savedGroup}/><OperationForm {...props} book={book}/></>}
        {tab === "trade" && <TradeWorkspace {...props} date={asOf(state)}/>}
        {tab === "reports" && <Reports {...props} book={book} through={through}/>}
      </>}
  </div>;
}

function Policy({ t, busy, dispatch, access, book }: Props & { book?: InventoryBook }) {
  return <section className="trial-card"><h3>{t("سياسة تقييم المخزون", "Inventory valuation policy")}</h3>
    <p>{t("المتوسط المرجّح المستمر أو الوارد أولًا يصرف أولًا. بعد الترحيل يلزم ترحيل بيانات ومراجعة محاسبية لتغيير الطريقة.", "Select perpetual weighted average or FIFO. Changing the method after posting requires a reviewed migration.")}</p>
    <form className="trial-fields" onSubmit={event => onForm(event, form => dispatch({ action: "stock-setup", method: value(form, "method") === "fifo" ? "fifo" : "average" }))}>
      <label>{t("طريقة التقييم", "Valuation method")}<select name="method" defaultValue={book?.method ?? "average"}>
        <option value="average">{t("المتوسط المرجّح المستمر", "Perpetual weighted average")}</option><option value="fifo">FIFO</option>
      </select></label>
      <button type="submit" disabled={busy || (access && !access.control) || Boolean(book?.events.length)}>{book ? t("حفظ الطريقة", "Save method") : t("تفعيل المخزون", "Enable inventory")}</button>
    </form>
  </section>;
}

function Summary({ state, t, through }: Props & { through: string }) {
  const report = inventoryReport(state, { through, from: "", warehouse: "", item: "" });
  if (!report) return null;
  const stats: [Pair, ReactNode][] = [
    [["قيمة المخزون", "Inventory value"], money(report.value)], [["أصناف نشطة", "Active items"], report.active],
    [["أرصدة متاحة", "Stocked item-warehouse pairs"], report.balances.filter(row => row.quantity > 0).length], [["مخزون منخفض", "Low-stock items"], report.low],
    [["عمليات استلام الشراء", "Purchase receipts"], report.receipts], [["عمليات صرف البيع", "Sales issues"], report.issues],
    [["تسويات المخزون", "Stock adjustments"], report.adjustments], [["تكلفة البضاعة المباعة", "Cost of goods sold"], money(report.cogs)],
    [["ربح إجمالي", "Gross profit"], money(report.grossProfit)],
  ];
  return <>
    <section className="inventory-metrics" aria-label={t("مؤشرات المخزون", "Stock indicators")}>{stats.map(([label, data]) =>
      <article className="trial-card" key={label[1]}><span>{localized(t, label)}</span><strong>{data}</strong></article>)}</section>
    <section className="trial-card"><h3>{t("توزيع القيمة حسب المستودع", "Warehouse value distribution")}</h3>
      {report.warehouseTotals.length ? <ul className="inventory-distribution">{report.warehouseTotals.map(({ warehouse, value }) =>
        <li key={warehouse.id}><span>{warehouse.name}</span><meter aria-label={warehouse.name} min={0} max={Math.max(report.value, 1)} value={value}/>{money(value)}</li>)}</ul>
        : <p>{t("أضف مستودعًا وأدخل حركة افتتاح أو مشتريات.", "Add a warehouse and post an opening movement or purchase.")}</p>}
    </section>
  </>;
}

function WorkloadPolicy({ book, t, busy, dispatch }: LocalProps) {
  const limits = activeLimits(book.limits);
  return <details className="trial-card"><summary>{t("حدود التشغيل", "Operational limits")}</summary>
    <form className="trial-fields" onSubmit={event => onForm(event, form => dispatch({ action: "stock-limits", limits: {
      invoice: Number(value(form, "invoice")), count: Number(value(form, "count")), importRows: Number(value(form, "importRows")),
    } }))}>
      {([["invoice", "بنود الفاتورة", "Invoice lines"], ["count", "بنود الجرد", "Count items"], ["importRows", "صفوف الاستيراد", "Import rows"]] as const).map(([key, ar, en]) =>
        <label key={key}>{t(ar, en)}<input type="number" name={key} defaultValue={limits[key]} min={1} max={operationLimits[key]} step={1} required/></label>)}
      <button disabled={busy} type="submit">{t("حفظ حدود التشغيل", "Save operational limits")}</button>
    </form>
  </details>;
}

function Catalog({ state, book, t, busy, dispatch, access }: LocalProps) {
  const fields: [keyof ItemInput, Pair, number, string?][] = [
    ["name", ["اسم الصنف", "Item name"], 100], ["code", ["كود الصنف (اختياري)", "Item code (optional)"], 24],
    ["sku", ["SKU", "SKU"], 48], ["barcode", ["الباركود", "Barcode"], 48],
    ["category", ["الفئة", "Category"], 64], ["brand", ["العلامة التجارية", "Brand"], 64],
    ["description", ["الوصف", "Description"], 240], ["unit", ["وحدة الأساس", "Base unit"], 24, t("قطعة", "Unit")],
    ["alternateUnit", ["وحدة بديلة", "Alternate unit"], 24], ["factor", ["عدد وحدات الأساس في الوحدة البديلة", "Base units per alternate unit"], 16, "1"],
    ["purchasePrice", ["سعر الشراء", "Purchase price"], 16, "0"], ["salesPrice", ["سعر البيع", "Sales price"], 16, "0"],
    ["minimum", ["الحد الأدنى", "Minimum stock"], 16, "0"], ["reorder", ["نقطة إعادة الطلب", "Reorder point"], 16, "0"],
  ];
  const accounts = state.accounts.filter(row => row.organizationId === state.companyId && row.active && row.postingAllowed);
  const defaults = [["inventoryAccountId", "ASSET", "حساب المخزون", "Inventory account"], ["revenueAccountId", "REVENUE", "حساب الإيراد", "Revenue account"],
    ["cogsAccountId", "EXPENSE", "حساب تكلفة المبيعات", "COGS account"]] as const;
  const [detail, setDetail] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const matching = book.items.filter(row => [row.name, row.sku, row.code, row.barcode, row.category]
    .some(field => field.toLowerCase().includes(query.trim().toLowerCase())));
  const size = 40;
  const selected = book.items.find(row => row.id === detail);
  const active = (target: "item" | "warehouse", id: string, enabled: boolean) => <button type="button" className="trial-secondary"
    disabled={busy || (access && !access.control)} onClick={() => dispatch({ action: "stock-active", target, id, active: !enabled })}>
    {enabled ? t("تعطيل", "Deactivate") : t("تفعيل", "Activate")}</button>;
  return <>
    <section className="trial-card"><h3>{t("دليل الأصناف", "Product catalog")}</h3>
      <p>{t("الأصناف المخزنية تتأثر بالحركات. الأصناف غير المخزنية والخدمات تستمر عبر الفواتير غير المخزنية.", "Stock items use inventory movements. Non-stock products and services continue through non-stock invoices.")}</p>
      <label>{t("ابحث في الأصناف", "Search catalog")}<input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }}/></label>
      {matching.length ? <Table label={t("الأصناف", "Items")} fields={[t("الكود", "Code"), t("الصنف", "Item"), t("الفئة", "Category"), t("الوحدة", "Unit"), t("الإجراء", "Action")]}
        rows={matching.slice(page * size, (page + 1) * size).map(item => ({ id: item.id, cells: [<bdi key="code">{item.code}</bdi>, <button key="detail" className="trial-secondary" type="button" aria-pressed={detail === item.id} onClick={() => setDetail(detail === item.id ? "" : item.id)}>{item.name}</button>,
          item.category || "—", item.unit, active("item", item.id, item.active)] }))}/> : <p>{t("لا توجد أصناف بعد.", "No items yet.")}</p>}
      {matching.length > size && <div className="trial-actions">
        <button className="trial-secondary" type="button" disabled={!page} onClick={() => setPage(page - 1)}>{t("السابق", "Previous")}</button>
        <bdi>{page + 1} / {Math.ceil(matching.length / size)}</bdi>
        <button className="trial-secondary" type="button" disabled={(page + 1) * size >= matching.length} onClick={() => setPage(page + 1)}>{t("التالي", "Next")}</button>
      </div>}
      {selected && <div className="inventory-detail"><h4>{selected.name}</h4><p>{selected.description || "—"}</p>
        <dl><dt>SKU</dt><dd>{selected.sku || "—"}</dd><dt>{t("الباركود", "Barcode")}</dt><dd>{selected.barcode || "—"}</dd>
          <dt>{t("سعر الشراء / البيع", "Purchase / sales price")}</dt><dd>{money(selected.purchaseMinor)} / {money(selected.salesMinor)}</dd>
          <dt>{t("الحد الأدنى / إعادة الطلب", "Minimum / reorder")}</dt><dd>{qty(selected.minimum)} / {qty(selected.reorder)}</dd>
          <dt>{t("الحسابات", "Accounts")}</dt><dd>{[selected.inventoryAccountId, selected.revenueAccountId, selected.cogsAccountId].map(id => {
            return accountName(accounts.find(row => row.id === id));
          }).join(" · ")}</dd></dl></div>}
      <details open={!book.items.length}><summary>{t("إضافة صنف", "Add an item")}</summary>
        <form className="trial-fields" onSubmit={event => onForm(event, form => {
          const item = Object.fromEntries([...fields.map(([key]) => key), ...defaults.map(([key]) => key), "kind", "tax"].map(key => [key, value(form, key)])) as ItemInput;
          dispatch({ action: "stock-item", item }, () => setDetail(""));
        })}>
          {fields.map(([name, label, limit, initial]) => <TextField key={name} name={name} label={localized(t, label)} initial={initial} limit={limit} required={name === "name" || name === "unit"}/>)}
          <label>{t("نوع الصنف", "Item type")}<select name="kind"><option value="stock">{t("مخزني", "Stock")}</option><option value="non-stock">{t("غير مخزني", "Non-stock")}</option><option value="service">{t("خدمة", "Service")}</option></select></label>
          <label>{t("معالجة الضريبة", "Tax treatment")}<select name="tax"><option value="exempt">{t("دون ضريبة", "Exempt")}</option><option value="exclusive">{t("غير شامل", "Exclusive")}</option><option value="inclusive">{t("شامل", "Inclusive")}</option></select></label>
          {defaults.map(([key, type, ar, en]) => <label key={key}>{t(ar, en)}<select name={key}><option value="">{t("حساب افتراضي", "Default account")}</option>
            {accounts.filter(row => row.type === type).map(row => <option key={row.id} value={row.id}>{accountName(row)}</option>)}</select></label>)}
          <button type="submit" disabled={busy || (access && !access.draft)}>{t("حفظ الصنف", "Save item")}</button>
        </form>
      </details>
    </section>
    <section className="trial-card"><h3>{t("المستودعات", "Warehouses")}</h3>
      {book.warehouses.length ? <Table label={t("المستودعات المسجلة", "Registered warehouses")} fields={[t("الكود", "Code"), t("المستودع", "Warehouse"), t("الموقع", "Location"), t("الإجراء", "Action")]}
        rows={book.warehouses.map(row => ({ id: row.id, cells: [row.code, row.name, row.location || "—", active("warehouse", row.id, row.active)] }))}/>
        : <p>{t("لا توجد مستودعات بعد.", "No warehouses yet.")}</p>}
      <form className="trial-fields" onSubmit={event => onForm(event, form => dispatch({ action: "stock-warehouse", code: value(form, "code"), name: value(form, "name"), location: value(form, "location") }))}>
        <TextField name="code" label={t("كود المستودع", "Warehouse code")} required limit={24} direction="ltr"/>
        <TextField name="name" label={t("اسم المستودع", "Warehouse name")} required limit={100}/>
        <TextField name="location" label={t("الموقع", "Location")} limit={120}/>
        <button type="submit" disabled={busy || (access && !access.control)}>{t("إضافة مستودع", "Add warehouse")}</button>
      </form>
    </section>
  </>;
}

function OperationForm({ state, book, t, busy, dispatch, access, professional }: LocalProps) {
  const [kind, setKind] = useState<InventoryKind>("purchase");
  const [itemId, setItemId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [expected, setExpected] = useState<number>();
  const [preview, setPreview] = useState<StockPlan>();
  const [error, setError] = useState("");
  const item = book.items.find(row => row.id === itemId);
  const ware = book.warehouses.filter(row => row.active);
  const items = book.items.filter(row => row.active && row.kind === "stock");
  const commercial = commercialBook(state)!;
  const priced = kind === "purchase" || kind === "sale";
  const returned = kind === "purchase-return" || kind === "sales-credit";
  const originalKind = kind === "purchase-return" ? "purchase" : "sale";
  const originals = book.events.filter(row => row.input.kind === originalKind && row.input.itemId === itemId && row.input.warehouseId === warehouseId);
  const parties = commercial.parties.filter(row => row.kind === (kind === "sale" ? "customer" : "supplier"));
  const invalidate = () => { setPreview(undefined); setError(""); };
  function create(form: FormData, previewOnly: boolean) {
    const date = value(form, "date"), reference = value(form, "reference");
    const input: StockInput = { kind, itemId, warehouseId, quantity: value(form, "quantity"), alternate: form.has("alternate"),
      destinationId: value(form, "destinationId") || undefined, originalId: value(form, "originalId") || undefined,
      unitPrice: value(form, "unitPrice"), discount: value(form, "discount"), acquisition: value(form, "acquisition"),
      recoverable: kind === "purchase" ? form.has("recoverable") : undefined, expected, reason: value(form, "reason") };
    const command: Extract<CommercialAction, { action: "stock-invoice" | "stock-order" }> = priced || returned
      ? { action: "stock-invoice", input, date, reference, partyId: value(form, "partyId") || undefined, dueDate: value(form, "dueDate"), treasury: value(form, "treasury") === "bank" ? "bank" : "cash" }
      : { action: "stock-order", input, date, reference };
    if (previewOnly) {
      try {
        const clone = structuredClone(state);
        const id = createStockDocument(clone, command);
        const draft = commercialBook(clone)?.documents.find(row => row.id === id);
        setPreview(draft?.stock ? { ...draft.stock, effects: journalEffects(commercial, draft) }
          : inventoryBook(clone)?.orders.find(row => row.id === id)?.plan);
        setError("");
      } catch (cause) { setPreview(undefined); setError(cause instanceof Error ? cause.message : "STOCK_FIELDS"); }
      return;
    }
    dispatch(command, () => { setPreview(undefined); setExpected(undefined); });
  }
  return <section className="trial-card"><h3>{t("مستند مخزون جديد", "New stock document")}</h3>
    {!items.length || !ware.length ? <p>{t("أضف صنفًا مخزنيًا ومستودعًا نشطًا قبل تسجيل الحركة.", "Add an active stock item and warehouse before recording a movement.")}</p> : <>
      {!professional && <p className="inventory-guide">{localized(t, explanations[kind])} {t("الخطوة التالية هي المعاينة ثم حفظ المسودة وإرسالها للمراجعة.", "Next, preview the impact, save the draft, and submit it for review.")}</p>}
      <form className="trial-fields" onChange={invalidate} onSubmit={event => {
        const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        onForm(event, form => create(form, submitter?.value !== "save"));
      }}>
        <label>{t("نوع العملية", "Operation")}<select name="operation" value={kind} onChange={event => { setKind(event.target.value as InventoryKind); setExpected(undefined); }}>
          {inventoryKinds.map(option => <option value={option} key={option}>{localized(t, operationNames[option])}</option>)}</select></label>
        <label>{t("الصنف", "Stock item")}<select name="itemId" value={itemId} required onChange={event => { setItemId(event.target.value); setExpected(undefined); }}>
          <option value="">{t("اختر صنفًا", "Choose an item")}</option>{items.map(row => <option value={row.id} key={row.id}>{row.code} · {row.name}</option>)}</select></label>
        <label>{t("المستودع", "Warehouse")}<select name="warehouseId" value={warehouseId} required onChange={event => { setWarehouseId(event.target.value); setExpected(undefined); }}>
          <option value="">{t("اختر مستودعًا", "Choose a warehouse")}</option>{ware.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}</select></label>
        {kind === "transfer" && <label>{t("المستودع المستلم", "Destination warehouse")}<select name="destinationId" required>
          <option value="">{t("اختر الوجهة", "Choose a destination")}</option>{ware.filter(row => row.id !== warehouseId).map(row => <option value={row.id} key={row.id}>{row.name}</option>)}</select></label>}
        {kind === "count" && <button type="button" className="trial-secondary" disabled={!itemId || !warehouseId} onClick={() => {
          setExpected(stockBalances(book).find(row => row.itemId === itemId && row.warehouseId === warehouseId)?.quantity ?? 0);
          invalidate();
        }}>{expected === undefined ? t("تسجيل الرصيد المتوقع", "Capture expected quantity") : <>{t("المتوقع", "Expected")} {qty(expected)}</>}</button>}
        {returned && <><label>{t("الفاتورة الأصلية", "Original invoice")}<select name="originalId" required>
          <option value="">{t("اختر فاتورة", "Choose an invoice")}</option>{originals.map(row => <option value={row.id} key={row.id}>{row.reference} · {row.date}</option>)}</select></label>
          <label>{t("وسيلة رد المتبقي", "Refund remaining balance via")}<select name="treasury"><option value="cash">{t("الصندوق", "Cash")}</option><option value="bank">{t("البنك", "Bank")}</option></select></label></>}
        {priced && <><label>{t("العميل أو المورد", "Customer or supplier")}<select name="partyId" required>
          <option value="">{t("اختر طرفًا من الدفتر التجاري", "Choose a commercial party")}</option>{parties.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}</select></label>
          <label>{t("تاريخ الاستحقاق", "Due date")}<input type="date" name="dueDate"/></label></>}
        <TextField name="reference" label={t("مرجع العملية", "Movement reference")} required/>
        <label>{t("التاريخ", "Date")}<input type="date" name="date" defaultValue={asOf(state)} required/></label>
        <TextField name="quantity" label={kind === "count" ? t("الكمية المعدودة", "Counted quantity") : t("الكمية", "Quantity")} limit={16} required direction="ltr"/>
        {item?.alternateUnit && <label className="inventory-check"><input type="checkbox" name="alternate"/>{item.alternateUnit} · {t("وحدة بديلة", "Alternate unit")}</label>}
        {(priced || kind === "opening" || kind === "count") && <TextField key={kind + itemId} name="unitPrice"
          label={priced ? t("سعر الوحدة المدخلة", "Price per entered unit") : t("تكلفة وحدة الأساس عند عدم وجود رصيد", "Base-unit cost for new stock")}
          initial={item ? decimal(kind === "sale" ? item.salesMinor : item.purchaseMinor) : ""} required={kind !== "count"} limit={16}/>}
        {priced && <TextField name="discount" label={t("خصم المستند", "Invoice discount")} initial="0" limit={16}/>}
        {kind === "purchase" && <><TextField name="acquisition" label={t("تكاليف اقتناء مؤهلة من نفس المورد", "Eligible acquisition costs from this supplier")} initial="0" limit={16}/>
          <label className="inventory-check"><input type="checkbox" name="recoverable" defaultChecked/>{t("ضريبة مدخلات قابلة للاسترداد", "Recoverable input tax")}</label></>}
        {!priced && !returned && kind !== "transfer" && <TextField name="reason" label={t("سبب الحركة", "Movement reason")} required limit={240}/>}
        <button type="submit" value="preview" className="trial-secondary">{t("معاينة الحركة والقيد", "Preview movement and journal")}</button>
        <button type="submit" value="save" disabled={busy || (access && !access.draft)}>{t("حفظ مسودة المخزون", "Save stock draft")}</button>
      </form>
      {error && <p role="alert" className="v41-error">{messages[error] ? localized(t, messages[error]) : t("راجع مدخلات العملية.", "Check the movement inputs.")}</p>}
      {preview && <div className="inventory-detail" role="status"><h4>{t("معاينة حركة المخزون", "Inventory movement preview")}</h4>
        <p>{t("التكلفة", "Cost")} {money(preview.cost)} · {t("صافي المستند", "Document net")} {money(preview.net)} · {t("الضريبة", "Tax")} {money(preview.tax)}</p>
        <p>{preview.movements.map(move => <span key={move.warehouseId}>{ware.find(row => row.id === move.warehouseId)?.name} {qty(move.quantity)} · {money(move.value)} </span>)}</p>
        {preview.effects.length ? <ul>{preview.effects.map((line, index) => {
          const account = state.accounts.find(row => row.id === line.accountId);
          return <li key={line.accountId + index}>{account ? accountName(account) : line.accountId} · {line.debitMinor ? t("مدين", "Debit") : t("دائن", "Credit")} {money(line.debitMinor || line.creditMinor)}</li>;
        })}</ul> : <p>{t("لا أثر على الأستاذ العام.", "No general ledger impact.")}</p>}
      </div>}
    </>}
  </section>;
}

function Orders({ state, book, t, busy, dispatch, access, openJournal, initial }: LocalProps & { initial: string }) {
  const commercial = commercialBook(state)!;
  const [selected, setSelected] = useState(initial);
  const docs = commercial.documents.filter(row => row.stock || row.group).map(document => ({ id: document.id, plan: document.stock,
    entry: commercialEntry(state, document), document }));
  const rows = [...docs.map(row => ({ id: row.id, reference: row.document.reference, date: row.document.date, status: row.entry?.status ?? "DRAFT" })),
    ...book.orders.map(row => ({ id: row.id, reference: row.plan.reference, date: row.plan.date, status: row.status }))].sort((a,b) => b.date.localeCompare(a.date));
  const doc = docs.find(row => row.id === selected);
  const order = book.orders.find(row => row.id === selected);
  const plan = doc?.plan ?? order?.plan;
  const group = doc?.document.group ?? order?.group;
  const reference = doc?.document.reference ?? plan?.reference;
  const status = doc?.entry?.status ?? order?.status;
  const authored = doc ? access?.authored.includes(doc.entry?.id ?? "") : access?.authoredOrders?.includes(selected);
  const permission = (step: "submit" | "approve" | "return" | "post" | "discard") =>
    !access || (step === "approve" || step === "return" ? access.review && !authored : step === "post" ? access.control : access.draft && authored);
  const action = (step: "submit" | "approve" | "return" | "post" | "discard", title: string) => permission(step) && <button type="button"
    className={step === "post" ? "" : "trial-secondary"} disabled={busy} onClick={() => {
      if (doc?.entry) dispatch({ action: step, id: doc.id, version: doc.entry.revision });
      else if (order && step !== "discard") dispatch({ action: "stock-transition", id: order.id, version: order.version, step });
    }}>{title}</button>;
  return <section className="trial-card"><h3>{t("مراجعة وترحيل حركات المخزون", "Review and post stock movements")}</h3>
    {rows.length ? <Table label={t("طلبات المخزون", "Stock orders")} fields={[t("المرجع", "Reference"), t("التاريخ", "Date"), t("الحالة", "Status")]}
      rows={rows.map(row => ({ id: row.id, cells: [<button key="reference" type="button" className="trial-secondary" aria-pressed={selected === row.id} onClick={() => setSelected(row.id)}>{row.reference}</button>,
        <bdi key="date">{row.date}</bdi>, row.status === "APPROVED" && access ? t("معتمد", "Approved") : localized(t, statusNames[row.status] ?? statusNames.DRAFT)] }))}/>
      : <p>{t("لا توجد مسودات أو حركات بعد.", "No stock drafts or movements yet.")}</p>}
    {(plan || group) && <div className="inventory-detail"><h4>{localized(t, operationNames[group?.source.kind ?? plan!.input.kind])} · <bdi>{reference}</bdi></h4>
      {group ? <ul>{group.rows.map((row, index) => <li key={index}>{row.label} · {qty(row.quantity)} {row.unit} · {t("التكلفة", "Cost")} {money(row.cost)}
        {row.event?.plan.input.kind === "count" && <> · {t("المتوقع", "Expected")} {qty(row.event.plan.input.expected ?? 0)}
          {" · "}{t("الفرق", "Variance")} {qty(row.event.plan.movements[0]?.quantity ?? 0)}</>}</li>)}</ul> : <>
        <p>{plan!.movements.map(move => <span key={move.warehouseId}>{book.warehouses.find(row => row.id === move.warehouseId)?.name} {qty(move.quantity)} · {money(move.value)} </span>)}</p>
        {plan!.input.reason && <p>{plan!.input.reason}</p>}
        {plan!.input.kind === "count" && <p>{t("المتوقع", "Expected")} {qty(plan!.input.expected ?? 0)} · {t("الفرق", "Variance")} {qty(plan!.movements[0]?.quantity ?? 0)}</p>}
      </>}
      {doc ? <Table label={t("القيد المرتبط", "Linked journal")} fields={[t("الحساب", "Account"), t("مدين", "Debit"), t("دائن", "Credit")]}
        rows={journalEffects(commercial, doc.document).map((line, index) => {
          const account = state.accounts.find(row => row.id === line.accountId);
          return { id: line.accountId + index, cells: [account ? accountName(account) : line.accountId, money(line.debitMinor), money(line.creditMinor)] };
        })}/> : <p>{t("حركة كمية بلا قيد مالي.", "Stock movement without financial posting.")}</p>}
      <div className="trial-actions">
        {status === "DRAFT" && <>{action("submit", t("إرسال للمراجعة", "Submit for review"))}{doc && action("discard", t("استبعاد المسودة", "Discard draft"))}</>}
        {status === "PENDING_APPROVAL" && action("approve", access ? t("اعتماد الحركة", "Approve movement") : t("محاكاة الاعتماد", "Simulate approval"))}
        {(status === "PENDING_APPROVAL" || status === "APPROVED") && action("return", t("إرجاع للمسودة", "Return to draft"))}
        {status === "APPROVED" && action("post", t("ترحيل الحركة", "Post movement"))}
        {doc?.entry && <button type="button" className="trial-secondary" onClick={() => openJournal(doc.entry!.id)}>{t("فتح القيد", "Open journal")}</button>}
      </div>
    </div>}
  </section>;
}

const findingTitles: Record<string, Pair> = {
  duplicate: ["حركة مكررة", "Duplicate movement"], scope: ["مرجع صنف أو مستودع غير صحيح", "Invalid item or warehouse"],
  negative: ["مخزون سالب", "Negative stock"], valuation: ["خلل في التقييم", "Valuation inconsistency"],
  "missing-cogs": ["تكلفة بيع ناقصة", "Missing cost of goods sold"], returns: ["كمية مرتجعة تتجاوز الأصلي", "Excessive return quantity"],
  adjustment: ["تسوية بمبلغ مرتفع", "High-value adjustment"], period: ["حركة خارج الفترة المفتوحة", "Posting outside open period"],
  reconciliation: ["فرق بين المخزون والأستاذ", "Inventory-to-ledger difference"], reorder: ["بلغ نقطة إعادة الطلب", "Reorder point reached"],
};

function Reports({ state, book, t, through, openJournal }: LocalProps & { through: string }) {
  const [filter, setFilter] = useState<StockFilter>({ through, from: "", warehouse: "", item: "" });
  const [view, setView] = useState("valuation");
  const [selected, setSelected] = useState("");
  const report = inventoryReport(state, filter)!;
  const itemName = (id: string) => book.items.find(row => row.id === id)?.name ?? id;
  const warehouseName = (id: string) => book.warehouses.find(row => row.id === id)?.name ?? id;
  const changes = view === "adjustments" ? report.events.filter(row => ["count", "damage", "write-off"].includes(row.input.kind))
    .map(event => ({ event, move: event.movements[0] })) : report.movements;
  const reference = t("المرجع", "Reference"), item = t("الصنف", "Item"), warehouse = t("المستودع", "Warehouse"),
    cost = t("التكلفة", "Cost"), quantity = t("الكمية", "Quantity"), net = t("القيمة", "Value"), cogs = t("تكلفة المبيعات", "COGS"), profit = t("إجمالي الربح", "Gross profit");
  const period = t("التاريخ", "Date"), event = t("الحركة", "Movement"), revenue = t("الإيراد", "Revenue");
  type Grid = { columns: string[]; data: { id: string; values: (string | number)[]; drill?: string }[] };
  const views: Record<string, { name: Pair } & Grid> = {
    valuation: { name: ["الأرصدة والتقييم", "Balances and valuation"], columns: [item, warehouse, quantity, net], data: report.balances.map(row =>
      ({ id: row.itemId + row.warehouseId, values: [itemName(row.itemId), warehouseName(row.warehouseId), row.quantity / stockScale, decimal(row.value)] })) },
    movements: { name: ["كشف الحركات", "Movement statement"], columns: [reference, period, event, item, warehouse, quantity, net], data: changes.filter(row => row.move).map(({ event: row, move }) =>
      ({ id: row.id + move.warehouseId, drill: row.id, values: [row.reference, row.date, localized(t, operationNames[row.input.kind]), itemName(move.itemId), warehouseName(move.warehouseId), move.quantity / stockScale, decimal(move.value)] })) },
    adjustments: { name: ["الجرد والتسويات", "Counts and adjustments"], columns: [reference, period, event, item, warehouse, t("المتوقع", "Expected"), t("الفرق", "Variance"), net],
      data: report.events.filter(row => ["count", "damage", "write-off"].includes(row.input.kind)).map(row =>
        ({ id: row.id, drill: row.id, values: [row.reference, row.date, localized(t, operationNames[row.input.kind]), itemName(row.input.itemId), warehouseName(row.input.warehouseId),
          row.input.expected === undefined ? "—" : row.input.expected / stockScale, (row.movements[0]?.quantity ?? 0) / stockScale, decimal(row.movements[0]?.value ?? 0)] })) },
    purchases: { name: ["كميات وتكلفة الشراء", "Purchase volumes and costs"], columns: [item, quantity, cost],
      data: report.items.map(row => ({ id: row.item.id, values: [row.item.name, row.purchaseQuantity / stockScale, decimal(row.purchaseCost)] })) },
    sales: { name: ["المبيعات والربحية حسب الصنف", "Sales and item profitability"], columns: [item, quantity, revenue, cogs, profit],
      data: report.items.map(row => ({ id: row.item.id, values: [row.item.name, row.saleQuantity / stockScale, decimal(row.revenue), decimal(row.cogs), decimal(row.profit)] })) },
    category: { name: ["الربحية حسب الفئة", "Category profitability"], columns: [t("الفئة", "Category"), revenue, cogs, profit],
      data: report.categories.map(row => ({ id: row.name, values: [row.name || "—", decimal(row.revenue), decimal(row.cogs), decimal(row.profit)] })) },
    alerts: { name: ["المخزون المنخفض والبطيء", "Low and slow stock"], columns: [item, quantity, t("التنبيه", "Alert")],
      data: report.items.filter(row => row.reorder || row.slow).map(row => ({ id: row.item.id, values: [row.item.name, row.quantity / stockScale,
        [row.low ? t("منخفض", "Low") : row.reorder ? t("إعادة طلب", "Reorder") : "", row.slow ? t("بطيء الحركة", "Slow moving") : ""].filter(Boolean).join(" · ")] })) },
    reconciliation: { name: ["مطابقة المخزون والأستاذ", "Inventory-to-ledger reconciliation"], columns: [t("الحساب", "Account"), t("دفتر المخزون", "Inventory subledger"), t("الأستاذ", "General ledger"), t("الفرق", "Difference")],
      data: report.reconciliation.map(row => { const account = state.accounts.find(account => account.id === row.id); return { id: row.id,
        values: [account ? accountName(account) : row.id, decimal(row.value), decimal(row.ledger), decimal(row.difference)] }; }) },
  };
  const grid = views[view];
  const detail = report.events.find(row => row.id === selected);
  const issues = inventoryFindings(state, filter.through);
  const download = () => {
    const cell = (value: string | number) => {
      const text = String(value);
      const guarded = typeof value === "string" && /^[=+@\-\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? "'" + text : text;
      return '"' + guarded.replaceAll('"', '""') + '"';
    };
    const content = [grid.columns, ...grid.data.map(row => row.values)].map(row => row.map(cell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", content], { type: "text/csv;charset=utf-8" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: "money-coder-inventory-" + view + ".csv" });
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <>
    <section className="trial-card inventory-print"><h3>{localized(t, grid.name)}</h3>
      <div className="trial-fields inventory-report-controls">
        <label>{t("التقرير", "Report")}<select name="report" value={view} onChange={event => { setView(event.target.value); setSelected(""); }}>
          {Object.entries(views).map(([id, row]) => <option key={id} value={id}>{localized(t, row.name)}</option>)}</select></label>
        <label>{t("من تاريخ الحركة", "Movement start")}<input type="date" value={filter.from} max={filter.through} onChange={event => setFilter({ ...filter, from: event.target.value })}/></label>
        <label>{t("حتى تاريخ", "As of")}<input type="date" value={filter.through} min={filter.from || undefined} onChange={event => { if (event.target.value) setFilter({ ...filter, through: event.target.value }); }}/></label>
        <label>{t("المستودع", "Warehouse")}<select value={filter.warehouse} onChange={event => setFilter({ ...filter, warehouse: event.target.value })}>
          <option value="">{t("كل المستودعات", "All warehouses")}</option>{book.warehouses.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}</select></label>
        <label>{t("الصنف", "Item")}<select value={filter.item} onChange={event => setFilter({ ...filter, item: event.target.value })}>
          <option value="">{t("كل الأصناف", "All items")}</option>{book.items.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}</select></label>
        <button type="button" className="trial-secondary" onClick={download}>{t("تصدير CSV", "Export CSV")}</button>
        <button type="button" className="trial-secondary" onClick={() => window.print()}>{t("طباعة أو PDF", "Print or PDF")}</button>
      </div>
      <p>{t("التاريخ المرجعي", "Reporting date")} <bdi>{filter.through}</bdi> · EGP {view === "reconciliation" && t("· المطابقة على مستوى الشركة", "· Company-wide reconciliation")}</p>
      {grid.data.length ? <Table label={localized(t, grid.name)} fields={grid.columns} rows={grid.data.map(row => ({
        id: row.id, cells: row.values.map((value, index) => index === 0 && row.drill ? <button key={grid.columns[index]} className="trial-secondary" type="button" onClick={() => setSelected(row.drill!)}>{value}</button>
          : <bdi key={grid.columns[index]}>{value}</bdi>),
      }))}/> : <p>{t("لا توجد بيانات تطابق الاختيارات.", "No data matches these selections.")}</p>}
      {detail && <p className="inventory-detail">{localized(t, operationNames[detail.input.kind])} · {detail.reference} · {money(detail.cost)} {detail.journalId &&
        <button type="button" className="trial-secondary" onClick={() => openJournal(detail.journalId!)}>{t("فتح القيد", "Open journal")}</button>}</p>}
    </section>
    <section className="trial-card"><h3>{t("ضوابط Guardian للمخزون", "Guardian inventory controls")}</h3>
      <p>{t("قواعد حتمية على حركات الشركة والقيود المرحلة. راجع الدليل مع المراقب المالي قبل إنشاء أي تسوية.", "Deterministic checks on stock records and posted journals. Review evidence with the controller before making adjustments.")}</p>
      {issues.length ? <ul className="inventory-findings">{issues.map((issue, index) => <li key={issue.rule + index}>
        <strong>{localized(t, findingTitles[issue.rule])}</strong> · <bdi>{issue.evidence}</bdi> {issue.journalId && <button type="button" className="trial-secondary"
          onClick={() => openJournal(issue.journalId!)}>{t("عرض القيد", "View journal")}</button>}</li>)}</ul>
        : <p>{t("لا توجد ملاحظات في التاريخ المحدد.", "No findings for the selected date.")}</p>}
    </section>
  </>;
}
