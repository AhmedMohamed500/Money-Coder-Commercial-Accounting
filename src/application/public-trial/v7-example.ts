import type { JournalEntry } from "@/domain/demo/types";
import { finalizeBank } from "./bank-reconciliation";
import { financeBook, financeJournal } from "./finance-book";
import { activeCompany, addDocument, saveAccount, transition, type Trial } from "./ledger";
import { loadUnifiedExample } from "./unified-example";
import { addAdjustment, approveBudget, createBudget, draftAdjustment, setBudgetLine } from "./v7-planning";
import { setCashAccounts, setFlowClassification } from "./v7-reporting";

export function loadIntelligenceExample(state: Trial) {
  loadUnifiedExample(state, { includeReferenceCompany: false });
  const english = state.locale === "en";
  const name = (ar: string, en: string) => english ? en : ar;
  const company = activeCompany(state)!;
  company.name = name("شركة المدار الافتراضية · V7", "Al Madar Example Company · V7");
  const account = (code: string) => state.accounts.find(row => row.organizationId === company.id && row.code === code)!.id;
  const create = (code: string, label: string, type: "ASSET" | "LIABILITY" | "EXPENSE") => saveAccount(state, {
    code, name: label, type, normalBalance: type === "LIABILITY" ? "CREDIT" : "DEBIT", postable: true, active: true,
  }).id;
  const post = (entry: JournalEntry) => {
    for (const action of ["submit", "approve", "post"] as const) transition(state, entry.id, action);
    return entry;
  };
  const cash = account("100"), bank = account("110"), capital = account("300"), revenue = account("400"), expense = account("500");
  const prepaid = create("177", name("إيجار مدفوع مقدمًا", "Prepaid rent"), "ASSET");
  const deferred = create("277", name("إيراد خدمات مؤجل", "Deferred service revenue"), "LIABILITY");
  const salary = create("577", name("مصروف رواتب", "Salary expense"), "EXPENSE");
  const accrued = create("278", name("رواتب مستحقة", "Accrued salaries"), "LIABILITY");
  const book = financeBook(state), branchId = book.branches[0].id, centerId = book.centers[0].id;
  addDocument(state, "invoice");
  const receipt = addDocument(state, "receipt");
  setCashAccounts(state, [cash, bank]);
  for (const id of [prepaid, deferred, salary, accrued, revenue, expense]) setFlowClassification(state, "account", id, "operating");
  setFlowClassification(state, "account", capital, "financing");
  post(financeJournal(state, "2026-01-01", "FND", name("مساهمة نقدية افتراضية", "Fictional cash contribution"),
    [{ accountId: cash, signed: 10_000_000 }, { accountId: capital, signed: -10_000_000 }]));
  const rentEntry = post(financeJournal(state, "2026-01-01", "PRP", name("سداد إيجار مقدم افتراضي", "Fictional annual rent prepayment"),
    [{ accountId: prepaid, signed: 4_800_000 }, { accountId: cash, signed: -4_800_000 }]));
  const advance = post(financeJournal(state, "2026-01-01", "DEF", name("مقدم خدمات افتراضي", "Fictional advance for services"),
    [{ accountId: cash, signed: 2_400_000 }, { accountId: deferred, signed: -2_400_000 }]));
  const rent = addAdjustment(state, { kind: "prepaid", reference: name("إثبات إيجار افتراضي شهري", "Fictional monthly rent recognition"),
    sourceJournalId: rentEntry.id, debitId: expense, creditId: prepaid, total: 4_800_000, from: "2026-01-01", through: "2026-12-31", branchId, centerId });
  const services = addAdjustment(state, { kind: "deferred", reference: name("إثبات خدمات افتراضية مكتملة", "Fictional completed service recognition"),
    sourceJournalId: advance.id, debitId: deferred, creditId: revenue, total: 2_400_000, from: "2026-01-01", through: "2026-04-30", branchId, centerId });
  const payroll = addAdjustment(state, { kind: "accrued-expense", reference: name("رواتب يناير الافتراضية", "Fictional January payroll"), sourceJournalId: "",
    debitId: salary, creditId: accrued, total: 1_800_000, from: "2026-01-01", through: "2026-01-31", branchId, centerId });
  for (const date of ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]) post(draftAdjustment(state, rent.id, date));
  for (const date of ["2026-01-31", "2026-02-28"]) post(draftAdjustment(state, services.id, date));
  post(draftAdjustment(state, payroll.id, "2026-01-31"));
  const supplies = financeJournal(state, "2026-02-02", "SUP", name("مستلزمات مكتبية · إيصال تدريبي", "Office supplies · fictional receipt"),
    [{ accountId: expense, signed: 4_000 }, { accountId: cash, signed: -4_000 }], receipt.id);
  transition(state, supplies.id, "submit");
  transition(state, supplies.id, "approve");
  finalizeBank(state, book.statements[0].id, []);
  const budget = createBudget(state, name("موازنة المدار الافتراضية 2026", "Al Madar fictional budget 2026"));
  for (const month of ["2026-01", "2026-02", "2026-03", "2026-04"]) {
    setBudgetLine(state, budget.id, { month, accountId: expense, minor: 450_000, branchId, centerId });
    setBudgetLine(state, budget.id, { month, accountId: revenue, minor: 550_000, branchId, centerId });
  }
  approveBudget(state, budget.id, name("مراجع العينة", "Example reviewer"));
}
