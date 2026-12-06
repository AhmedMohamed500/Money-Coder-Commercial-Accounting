import { assertOpenPeriod, isLedgerEntry } from "@/application/accounting/rules";
import type { AccountClass, NormalBalance } from "@/domain/accounting/types";
import type { Account, JournalEntry, TrialAccountRole } from "@/domain/demo/types";
import { parseAmount, type EditableLine, type Trial } from "./ledger";

export type Pair = readonly [string, string];
export type ExperienceMode = "guided" | "professional";
export type View = "dashboard" | "setup" | "companies" | "settings" | "accounts" | "periods" | "opening" | "operations" | "commercial" | "inventory" | "bridge" | "journal" | "review" | "posting" | "reports" | "documents" | "guardian" | "activity"
  | "assets" | "centers" | "branches" | "banking" | "advanced-guardian" | "office" | "intelligence";
export type Visit = "ledger" | "trial" | "statements" | "guardian" | "accounts";
export const activities = {
  retail: ["التجارة والتجزئة", "Commercial and retail"],
  services: ["الخدمات", "Services"],
  manufacturing: ["التصنيع", "Manufacturing"],
  contracting: ["المقاولات", "Contracting"],
  restaurant: ["المطاعم والمقاهي", "Restaurants and cafés"],
  office: ["مكاتب المحاسبة", "Accounting offices"],
  general: ["أعمال عامة", "General business"],
} as const;
export type Activity = keyof typeof activities;
export type WizardDraft = { step: number; name: string; activity: Activity; year: string; date: string; plan: "recommended" | "blank"; next?: "opening" | "operations" };
export type GuidedPreferences = {
  mode?: ExperienceMode;
  wizard?: WizardDraft;
  visits?: Record<string, Visit[]>;
  dismissed?: string[];
  zeroOpening?: string[];
  operationUsage?: Record<string, Record<string, number>>;
};
export const roles = {
  cash: ["الخزنة", "Cash"],
  bank: ["البنك", "Bank"],
  receivable: ["العملاء", "Receivables"],
  payable: ["الموردون", "Payables"],
  revenue: ["الإيراد", "Sales revenue"],
  capital: ["رأس المال", "Contributed capital"],
  expense: ["المصروف الإداري", "Administration expense"],
  rent: ["الإيجار", "Rent expense"],
  salaries: ["الرواتب", "Salaries expense"],
  utilities: ["المرافق", "Utilities expense"],
  fixed: ["الأصل الثابت", "Fixed asset"],
  loan: ["القرض", "Loan payable"],
  accrued: ["المصروف المستحق", "Accrued liability"],
  prepaid: ["المصروف المقدّم", "Prepaid asset"],
  depreciation: ["مصروف الإهلاك", "Depreciation expense"],
  accumulated: ["مجمع الإهلاك", "Accumulated depreciation"],
} as const;
export type AccountRole = TrialAccountRole;
export const roleClass: Record<AccountRole, AccountClass> = {
  cash: "ASSET", bank: "ASSET", receivable: "ASSET", payable: "LIABILITY", revenue: "REVENUE", capital: "EQUITY",
  expense: "EXPENSE", rent: "EXPENSE", salaries: "EXPENSE", utilities: "EXPENSE", fixed: "ASSET", loan: "LIABILITY",
  accrued: "LIABILITY", prepaid: "ASSET", depreciation: "EXPENSE", accumulated: "ASSET",
};

const legacyRoles: Record<string, { role: AccountRole; name: string }> = {
  "100": { role: "cash", name: "النقدية / Cash" }, "110": { role: "bank", name: "البنك / Bank" },
  "120": { role: "receivable", name: "العملاء / Receivables" }, "200": { role: "payable", name: "الموردون / Payables" },
  "300": { role: "capital", name: "رأس المال / Capital" }, "400": { role: "revenue", name: "إيراد المبيعات / Sales" },
  "500": { role: "expense", name: "مصروفات إدارية / Admin expenses" },
};
export function roleOf(account: Account) {
  const legacy = legacyRoles[account.code];
  return account.trialRole ?? (legacy?.name === account.name && roleClass[legacy.role] === account.type && !account.contra ? legacy.role : undefined);
}

export const accountLabels: Record<AccountClass, Pair> = {
  ASSET: ["أصول", "Assets"], LIABILITY: ["التزامات", "Liabilities"], EQUITY: ["حقوق الملكية", "Equity"],
  REVENUE: ["إيرادات", "Revenue"], EXPENSE: ["مصروفات", "Expenses"],
};
export const summaries = {
  ASSET: ["موارد زي الخزنة والبنك والعملاء والأصول الثابتة.", "Resources such as cash, bank, receivables and fixed assets."],
  LIABILITY: ["التزامات عليك زي أرصدة الموردين والقروض.", "Amounts the company owes, such as supplier balances and loans."],
  EQUITY: ["صافي حقوق المالك بعد خصم الالتزامات.", "The owners’ residual interest after liabilities."],
  REVENUE: ["قيمة النشاط المكتسبة خلال الفترة.", "Value earned by the business during the period."],
  EXPENSE: ["تكلفة الموارد التي استخدمها النشاط.", "The cost of resources consumed by the business."],
} as const;

export function expectedSide(role: AccountRole): NormalBalance {
  return role === "accumulated" || ["LIABILITY", "EQUITY", "REVENUE"].includes(roleClass[role]) ? "CREDIT" : "DEBIT";
}

export function projection(accounts: Account[], lines: EditableLine[]) {
  const byId = new Map(accounts.map(account => [account.id, account]));
  const changes = new Map<string, { account: Account; delta: number }>();
  const totals: Record<AccountClass, number> = { ASSET: 0, LIABILITY: 0, EQUITY: 0, REVENUE: 0, EXPENSE: 0 };
  let debit = 0, credit = 0, complete = lines.length >= 2;
  for (const line of lines) {
    let d = 0, c = 0;
    try { d = parseAmount(line.debit); c = parseAmount(line.credit); } catch { complete = false; }
    debit += d;
    credit += c;
    const account = byId.get(line.accountId);
    if (!account || (d > 0) === (c > 0)) {
      complete = false;
      continue;
    }
    const netDebit = d - c;
    const delta = account.normalBalance === "DEBIT" ? netDebit : -netDebit;
    changes.set(account.id, { account, delta: (changes.get(account.id)?.delta ?? 0) + delta });
    totals[account.type] += ["ASSET", "EXPENSE"].includes(account.type) ? netDebit : -netDebit;
  }
  const profit = totals.REVENUE - totals.EXPENSE;
  totals.EQUITY += profit;
  return { debit, credit, difference: debit - credit, valid: complete && debit > 0 && debit === credit && changes.size >= 2,
    changes: [...changes.values()], totals, profit };
}

export function postedBalance(entries: JournalEntry[], account: Account, through?: string) {
  return entries.filter(entry => isLedgerEntry(entry) && (!through || entry.date <= through)).reduce((total, entry) =>
    total + entry.lines.filter(line => line.accountId === account.id).reduce((amount, line) =>
      amount + (account.normalBalance === "DEBIT" ? line.debitMinor - line.creditMinor : line.creditMinor - line.debitMinor), 0), 0);
}

export function canUseDate(state: Trial, date: string) {
  const company = state.companies.find(item => item.id === state.companyId);
  if (!company || date < company.openingDate || !/^20\d{2}-\d{2}-\d{2}$/.test(date)) return false;
  try { return Boolean(assertOpenPeriod(state, company.id, date)); } catch { return false; }
}

export function milestones(state: Trial) {
  const company = state.companies.find(item => item.id === state.companyId);
  const accounts = state.accounts.filter(account => account.organizationId === state.companyId);
  const entries = state.journals.filter(entry => entry.organizationId === state.companyId);
  const visits = state.guided?.visits?.[state.companyId] ?? [];
  const operational = entries.filter(entry => entry.source !== "OPENING" && entry.source !== "REVERSAL");
  const has = (type: AccountClass) => operational.some(entry => entry.lines.some(line => accounts.some(account => account.id === line.accountId && account.type === type)));
  const posted = operational.some(isLedgerEntry);
  return [
    Boolean(company), accounts.some(account => account.postingAllowed && account.active) && visits.includes("accounts"),
    entries.some(entry => entry.source === "OPENING" && isLedgerEntry(entry)) || Boolean(state.guided?.zeroOpening?.includes(state.companyId)), has("REVENUE"), has("EXPENSE"),
    operational.some(entry => Boolean(entry.submittedAt)), operational.some(entry => Boolean(entry.approvedAt)), posted,
    visits.includes("ledger"), visits.includes("trial"), visits.includes("statements"), visits.includes("guardian"),
  ];
}
