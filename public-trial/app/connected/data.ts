import { commercialBook, commercialEntry, commercialReport, runCommercialAction } from "@/application/public-trial/commercial";
import type { CommercialAction } from "@/application/public-trial/commercial-types";
import { inventoryBook, stockScale, type InventoryMethod } from "@/application/public-trial/inventory";
import { createInventoryExample } from "@/application/public-trial/inventory-example";
import { inventoryReport } from "@/application/public-trial/inventory-reports";
import { emptyTrial, type Trial } from "@/application/public-trial/ledger";
import { reportViews, sandboxReports, type Report } from "@/application/public-trial/reports";
import { tradeControls } from "@/application/public-trial/trade-controls";

const asOf = "2026-01-31";
const filter = { through: asOf, from: "", warehouse: "", item: "" };
export type AmountRow = readonly [label: string, amount: number];

function books(state: Trial) {
  const commercial = commercialReport(state, asOf);
  const inventory = inventoryReport(state, filter)!;
  const { metrics, checks } = sandboxReports(state, "", "", "dashboard", false);
  return { commercial, inventory, metrics, checks };
}

function snapshot(state: Trial, label: string, reference: string, description: string, journalId?: string) {
  const { commercial, inventory, metrics, checks } = books(state);
  const trade = tradeControls(state, asOf)!;
  const stock = inventory.reconciliation[0];
  const dates = ["01", "02", "03", "05", "07", "09"];
  const series = dates.map(day => {
    const docs = commercial.posted.filter(doc => doc.date <= "2026-01-" + day);
    return { day, sales: docs.filter(doc => doc.kind === "sale").reduce((sum, doc) => sum + doc.netMinor, 0),
      purchases: docs.filter(doc => doc.kind === "purchase").reduce((sum, doc) => sum + doc.netMinor, 0) };
  });
  const journal = state.journals.find(row => row.id === journalId);
  return {
    label, reference, description, series, inventory: inventory.value, gross: inventory.grossProfit,
    sales: metrics[0][1], purchases: series.at(-1)!.purchases, units: inventory.units / stockScale,
    ledger: [["المخزون", stock.ledger], ["العملاء", commercial.receivable], ["الموردون", -commercial.payable]] as AmountRow[],
    position: metrics.slice(3),
    check: { ...checks, stock: stock.difference, unmatched: trade.receipts.length, delivered: trade.deliveries.length, clearing: trade.grni.ledger },
    warehouses: inventory.warehouseTotals.map(({ warehouse, value }) => ({ name: warehouse.name.split(" / ")[0], value })),
    entries: journal?.lines.map(line => ({ name: state.accounts.find(account => account.id === line.accountId)!.name.split(" / ")[0],
      debit: line.debitMinor, credit: line.creditMinor })) ?? [],
  };
}

export function buildConnectedWorkflow() {
  const state = emptyTrial();
  createInventoryExample(state, "average");
  const run = (command: CommercialAction) => runCommercialAction(state, command);
  const getJournal = (id: string) => commercialEntry(state, commercialBook(state)!.documents.find(row => row.id === id)!)!;
  function post(id: string) {
    const journal = getJournal(id);
    for (const action of ["submit", "approve", "post"] as const) run({ action, id, version: journal.revision });
    return journal.id;
  }
  run({ action: "trade-setup" });
  const { items: [product], warehouses: [main, branch] } = inventoryBook(state)!;
  const supplier = commercialBook(state)!.parties.find(row => row.kind === "supplier")!;
  const order = run({ action: "trade-order", side: "purchase", reference: "PO-020", partyId: supplier.id, date: "2026-01-04",
    lines: [{ itemId: product.id, warehouseId: branch.id, quantity: "50", price: "60" }] });
  run({ action: "trade-order-stage", id: order, version: 1, step: "confirm" });
  const requested = snapshot(state, "أمر شراء معتمد", "PO-020",
    "اعتمدنا طلب 50 وحدة لمستودع الفرع بسعر 60 جنيهًا للوحدة. يظهر الأمر في المتابعة، وتظل أرصدة المخزون والأستاذ كما هي حتى الاستلام.");
  const receipt = run({ action: "trade-document", date: "2026-01-05", reference: "GRN-020", input: { kind: "receipt", orderId: order,
    lines: [{ position: 0, quantity: "20" }] } });
  const received = snapshot(state, "استلام جزئي مرحّل", "GRN-020",
    "دخلت 20 وحدة إلى مستودع الفرع بقيمة 1,200 جنيه عند ترحيل الاستلام. ثبت القيد المخزون مقابل بضاعة مستلمة غير مفوترة، وتبقى 30 وحدة على الأمر.", post(receipt));
  const invoice = run({ action: "trade-document", date: "2026-01-07", reference: "BILL-020", input: {
    kind: "supplier-invoice", orderId: order, lines: [{ fulfillmentId: receipt, position: 0, quantity: "20", unitPrice: "65", tax: "exempt" }],
  } });
  const matched = snapshot(state, "مطابقة الفاتورة للمراجعة", "BILL-020",
    "طابقنا الفاتورة مع الأمر والاستلام. سعر الفاتورة 65 جنيهًا للوحدة وفارق السعر 100 جنيه. القيد المعروض مسودة، والتقارير ما زالت عند أرقام الاستلام.", getJournal(invoice).id);
  const posted = snapshot(state, "قيد الفاتورة المرحّل", "BILL-020",
    "أقفل الترحيل 1,200 جنيه في حساب الاستلام غير المفوتر، وسجل 100 جنيه فرق سعر، و1,300 جنيه على المورد. قيمة المخزون ثابتة لأن الاستلام أثبتها بالفعل.", post(invoice));
  const move = run({ action: "stock-order", date: "2026-01-08", reference: "MOVE-020",
    input: { kind: "transfer", itemId: product.id, warehouseId: branch.id, destinationId: main.id, quantity: "10" } });
  const movement = inventoryBook(state)!.orders.find(row => row.id === move);
  const movementDocument = commercialBook(state)!.documents.find(row => row.id === move);
  if (movementDocument) post(move);
  else if (movement) {
    for (const step of ["submit", "approve", "post"] as const) run({ action: "stock-transition", id: move, step, version: movement.version });
  }
  const moved = snapshot(state, "توزيع المخزون بعد التحويل", "MOVE-020",
    "حوّلنا 10 وحدات من الفرع إلى المستودع الرئيسي. يظهر أثر التحويل في توزيع المخزون، وتظل قيمته الإجمالية دون تغيير.");
  const reported = snapshot(state, "المركز المالي بعد المطابقة", "BILL-020",
    "يعرض الأستاذ والقوائم القيود المرحّلة من نفس الدفتر. راجع توازن المدين والدائن، وفرق تسوية المخزون، ورصيد المقاصة بعد المطابقة.");
  return [requested, received, matched, posted, moved, reported];
}

export const reportKeys = [...reportViews, "inventory", "aging"] as const;
export type ReportKey = typeof reportKeys[number];
const head = (...labels: string[]): Report["columns"] => labels.map(label => [label, label]);

export function buildCostingExample(method: InventoryMethod) {
  const state = emptyTrial();
  createInventoryExample(state, method);
  const { commercial, inventory, metrics, checks } = books(state);
  const stockId = inventoryBook(state)!.accounts.stock;
  const reports = Object.fromEntries(reportViews.map(view => [view, sandboxReports(state, "", view === "ledger" ? stockId : "", view, false).report])) as Record<ReportKey, Report>;
  reports.inventory = {
    columns: head("الصنف", "الكمية", "القيمة", "تكلفة المبيعات", "مجمل الربح"),
    rows: inventory.items.map(row => ({ cells: [row.item.name.split(" / ")[0], String(row.quantity / stockScale), row.value, row.cogs, row.profit] })),
  };
  reports.aging = {
    columns: head("المرجع", "الطرف", "تاريخ الاستحقاق", "أيام التأخير", "الرصيد"),
    rows: commercial.invoices.filter(row => row.open).map(row => ({ cells: [
      row.document.reference, commercialBook(state)!.parties.find(party => party.id === row.document.partyId)!.name.split(" / ")[0],
      row.document.dueDate ?? row.document.date, String(row.days), row.open,
    ] })),
  };
  const sale = commercial.posted.find(row => row.kind === "sale")!;
  const journal = commercialEntry(state, sale)!;
  return {
    sales: metrics[0][1], gross: inventory.grossProfit, cogs: inventory.cogs, value: inventory.value, units: inventory.units / stockScale, checks, reports,
    lines: journal.lines.map(row => ({ label: state.accounts.find(account => account.id === row.accountId)!.name.split(" / ")[0], debit: row.debitMinor, credit: row.creditMinor })),
  };
}

export type ConnectedWorkflow = ReturnType<typeof buildConnectedWorkflow>;
export type CostingExample = ReturnType<typeof buildCostingExample>;
