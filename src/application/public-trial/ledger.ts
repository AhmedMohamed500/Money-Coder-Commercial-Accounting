import { assertOpenPeriod, assertPostingAccounts, assertUniqueJournalReference, assertValidJournalLines, financialPeriodForDate, isClosingTransfer, isLedgerEntry, isPostedJournal } from "@/application/accounting/rules";
import type { AccountClass, FinancialPeriod, FinancialStatementGroup, NormalBalance } from "@/domain/accounting/types";
import type { Account, JournalEntry, LedgerState, TrialAccountRole } from "@/domain/demo/types";
import type { GuidedPreferences } from "./guidance";
import type { CompanyCommercialBook } from "./commercial-types";
import type { InventoryBook } from "./inventory";
import type { BridgeHistory } from "./excel-bridge";
import { operationLimits } from "./operation-limits";
import { financeBook, type FinanceBook } from "./finance-book";
import { ensureAssetJournalAction } from "./fixed-assets";
import type { IntelligenceBook } from "./v7-book";
import type { AnnualBalance } from "./annual-types";

export type Locale = "ar" | "en";
export type LocalCompany = { id: string; name: string; activity: string; year: number; openingDate: string; currency: "EGP" };
export type AttachmentKind = "invoice" | "receipt";
export type Trial = LedgerState & {
  version: 1; revision: number; companyId: string; locale: Locale; companies: LocalCompany[];
  documents: { id: string; organizationId: string; kind: AttachmentKind; createdAt: string }[];
  history: { id: string; organizationId: string; entryId?: string; action: string; at: string }[];
  acknowledgements: { organizationId: string; entryId: string; rule: string; revision: number }[];
  guided?: GuidedPreferences;
  commercial?: Record<string, CompanyCommercialBook>;
  inventory?: Record<string, InventoryBook>;
  bridge?: Record<string, BridgeHistory[]>;
  finance?: Record<string, FinanceBook>;
  intelligence?: Record<string, IntelligenceBook>;
};
export const emptyTrial = (): Trial => ({ version: 1, revision: 0, companyId: "", locale: "ar", companies: [], documents: [], history: [], acknowledgements: [], accounts: [], financialPeriods: [], journals: [] });
export const classes = ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"] as const;
export const normal: Record<AccountClass, NormalBalance> = { ASSET: "DEBIT", EXPENSE: "DEBIT", LIABILITY: "CREDIT", EQUITY: "CREDIT", REVENUE: "CREDIT" };
const groups: Record<AccountClass, FinancialStatementGroup> = { ASSET: "CURRENT_ASSET", EXPENSE: "OPERATING_EXPENSE", LIABILITY: "CURRENT_LIABILITY", EQUITY: "EQUITY", REVENUE: "REVENUE" };
export class TrialError extends Error {}
function fail(code: string): never { throw new TrialError(code); }
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const field = (text: string, size: number) => text.trim().length > 0 && text.trim().length <= size;
const validDate = (date: string) => /^20\d{2}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
export function recordTrialEvent(state: Trial, organizationId: string, action: string, entryId?: string) {
  state.history.push({ id: id(), organizationId, action, entryId, at: now() });
  if (state.history.length > 5000) state.history.splice(0, state.history.length - 5000);
}
const event = recordTrialEvent;
export function activeCompany(state: Trial) { return state.companies.find(company => company.id === state.companyId); }
function company(state: Trial) { return activeCompany(state) ?? fail("COMPANY"); }
export function selectCompany(state: Trial, companyId: string) {
  if (!state.companies.some(item => item.id === companyId)) fail("COMPANY");
  state.companyId = companyId;
}
const sampleAccounts: [string, string, AccountClass][] = [
  ["100", "النقدية / Cash", "ASSET"], ["110", "البنك / Bank", "ASSET"], ["120", "العملاء / Receivables", "ASSET"],
  ["200", "الموردون / Payables", "LIABILITY"], ["300", "رأس المال / Capital", "EQUITY"],
  ["400", "إيراد المبيعات / Sales", "REVENUE"], ["500", "مصروفات إدارية / Admin expenses", "EXPENSE"],
];
export function calendarPeriods(organizationId: string, year: number): FinancialPeriod[] {
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const prefix = `${year}-${String(month).padStart(2, "0")}`;
    return { id: id(), organizationId, name: prefix, startsAt: prefix + "-01",
      endsAt: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10), status: "OPEN" as const, reopeningRequiresApproval: true };
  });
}
export function createCompany(state: Trial, input: { name: string; activity: string; year: number; openingDate: string; preset: boolean; quick?: boolean }) {
  if (state.companies.length >= 12) fail("LIMIT");
  if (!field(input.name, 80) || !field(input.activity, 100) || !Number.isInteger(input.year) || input.year < 2000 || input.year > 2099 ||
    !validDate(input.openingDate) || Number(input.openingDate.slice(0, 4)) !== input.year) fail("COMPANY_FIELDS");
  const organizationId = id();
  state.companies.push({ id: organizationId, name: input.name.trim(), activity: input.activity.trim(), year: input.year, openingDate: input.openingDate, currency: "EGP" });
  state.companyId = organizationId;
  state.financialPeriods.push(...calendarPeriods(organizationId, input.year));
  if (input.preset || input.quick) for (const [code, name, type] of sampleAccounts) saveAccount(state, { code, name, type, normalBalance: normal[type], postable: true, active: true });
  event(state, organizationId, "COMPANY_CREATED");
  if (input.quick) {
    const accounts = state.accounts.filter(item => item.organizationId === organizationId);
    const post = (reference: string, memo: string, debit: number, credit: number, amount: string, source: "MANUAL" | "OPENING") => {
      const entry = saveDraft(state, { date: input.openingDate, reference, memo, source, lines: [
        { accountId: accounts[debit].id, debit: amount, credit: "" }, { accountId: accounts[credit].id, debit: "", credit: amount },
      ] });
      for (const action of ["submit", "approve", "post"] as const) transition(state, entry.id, action);
    };
    post("EX-OPEN", "افتتاح مثال / Sample opening", 0, 4, "10000", "OPENING");
    post("EX-SALE", "بيع مثال / Sample sale", 0, 5, "1200", "MANUAL");
    post("EX-EXP", "مصروف مثال / Sample expense", 6, 0, "250", "MANUAL");
  }
}

export type AccountInput = { id?: string; code: string; name: string; type: AccountClass; normalBalance: NormalBalance; parentId?: string; postable: boolean; active: boolean; trialRole?: TrialAccountRole | null };
export function saveAccount(state: Trial, input: AccountInput) {
  const organizationId = company(state).id;
  const accounts = state.accounts.filter(item => item.organizationId === organizationId);
  const original = input.id ? accounts.find(item => item.id === input.id) : undefined;
  if (input.id && !original) fail("ACCOUNT");
  if (!original && accounts.length >= 120) fail("LIMIT");
  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.\-]{0,23}$/.test(code) || !field(input.name, 120) || !classes.includes(input.type) || !["DEBIT", "CREDIT"].includes(input.normalBalance)) fail("ACCOUNT_FIELDS");
  if (accounts.some(item => item.code === code && item.id !== original?.id)) fail("DUPLICATE_CODE");
  const parent = input.parentId ? accounts.find(item => item.id === input.parentId) : undefined;
  if (input.parentId && (!parent || parent.postingAllowed || parent.type !== input.type || parent.id === original?.id || parent.level >= 5)) fail("PARENT");
  if (original && accounts.some(item => item.parentId === original.id) && (input.postable || input.type !== original.type || input.parentId !== original.parentId)) fail("PARENT");
  const used = original && state.journals.some(entry => entry.organizationId === organizationId && isLedgerEntry(entry) && entry.lines.some(line => line.accountId === original.id));
  if (used && (code !== original.code || input.name.trim() !== original.name || input.type !== original.type || input.normalBalance !== original.normalBalance ||
    input.parentId !== original.parentId || input.postable !== original.postingAllowed)) fail("POSTED_ACCOUNT");
  const contra = normal[input.type] !== input.normalBalance;
  const statementGroup = used ? original.statementGroup : input.type === "ASSET" && ["fixed", "accumulated"].includes(input.trialRole ?? "") ? "NON_CURRENT_ASSET" : groups[input.type];
  const account: Account = { id: original?.id ?? id(), organizationId, code, name: input.name.trim(), type: input.type, parentId: parent?.id,
    level: parent ? parent.level + 1 : 0, normalBalance: input.normalBalance, contra, statementGroup, statementSign: contra ? -1 : 1,
    postingAllowed: input.postable, active: input.active, openingBalanceMinor: 0, trialRole: input.trialRole === undefined ? original?.trialRole : input.trialRole ?? undefined };
  if (original) state.accounts[state.accounts.indexOf(original)] = account; else state.accounts.push(account);
  event(state, organizationId, original ? "ACCOUNT_UPDATED" : "ACCOUNT_ADDED");
  return account;
}
export function parseAmount(value: string) {
  const cleaned = value.trim().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16)).replace("٫", ".");
  if (!cleaned) return 0;
  if (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/.test(cleaned)) fail("AMOUNT");
  const [whole, cents = ""] = cleaned.split(".");
  const minor = Number(whole) * 100 + Number(cents.padEnd(2, "0"));
  if (minor > 10_000_000_000) fail("AMOUNT");
  return minor;
}
export const decimal = (minor: number) => (minor / 100).toFixed(2);
export type EditableLine = { accountId: string; debit: string; credit: string };
type DraftInput = {
  id?: string; source: "OPENING" | "MANUAL" | "COMMERCIAL"; reference: string; date: string; memo: string; sourceDocumentId?: string; lines: EditableLine[];
};
export function journal(state: Trial, journalId: string) {
  return state.journals.find(item => item.id === journalId && item.organizationId === state.companyId) ?? fail("ENTRY");
}
function datePeriod(state: Trial, date: string) {
  const active = company(state);
  if (!validDate(date) || date < active.openingDate) fail("DATE");
  const year = Number(date.slice(0, 4));
  const preceding = state.intelligence?.[active.id]?.annual?.filter(cycle => cycle.year === year - 1) ?? [];
  if (year > active.year && preceding.length && !preceding.some(cycle => cycle.opening?.postedAt && !cycle.voidedAt)) fail("V71_OPENING_REQUIRED");
  try { return assertOpenPeriod(state, active.id, date); } catch { return fail("CLOSED"); }
}
function validate(state: Trial, entry: JournalEntry) {
  const administration = isClosingTransfer(entry) || entry.lifecycle === "opening-carry";
  const period = administration ? financialPeriodForDate(state, entry.organizationId, entry.date) : datePeriod(state, entry.date);
  if (entry.periodId !== period.id) fail("CLOSED");
  if (administration) {
    if (entry.lines.some(line => !state.accounts.some(account => account.id === line.accountId && account.organizationId === entry.organizationId && account.postingAllowed))) fail("ACCOUNT");
  } else {
    try { assertPostingAccounts(state, entry.organizationId, entry.lines); } catch { fail("ACCOUNT"); }
  }
  if (entry.source === "OPENING" && (entry.date !== company(state).openingDate || entry.lines.some(line => {
    const type = state.accounts.find(item => item.id === line.accountId)?.type;
    return type === "REVENUE" || type === "EXPENSE";
  }))) fail("OPENING");
  if (new Set(entry.lines.map(line => line.accountId)).size < 2) fail("BALANCE");
  try { assertValidJournalLines(entry.lines); } catch { fail("BALANCE"); }
}
export function saveDraft(state: Trial, input: DraftInput) {
  const organizationId = company(state).id;
  const original = input.id ? journal(state, input.id) : undefined;
  if (original && (financeBook(state).assetEvents.some(row => row.journalId === original.id) ||
    financeBook(state).bankAdjustments.some(row => row.journalId === original.id) ||
    state.intelligence?.[organizationId]?.adjustments.some(row => row.journals.includes(original.id)) ||
    original.reference.startsWith("BRT-"))) fail("V6_LINK");
  if (original?.lifecycle) fail("V71_LINK");
  if (original && (original.status !== "DRAFT" || original.source !== input.source)) fail("STATUS");
  if (original) datePeriod(state, original.date);
  if (!original && state.journals.filter(entry => entry.organizationId === organizationId).length >= 1000) fail("LIMIT");
  if (!field(input.reference, 42) || !field(input.memo, 240) || input.lines.length < 2 ||
      input.lines.length > (input.source === "COMMERCIAL" ? operationLimits.journalLines : 24)) fail("ENTRY_FIELDS");
  const period = datePeriod(state, input.date);
  if (input.source === "OPENING" && (input.date !== company(state).openingDate || state.journals.some(item => item.organizationId === organizationId && item.source === "OPENING" && item.id !== original?.id))) fail("OPENING");
  try { assertUniqueJournalReference(state, organizationId, input.reference.trim(), original?.id); } catch { fail("REFERENCE"); }
  if (input.sourceDocumentId && !state.documents.some(doc => doc.id === input.sourceDocumentId && doc.organizationId === organizationId)) fail("DOCUMENT");
  const lines = input.lines.map(line => {
    const debitMinor = parseAmount(line.debit), creditMinor = parseAmount(line.credit);
    if ((debitMinor > 0) === (creditMinor > 0)) fail("LINE");
    return { id: id(), accountId: line.accountId, debitMinor, creditMinor, description: "" };
  });
  try { assertPostingAccounts(state, organizationId, lines); } catch { fail("ACCOUNT"); }
  const entry: JournalEntry = { id: original?.id ?? id(), organizationId, reference: input.reference.trim(), date: input.date, memo: input.memo.trim(),
    source: input.source, status: "DRAFT", lines, periodId: period.id, revision: (original?.revision ?? 0) + 1,
    createdAt: original?.createdAt ?? now(), createdByRole: "COMPANY_ACCOUNTANT", sourceDocumentId: input.sourceDocumentId || undefined };
  if (original) state.journals[state.journals.indexOf(original)] = entry; else state.journals.push(entry);
  event(state, organizationId, original ? "DRAFT_UPDATED" : "DRAFT_CREATED", entry.id);
  return entry;
}
export type JournalAction = "submit" | "approve" | "post" | "return";
export function createLifecycleDraft(state: Trial, input: { reference: string; date: string; memo: string;
  lifecycle: "annual-close" | "annual-correction" | "opening-carry" | "provision"; balances: AnnualBalance[] }) {
  const organizationId = company(state).id;
  const period = input.lifecycle === "provision" ? datePeriod(state, input.date) : financialPeriodForDate(state, organizationId, input.date);
  try { assertUniqueJournalReference(state, organizationId, input.reference); } catch { fail("REFERENCE"); }
  if (state.journals.filter(entry => entry.organizationId === organizationId).length >= 1000) fail("LIMIT");
  const entry: JournalEntry = { id: id(), organizationId, reference: input.reference, date: input.date, memo: input.memo,
    source: "MANUAL", status: "DRAFT", periodId: period.id, revision: 1, createdAt: now(), createdByRole: "COMPANY_ACCOUNTANT",
    lifecycle: input.lifecycle, lines: input.balances.filter(row => row.signed).map(({ accountId, signed }) => ({ id: id(), accountId,
      debitMinor: Math.max(signed, 0), creditMinor: Math.max(-signed, 0), description: "" })) };
  validate(state, entry);
  state.journals.push(entry);
  event(state, organizationId, "DRAFT_CREATED", entry.id);
  return entry;
}
export function transition(state: Trial, journalId: string, action: JournalAction, channel: "journal" | "commercial" | "annual" = "journal") {
  const entry = journal(state, journalId);
  if ((entry.source === "COMMERCIAL") !== (channel === "commercial")) fail("COMMERCIAL_WORKFLOW");
  if ((isClosingTransfer(entry) || entry.lifecycle === "opening-carry") !== (channel === "annual")) fail("V71_LINK");
  const expected = { submit: "DRAFT", approve: "PENDING_APPROVAL", post: "APPROVED", return: "PENDING_APPROVAL" }[action];
  const returnCommercialApproval = channel === "commercial" && action === "return" && entry.status === "APPROVED";
  if (entry.status !== expected && !returnCommercialApproval) fail("STATUS");
  if (action !== "return") validate(state, entry);
  else datePeriod(state, entry.date);
  if (action === "post" && entry.reversalOfId) {
    const original = journal(state, entry.reversalOfId);
    if (state.intelligence?.[state.companyId]?.adjustments.some(row => !row.canceled && row.sourceJournalId === original.id)) fail("V7_SOURCE");
    ensureAssetJournalAction(state, entry.id, action);
    const finance = financeBook(state);
    if (finance.settlements.some(item => item.ledger.some(row => original.lines.some(line => line.id === row.id))) ||
      finance.bankAdjustments.some(row => row.journalId === original.id &&
        finance.statements.some(statement => statement.id === row.statementId && statement.finalized))) fail("V6_BANK_MATCH");
    if (original.status !== "POSTED" || original.reversedById) fail("REVERSAL");
    original.reversedById = entry.id;
    original.reversedAt = now();
    original.status = "REVERSED";
    original.revision++;
  }
  entry.revision++;
  if (action === "submit") { entry.status = "PENDING_APPROVAL"; entry.submittedAt = now(); }
  if (action === "approve") { entry.status = "APPROVED"; entry.approvedAt = now(); entry.approvedByRole = "COMPANY_OWNER"; }
  if (action === "post") { entry.status = "POSTED"; entry.postedAt = now(); }
  if (action === "return") entry.status = "DRAFT";
  if (returnCommercialApproval) { delete entry.approvedAt; delete entry.approvedByRole; }
  event(state, entry.organizationId, entry.status, entry.id);
}
export function draftReversal(state: Trial, originalId: string, date: string, memo: string, scheduled = false) {
  const original = journal(state, originalId);
  if (original.source === "COMMERCIAL") fail("COMMERCIAL_WORKFLOW");
  if (original.lifecycle) fail("V71_LINK");
  const schedule = state.intelligence?.[state.companyId]?.reversals?.find(row => row.sourceId === originalId && !row.canceled);
  if (scheduled ? !schedule || schedule.date !== date || schedule.journalId : schedule) fail("V71_LINK");
  if (state.intelligence?.[state.companyId]?.adjustments.some(row => !row.canceled && row.sourceJournalId === original.id)) fail("V7_SOURCE");
  if (original.status !== "POSTED" || original.source === "REVERSAL" || date < original.date || !field(memo, 240) ||
    state.journals.some(entry => entry.organizationId === original.organizationId && entry.reversalOfId === originalId)) fail("REVERSAL");
  const result = saveDraft(state, { source: "MANUAL", date, memo, reference: "REV-" + id(),
    lines: original.lines.map(line => ({ accountId: line.accountId, debit: decimal(line.creditMinor), credit: decimal(line.debitMinor) })) });
  result.source = "REVERSAL";
  result.reversalOfId = originalId;
  if (scheduled) result.lifecycle = "scheduled-reversal";
  return result;
}
export function closePeriod(state: Trial, periodId: string) {
  const period = state.financialPeriods.find(item => item.id === periodId && item.organizationId === state.companyId) ?? fail("CLOSED");
  if (period.status === "CLOSED" || state.journals.some(entry => entry.periodId === period.id && ["PENDING_APPROVAL", "APPROVED"].includes(entry.status))) fail("CLOSE_PENDING");
  period.status = "CLOSED";
  period.lockedAt = now();
  event(state, period.organizationId, "PERIOD_CLOSED", period.id);
}
export function addDocument(state: Trial, kind: AttachmentKind) {
  const organizationId = company(state).id;
  if (!["invoice", "receipt"].includes(kind)) fail("DOCUMENT");
  if (state.documents.filter(doc => doc.organizationId === organizationId).length >= 12) fail("LIMIT");
  const document = { id: id(), organizationId, kind, createdAt: now() };
  state.documents.push(document);
  event(state, organizationId, "SAMPLE_ADDED");
  return document;
}
export function removeDocument(state: Trial, documentId: string) {
  if (!state.documents.some(doc => doc.organizationId === state.companyId && doc.id === documentId) ||
    state.journals.some(entry => entry.organizationId === state.companyId && entry.sourceDocumentId === documentId)) fail("DOCUMENT_LINKED");
  state.documents = state.documents.filter(doc => doc.id !== documentId);
  event(state, company(state).id, "SAMPLE_REMOVED");
}
export function findings(state: Trial) {
  return state.journals.filter(entry => entry.organizationId === state.companyId && !isPostedJournal(entry) &&
    !isClosingTransfer(entry) && entry.lifecycle !== "opening-carry").flatMap(entry => {
    const rules: string[] = [];
    try {
      assertValidJournalLines(entry.lines);
      if (new Set(entry.lines.map(line => line.accountId)).size < 2) fail("BALANCE");
    } catch { rules.push("BALANCE"); }
    try { assertPostingAccounts(state, entry.organizationId, entry.lines); } catch { rules.push("ACCOUNT"); }
    try { datePeriod(state, entry.date); } catch { rules.push("CLOSED"); }
    return rules.map(rule => ({ entry, rule, acknowledged: state.acknowledgements.some(item => item.entryId === entry.id && item.rule === rule && item.revision === entry.revision) }));
  });
}
export function acknowledge(state: Trial, entryId: string, rule: string) {
  if (!findings(state).some(item => item.entry.id === entryId && item.rule === rule && !item.acknowledged)) fail("ENTRY");
  state.acknowledgements = state.acknowledgements.filter(item => item.entryId !== entryId || item.rule !== rule);
  state.acknowledgements.push({ organizationId: state.companyId, entryId, rule, revision: journal(state, entryId).revision });
  event(state, state.companyId, "FINDING_ACKNOWLEDGED", entryId);
}
