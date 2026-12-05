import { isLedgerEntry } from "@/application/accounting/rules";
import type { AccountClass } from "@/domain/accounting/types";
import type { JournalEntry } from "@/domain/demo/types";
import { activeCompany, decimal, normal, parseAmount, saveAccount, saveDraft, transition, TrialError, type JournalAction, type Trial } from "./ledger";
import { commercialKinds, type CommercialAccount, type CommercialDocument, type CompanyCommercialBook, type DocumentInput, type InvoiceFormLine, type PartyKind, type TaxTreatment } from "./commercial-types";

const maxMinor = 10_000_000_000;
const plans: Record<CommercialAccount, [AccountClass, string]> = {
  cash: ["ASSET", "خزنة تجارية / Commercial cash"], bank: ["ASSET", "بنك تجاري / Commercial bank"],
  receivable: ["ASSET", "رقابي عملاء / Commercial receivables"], payable: ["LIABILITY", "رقابي موردين / Commercial payables"],
  sales: ["REVENUE", "مبيعات تجارية / Commercial sales"], purchases: ["EXPENSE", "مشتريات مباشرة / Direct purchases"],
  inputTax: ["ASSET", "ضريبة المشتريات / Illustrative input tax"], outputTax: ["LIABILITY", "ضريبة المبيعات / Illustrative output tax"],
};
const accountKeys = Object.keys(plans) as CommercialAccount[];
const fail = (code: string): never => { throw new TrialError(code); };
const validDate = (date: string) => /^20\d{2}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const sum = (values: number[]) => values.reduce((total, item) => total + item, 0);
const roundedRatio = (amount: number, numerator: number, denominator: number) =>
  Number((BigInt(amount) * BigInt(numerator) * BigInt(2) + BigInt(denominator)) / (BigInt(2) * BigInt(denominator)));
export const invoiceKind = (document: CommercialDocument) => document.kind === "sale" || document.kind === "purchase";
const returnKind = (document: CommercialDocument) => document.kind === "sales-credit" || document.kind === "purchase-return";
export const gross = (document: CommercialDocument) => document.netMinor + document.taxMinor;

export function commercialBook(state: Trial) {
  return activeCompany(state) ? state.commercial?.[state.companyId] : undefined;
}

export function initializeCommercial(state: Trial) {
  if (!activeCompany(state) || commercialBook(state)) fail("COMMERCIAL_SETUP");
  const existing = state.accounts.filter(account => account.organizationId === state.companyId);
  if (existing.length + accountKeys.length > 120 || accountKeys.some(key => existing.some(account => account.code === "V4-" + key.toUpperCase()))) fail("COMMERCIAL_SETUP");
  const accounts = Object.fromEntries(accountKeys.map(key => {
    const [type, name] = plans[key];
    return [key, saveAccount(state, { code: "V4-" + key.toUpperCase(), name, type, normalBalance: normal[type], postable: true, active: true,
      trialRole: key === "cash" || key === "bank" ? key : undefined }).id];
  })) as CompanyCommercialBook["accounts"];
  (state.commercial ??= {})[state.companyId] = { version: 1, rateBps: 1000, accounts, parties: [], documents: [] };
}

export function setCommercialTax(state: Trial, rate: string) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  if (!rate.trim()) fail("COMMERCIAL_FIELDS");
  const rateBps = parseAmount(rate);
  if (rateBps > 10000) fail("COMMERCIAL_FIELDS");
  book.rateBps = rateBps;
}

export function addCommercialParty(state: Trial, kind: PartyKind, name: string) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  const label = name.trim();
  if (!["customer", "supplier"].includes(kind) || !label || label.length > 80 || book.parties.length >= 120) fail("COMMERCIAL_FIELDS");
  if (book.parties.some(party => party.kind === kind && party.name.toLocaleLowerCase() === label.toLocaleLowerCase())) fail("COMMERCIAL_REFERENCE");
  const party = { id: crypto.randomUUID(), kind, name: label };
  book.parties.push(party);
  return party;
}

export function priceInvoice(inputs: InvoiceFormLine[], rateBps: number, treatment: TaxTreatment) {
  if (!inputs.length || inputs.length > 12 || !["inclusive", "exclusive", "exempt"].includes(treatment) ||
    !Number.isSafeInteger(rateBps) || rateBps < 0 || rateBps > 10000) fail("COMMERCIAL_FIELDS");
  const lines = inputs.map(({ description, units, unitPrice }) => {
    const label = description.trim();
    const priceMinor = parseAmount(unitPrice);
    if (!label || label.length > 120 || !Number.isSafeInteger(units) || units < 1 || units > 10_000 || priceMinor < 1 || units * priceMinor > maxMinor) fail("COMMERCIAL_FIELDS");
    const enteredMinor = units * priceMinor;
    const netMinor = treatment === "inclusive" ? roundedRatio(enteredMinor, 10000, 10000 + rateBps) : enteredMinor;
    const taxMinor = treatment === "inclusive" ? enteredMinor - netMinor : treatment === "exclusive" ? roundedRatio(netMinor, rateBps, 10000) : 0;
    return { description: label, units, priceMinor, netMinor, taxMinor };
  });
  const netMinor = sum(lines.map(line => line.netMinor));
  const taxMinor = sum(lines.map(line => line.taxMinor));
  if (!netMinor || netMinor + taxMinor > maxMinor) fail("COMMERCIAL_FIELDS");
  return { lines, netMinor, taxMinor };
}

export function commercialEntry(state: Trial, document: CommercialDocument) {
  return state.journals.find(entry => entry.organizationId === state.companyId && entry.id === document.journalId && entry.source === "COMMERCIAL");
}

export function postedCommercial(state: Trial, through?: string) {
  const posted = new Set(state.journals.filter(entry => entry.organizationId === state.companyId && entry.source === "COMMERCIAL" && entry.status === "POSTED").map(entry => entry.id));
  return (commercialBook(state)?.documents ?? []).filter(document => posted.has(document.journalId) && (!through || document.date <= through));
}

export function openInvoice(invoice: CommercialDocument, posted: CommercialDocument[]) {
  return gross(invoice) - sum(posted.filter(document => document.invoiceId === invoice.id).map(document => document.appliedMinor));
}

function application(state: Trial, document: CommercialDocument) {
  const posted = postedCommercial(state);
  const target = posted.find(item => item.id === document.invoiceId);
  const forSale = document.kind === "receipt" || document.kind === "sales-credit";
  if (!target || target.kind !== (forSale ? "sale" : "purchase") || target.date > document.date) return fail("COMMERCIAL_TARGET");
  const applied = posted.filter(item => item.invoiceId === target.id && item.id !== document.id);
  if (applied.some(item => item.date > document.date)) fail("COMMERCIAL_TARGET");
  const available = openInvoice(target, applied);
  if (!returnKind(document)) {
    if (document.netMinor > available) fail("COMMERCIAL_ALLOCATION");
    return { partyId: target.partyId, taxMinor: 0, appliedMinor: document.netMinor };
  }
  const priorReturns = applied.filter(returnKind);
  const netReturned = sum(priorReturns.map(item => item.netMinor));
  if (netReturned + document.netMinor > target.netMinor) fail("COMMERCIAL_ALLOCATION");
  const taxMinor = roundedRatio(netReturned + document.netMinor, target.taxMinor, target.netMinor) - sum(priorReturns.map(item => item.taxMinor));
  return { partyId: target.partyId, taxMinor, appliedMinor: Math.min(available, document.netMinor + taxMinor) };
}

export function journalEffects(book: CompanyCommercialBook, document: CommercialDocument) {
  type Effect = { accountId: string; debitMinor: number; creditMinor: number };
  const line = (account: CommercialAccount, debitMinor: number, creditMinor: number): Effect => ({ accountId: book.accounts[account], debitMinor, creditMinor });
  const { netMinor: net, taxMinor: tax, appliedMinor: allocated } = document;
  const total = gross(document), remainder = total - allocated;
  const treasury = document.treasury ?? "cash";
  const effects: Record<CommercialDocument["kind"], () => Effect[]> = {
    sale: () => [line("receivable", total, 0), line("sales", 0, net), line("outputTax", 0, tax)],
    purchase: () => [line("purchases", net, 0), line("inputTax", tax, 0), line("payable", 0, total)],
    "sales-credit": () => [line("sales", net, 0), line("outputTax", tax, 0), line("receivable", 0, allocated), line(treasury, 0, remainder)],
    "purchase-return": () => [line("payable", allocated, 0), line(treasury, remainder, 0), line("purchases", 0, net), line("inputTax", 0, tax)],
    receipt: () => [line(treasury, total, 0), line("receivable", 0, total)],
    payment: () => [line("payable", total, 0), line(treasury, 0, total)],
    transfer: () => [line(treasury === "cash" ? "bank" : "cash", total, 0), line(treasury, 0, total)],
  };
  return effects[document.kind]().filter(item => item.debitMinor || item.creditMinor);
}

export function matchesCommercialJournal(book: CompanyCommercialBook, document: CommercialDocument, entry: JournalEntry | undefined) {
  if (!entry || entry.date !== document.date || entry.reference !== "CM-" + document.id) return false;
  const expected = journalEffects(book, document);
  return expected.length === entry.lines.length && expected.every((line, index) => {
    const actual = entry.lines[index];
    return actual.accountId === line.accountId && actual.debitMinor === line.debitMinor && actual.creditMinor === line.creditMinor;
  });
}

export function createCommercialDocument(state: Trial, input: DocumentInput) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  const reference = input.reference.trim();
  if (!commercialKinds.includes(input.kind) || !reference || reference.length > 36 || !validDate(input.date) || book.documents.length >= 500) fail("COMMERCIAL_FIELDS");
  const document: CommercialDocument = {
    id: crypto.randomUUID(), journalId: "", kind: input.kind, reference, date: input.date, netMinor: 0, taxMinor: 0, appliedMinor: 0,
  };
  if ("lines" in input) {
    if (!book.parties.some(party => party.id === input.partyId && party.kind === (input.kind === "sale" ? "customer" : "supplier")) || !validDate(input.dueDate) || input.dueDate < input.date) fail("COMMERCIAL_TARGET");
    Object.assign(document, priceInvoice(input.lines, book.rateBps, input.treatment), {
      partyId: input.partyId, dueDate: input.dueDate, tax: { rateBps: book.rateBps, treatment: input.treatment },
    });
  } else {
    if (input.treasury !== "cash" && input.treasury !== "bank") fail("COMMERCIAL_FIELDS");
    document.treasury = input.treasury;
    document.netMinor = parseAmount(input.amount);
    if (!document.netMinor) fail("COMMERCIAL_FIELDS");
    if ("invoiceId" in input) {
      document.invoiceId = input.invoiceId;
      Object.assign(document, application(state, document));
    }
  }
  const supplierReference = input.kind === "purchase" || input.kind === "purchase-return";
  if (book.documents.some(item => item.kind === document.kind && item.reference.toLocaleLowerCase() === reference.toLocaleLowerCase() && (!supplierReference || item.partyId === document.partyId))) fail("COMMERCIAL_REFERENCE");
  const entry = saveDraft(state, {
    source: "COMMERCIAL", date: document.date, reference: "CM-" + document.id, memo: reference,
    lines: journalEffects(book, document).map(line => ({ accountId: line.accountId, debit: decimal(line.debitMinor), credit: decimal(line.creditMinor) })),
  });
  document.journalId = entry.id;
  book.documents.push(document);
  return document;
}

export function advanceCommercial(state: Trial, id: string, action: JournalAction) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  const document = book.documents.find(item => item.id === id) ?? fail("COMMERCIAL_TARGET");
  const entry = commercialEntry(state, document) ?? fail("COMMERCIAL_TARGET");
  if (action !== "return") {
    if (!matchesCommercialJournal(book, document, entry)) fail("COMMERCIAL_MISMATCH");
    if (document.invoiceId) {
      const current = application(state, document);
      if (current.taxMinor !== document.taxMinor || current.appliedMinor !== document.appliedMinor || current.partyId !== document.partyId) fail("COMMERCIAL_ALLOCATION");
    }
  }
  transition(state, entry.id, action, "commercial");
}

export function discardCommercialDraft(state: Trial, id: string) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  const document = book.documents.find(item => item.id === id) ?? fail("COMMERCIAL_TARGET");
  const entry = commercialEntry(state, document);
  if (entry?.status !== "DRAFT") fail("STATUS");
  book.documents = book.documents.filter(item => item.id !== id);
  state.journals = state.journals.filter(item => item.id !== document.journalId || item.organizationId !== state.companyId);
}

export function commercialReport(state: Trial, through: string) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  if (!validDate(through)) fail("COMMERCIAL_FIELDS");
  const posted = postedCommercial(state, through);
  const movements = new Map<string, number>();
  for (const entry of state.journals) {
    if (entry.organizationId !== state.companyId || !isLedgerEntry(entry) || entry.date > through) continue;
    for (const line of entry.lines) movements.set(line.accountId, (movements.get(line.accountId) ?? 0) + line.debitMinor - line.creditMinor);
  }
  const invoices = posted.filter(invoiceKind).map(document => {
    const open = openInvoice(document, posted);
    const days = Math.max(0, (Date.parse(through) - Date.parse(document.dueDate ?? document.date)) / 86_400_000);
    const bucket = days === 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4;
    return { document, open, days, bucket };
  });
  const receivable = sum(invoices.filter(item => item.document.kind === "sale").map(item => item.open));
  const payable = sum(invoices.filter(item => item.document.kind === "purchase").map(item => item.open));
  const controlReceivable = movements.get(book.accounts.receivable) ?? 0;
  const controlPayable = -(movements.get(book.accounts.payable) ?? 0);
  return { posted, invoices, receivable, payable, controlReceivable, controlPayable,
    receivableDifference: receivable - controlReceivable, payableDifference: payable - controlPayable,
    cash: movements.get(book.accounts.cash) ?? 0, bank: movements.get(book.accounts.bank) ?? 0 };
}

export function partyStatement(state: Trial, id: string, through: string) {
  const party = commercialBook(state)?.parties.find(item => item.id === id) ?? fail("COMMERCIAL_TARGET");
  let balance = 0;
  const postedAt = new Map(state.journals.filter(entry => entry.organizationId === state.companyId).map(entry => [entry.id, entry.postedAt ?? ""]));
  return commercialReport(state, through).posted.filter(item => item.partyId === id)
    .sort((a, b) => a.date.localeCompare(b.date) || (postedAt.get(a.journalId) ?? "").localeCompare(postedAt.get(b.journalId) ?? "")).map(document => {
    const amount = invoiceKind(document) ? gross(document) : -document.appliedMinor;
    balance += amount;
    const debit = party.kind === "customer" ? Math.max(0, amount) : Math.max(0, -amount);
    return { document, debit, credit: Math.abs(amount) - debit, balance };
  });
}

export function commercialFindings(state: Trial, through: string) {
  const book = commercialBook(state);
  if (!book) return [];
  const report = commercialReport(state, through);
  const issues: { rule: string; reference: string; id?: string }[] = [];
  for (const document of book.documents) {
    if (document.date > through) continue;
    const entry = commercialEntry(state, document);
    if (!matchesCommercialJournal(book, document, entry)) issues.push({ rule: "commercial-journal", reference: document.reference, id: document.id });
    else if (entry?.status === "DRAFT" && document.dueDate && document.dueDate < through) issues.push({ rule: "unposted-invoice", reference: document.reference, id: document.id });
  }
  const linked = new Set(book.documents.map(item => item.journalId));
  for (const entry of state.journals) {
    if (entry.source === "COMMERCIAL" && entry.organizationId === state.companyId && entry.date <= through && !linked.has(entry.id)) issues.push({ rule: "unlinked-journal", reference: entry.reference });
  }
  if (report.receivableDifference) issues.push({ rule: "receivable-control", reference: decimal(report.receivableDifference) });
  if (report.payableDifference) issues.push({ rule: "payable-control", reference: decimal(report.payableDifference) });
  if (report.cash < 0) issues.push({ rule: "negative-cash", reference: decimal(report.cash) });
  if (report.bank < 0) issues.push({ rule: "negative-bank", reference: decimal(report.bank) });
  return issues;
}
