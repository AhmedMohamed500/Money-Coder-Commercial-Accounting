import { commercialBook, commercialEntry, runCommercialAction } from "./commercial";
import { createInventoryExample } from "./inventory-example";
import { activeCompany, transition, type Trial } from "./ledger";
import { createOrangeExampleCompany } from "./orange-example-company";
import { runFinanceCommand } from "./finance-commands";
import { financeJournal } from "./finance-book";
import { addAsset, draftDepreciation } from "./fixed-assets";
import { createBranch, createCostCenter, setLineAnalysis } from "./finance-dimensions";
import { confirmBankSettlement, createBankAccount, saveBankStatement } from "./bank-reconciliation";
import type { JournalEntry } from "@/domain/demo/types";
import type { TradeInput } from "./trade-operations";

export function loadUnifiedExample(state: Trial, { includeReferenceCompany = true } = {}) {
  const english = state.locale === "en";
  const label = (ar: string, en: string) => english ? en : ar;
  if (includeReferenceCompany && !state.companies.length) createOrangeExampleCompany(state);
  const { itemId, warehouseId, branchWarehouseId, supplier, customer } = createInventoryExample(state, "average");
  const company = activeCompany(state)!;
  company.name = label("شركة المدار الافتراضية · V6", "Al Madar Example Company · V6");
  company.activity = label("تجارة وتصنيع افتراضيان", "Fictional trade and manufacturing");

  runCommercialAction(state, { action: "trade-setup" });
  const order = (side: "purchase" | "sale", partyId: string, reference: string, date: string) => {
    const id = runCommercialAction(state, { action: "trade-order", side, partyId, reference, date,
      lines: [{ itemId, warehouseId, quantity: "10", price: side === "purchase" ? "60" : "100" }] });
    runCommercialAction(state, { action: "trade-order-stage", id, version: 1, step: "confirm" });
    return id;
  };
  const trade = (date: string, reference: string, input: TradeInput) => {
    const id = runCommercialAction(state, { action: "trade-document", date, reference, input });
    const document = commercialBook(state)!.documents.find(row => row.id === id)!;
    const entry = commercialEntry(state, document)!;
    for (const action of ["submit", "approve", "post"] as const) runCommercialAction(state, { action, id, version: entry.revision });
    return id;
  };
  const purchase = order("purchase", supplier, "V6-PO", "2026-01-04");
  const receipt = trade("2026-01-05", "V6-GRN", { kind: "receipt", orderId: purchase, lines: [{ position: 0, quantity: "6" }] });
  trade("2026-01-06", "V6-BILL", { kind: "supplier-invoice", orderId: purchase,
    lines: [{ fulfillmentId: receipt, position: 0, quantity: "4", unitPrice: "60", tax: "exempt" }] });
  const sale = order("sale", customer, "V6-SO", "2026-01-07");
  const delivery = trade("2026-01-08", "V6-DEL", { kind: "delivery", orderId: sale, lines: [{ position: 0, quantity: "6" }] });
  trade("2026-01-09", "V6-INV", { kind: "customer-invoice", orderId: sale, recognition: "Synthetic delivery acceptance",
    lines: [{ fulfillmentId: delivery, position: 0, quantity: "4", tax: "exempt" }] });

  runFinanceCommand(state, { type: "asset-accounts" });
  const account = (code: string) => state.accounts.find(row => row.organizationId === company.id && row.code === code)!.id;
  const post = (entry: JournalEntry) => {
    for (const action of ["submit", "approve", "post"] as const) transition(state, entry.id, action);
  };
  const cairo = createBranch(state, { name: label("القاهرة", "Cairo"), address: "", manager: "", warehouseIds: [warehouseId], liquidIds: [account("100")] });
  const alex = createBranch(state, { name: label("الإسكندرية", "Alexandria"), address: "", manager: "", warehouseIds: [branchWarehouseId], liquidIds: [account("110")] });
  const centers = [
    { name: label("الإدارة", "Administration"), branchId: cairo.id, share: 2500 },
    { name: label("المبيعات", "Sales"), branchId: alex.id, share: 4000 },
    { name: label("التشغيل", "Operations"), branchId: cairo.id, share: 3500 },
  ].map(({ name, branchId, share }) => ({ center: createCostCenter(state, { name, branchId, manager: "", parentId: "", budget: 1_000_000 }), share }));
  const { entry } = addAsset(state, { name: label("آلة إنتاج افتراضية", "Synthetic production machine"), category: "machinery", description: "", serial: "V6-ASSET-001",
    acquired: "2026-01-01", available: "2026-01-01", acquisition: 12_000_000, attributable: 0, residual: 2_000_000, months: 60,
    method: "straight", convention: "actual-days", custodian: "", location: "", branchId: cairo.id, centerId: centers[2].center.id,
    fixedId: account("150"), accumulatedId: account("155"), expenseId: account("540"), fundingId: account("300") });
  post(entry);
  post(draftDepreciation(state, "2026-01"));

  const funding = financeJournal(state, "2026-01-01", "CAP", label("تمويل افتراضي", "Synthetic capital"),
    [{ accountId: account("100"), signed: 8_000_000 }, { accountId: account("300"), signed: -8_000_000 }]);
  post(funding);
  const rent = financeJournal(state, "2026-01-12", "RNT", label("إيجار افتراضي", "Synthetic rent"),
    [{ accountId: account("500"), signed: 1_200_000 }, { accountId: account("100"), signed: -1_200_000 }]);
  post(rent);
  setLineAnalysis(state, { journalId: rent.id, lineId: rent.lines[0].id, branchId: cairo.id, asOf: rent.date,
    mode: "percent", full: true, rows: centers.map(({ center, share }) => ({ centerId: center.id, value: share })) });
  const bank = createBankAccount(state, { label: label("الحساب التشغيلي", "Operating account"), bankName: "Example Bank", last4: "1122", accountId: account("110"), tolerance: 3 });
  const deposit = financeJournal(state, "2026-01-15", "BNK", label("إيداع افتراضي", "Synthetic deposit"),
    [{ accountId: account("110"), signed: 4_900_000 }, { accountId: account("100"), signed: -4_900_000 }]);
  post(deposit);
  const statement = saveBankStatement(state, { bankId: bank.id, from: "2026-01-01", through: "2026-01-31", opening: 0, closing: 4_900_000,
    source: { label: "synthetic-v6.csv", detectedBank: "", confirmedBankMismatch: false, table: [] },
    rows: [{ date: deposit.date, reference: deposit.reference, description: deposit.memo, minor: 4_900_000 }] });
  confirmBankSettlement(state, statement.id, { bank: [{ id: statement.rows[0].id, amount: 4_900_000 }],
    ledger: [{ id: deposit.lines[0].id, amount: 4_900_000 }] });
  transition(state, financeJournal(state, "2026-02-01", "REV", label("مصروف بانتظار المراجعة", "Expense awaiting review"),
    [{ accountId: account("500"), signed: 10_000 }, { accountId: account("100"), signed: -10_000 }]).id, "submit");
}
