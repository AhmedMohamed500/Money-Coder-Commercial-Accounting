import { advanceAnnual, prepareAnnualClose, prepareAnnualOpening } from "./annual-close";
import { changeProvision, draftScheduledReversal, provisions, recognizeProvision, scheduleReversal } from "./annual-adjustments";
import { advanceCommercial, commercialBook, createCommercialDocument } from "./commercial";
import type { DocumentInput } from "./commercial-types";
import { financeJournal } from "./finance-book";
import { runFinanceCommand } from "./finance-commands";
import { addAsset, draftDepreciation } from "./fixed-assets";
import { createInventoryExample } from "./inventory-example";
import { activeCompany, saveAccount, transition, type Trial } from "./ledger";
import { manualCloseItems } from "./v7-close";
import { addAdjustment, draftAdjustment } from "./v7-planning";
import { setCashAccounts, setFlowClassification } from "./v7-reporting";

export function loadAnnualExample(state: Trial) {
  const marker = "Fictional three-year accounting · V7.1";
  const existing = state.companies.find(row => row.activity === marker);
  if (existing) { state.companyId = existing.id; return; }
  const { customer, supplier } = createInventoryExample(state, "average", 2024);
  const company = activeCompany(state)!;
  company.name = state.locale === "ar" ? "شركة المدار · ثلاث سنوات V7.1" : "Al Madar · Three years V7.1";
  company.activity = marker;
  const account = (code: string) => state.accounts.find(row => row.organizationId === company.id && row.code === code)!.id;
  const create = (code: string, name: string, type: "LIABILITY" | "EQUITY") => saveAccount(state, { code, name, type, normalBalance: "CREDIT", postable: true, active: true }).id;
  const retainedId = create("310", "أرباح محتجزة / Retained earnings", "EQUITY");
  const provisionId = create("281", "مخصص ضمان / Warranty provision", "LIABILITY");
  const accrualId = create("282", "مصروفات مستحقة / Accrued expenses", "LIABILITY");
  const cash = account("100"), bank = account("110"), capital = account("300"), revenue = account("400"), expense = account("500");
  const trade = commercialBook(state)!;
  setCashAccounts(state, [...new Set([cash, bank, trade.accounts.cash, trade.accounts.bank])]);
  for (const id of new Set([expense, revenue, provisionId, accrualId, trade.accounts.receivable, trade.accounts.payable])) setFlowClassification(state, "account", id, "operating");
  setFlowClassification(state, "account", capital, "financing");
  const post = (id: string) => { for (const action of ["submit", "approve", "post"] as const) transition(state, id, action); };
  const manual = (date: string, memo: string, debit: string, credit: string, minor: number) => {
    post(financeJournal(state, date, "Y71", memo, [{ accountId: debit, signed: minor }, { accountId: credit, signed: -minor }]).id);
  };
  const commercial = (input: DocumentInput) => {
    const document = createCommercialDocument(state, input);
    for (const action of ["submit", "approve", "post"] as const) advanceCommercial(state, document.id, action);
  };
  const close = (year: number) => {
    const cycle = prepareAnnualClose(state, { year, retainedId, preparer: "معد العينة / Demo preparer", evidence: "اعتماد بيانات تدريبية / Synthetic acceptance checklist", checklist: [...manualCloseItems] });
    for (const action of ["submit", "approve", "post"] as const) advanceAnnual(state, cycle.id, "closing", action, "مراجع العينة / Demo reviewer");
    prepareAnnualOpening(state, cycle.id, "معد العينة / Demo preparer", "مطابقة جميع الأرصدة الختامية / Opening reconciliation");
    for (const action of ["submit", "approve", "post"] as const) advanceAnnual(state, cycle.id, "opening", action, "مراجع العينة / Demo reviewer");
  };

  runFinanceCommand(state, { type: "asset-accounts" });
  const { entry, asset } = addAsset(state, { name: "معدات تدريبية / Fictional equipment", serial: "V71-2024", category: "equipment", description: "",
    acquired: "2024-01-01", available: "2024-01-01", acquisition: 1_200_000, attributable: 0, residual: 0, months: 60,
    method: "straight", convention: "actual-days", custodian: "", location: "", branchId: "", centerId: "",
    fixedId: account("150"), accumulatedId: account("155"), expenseId: account("540"), fundingId: capital });
  post(entry.id);
  const depreciation = (year: number, months: number) => {
    for (let month = 1; month <= months; month++) post(draftDepreciation(state, `${year}-${String(month).padStart(2, "0")}`, undefined, asset.id).id);
  };
  manual("2024-01-01", "تمويل العينة / Example capital contribution", cash, capital, 3_000_000);
  depreciation(2024, 12);
  post(recognizeProvision(state, { date: "2024-12-20", reference: "Warranty 2024", liabilityId: provisionId, expenseId: expense,
    minor: 60_000, obligation: "legal", pastEvent: true, probable: true, estimable: true, evidence: "Synthetic warranty obligation and measurement" }).id);
  const plan = addAdjustment(state, { kind: "accrued-expense", reference: "Accrued services 2024", sourceJournalId: "", from: "2024-12-01", through: "2024-12-31",
    debitId: expense, creditId: accrualId, total: 30_000, branchId: "", centerId: "" });
  const accrued = draftAdjustment(state, plan.id, "2024-12-31");
  post(accrued.id);
  scheduleReversal(state, accrued.id, "2025-01-01", "Reverse December accrual in the following year");
  close(2024);

  post(draftScheduledReversal(state, accrued.id, "2025-01-01").id);
  const sale = trade.documents.find(row => row.reference === "DEMO-S01")!;
  const purchase = trade.documents.find(row => row.reference === "DEMO-P01")!;
  commercial({ kind: "receipt", date: "2025-02-05", reference: "V71-R25", invoiceId: sale.id, amount: "4000", treasury: "cash" });
  commercial({ kind: "payment", date: "2025-02-06", reference: "V71-P25", invoiceId: purchase.id, amount: "3000", treasury: "cash" });
  commercial({ kind: "sale", date: "2025-03-01", reference: "V71-S25", partyId: customer, dueDate: "2025-03-31", treatment: "exempt",
    lines: [{ description: "Fictional services", units: 1, unitPrice: "900" }] });
  commercial({ kind: "purchase", date: "2025-03-05", reference: "V71-B25", partyId: supplier, dueDate: "2025-03-31", treatment: "exempt",
    lines: [{ description: "Fictional supplies", units: 1, unitPrice: "400" }] });
  manual("2025-06-30", "إيراد نقدي / Cash revenue", cash, revenue, 100_000);
  manual("2025-08-05", "مصروف محلّي / Cash expense", expense, cash, 300_000);
  depreciation(2025, 12);
  const warranty = provisions(state)[0];
  post(changeProvision(state, warranty.id, { kind: "estimate", date: "2025-10-01", minor: 50_000, retainRecognition: true, evidence: "Updated synthetic warranty assessment" }).id);
  post(changeProvision(state, warranty.id, { kind: "use", date: "2025-10-02", minor: 20_000, counterpartId: trade.accounts.cash, evidence: "Fictional settlement of the original warranty event" }).id);
  post(changeProvision(state, warranty.id, { kind: "release", date: "2025-12-31", minor: 10_000, evidence: "Release unsupported part of the remaining estimate" }).id);
  close(2025);

  manual("2026-01-06", "إيراد الفترة الحالية / Current-year revenue", cash, revenue, 700_000);
  manual("2026-01-12", "مصروف الفترة الحالية / Current-year expense", expense, cash, 200_000);
  depreciation(2026, 1);
}
