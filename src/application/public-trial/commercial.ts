import { isLedgerEntry } from "@/application/accounting/rules";
import type { AccountClass } from "@/domain/accounting/types";
import type { JournalEntry } from "@/domain/demo/types";
import { activeCompany, decimal, normal, parseAmount, saveAccount, saveDraft, transition, TrialError, type JournalAction, type Trial } from "./ledger";
import { commercialKinds, type CommercialAccount, type CommercialAction, type CommercialDocument, type CompanyCommercialBook, type DocumentInput, type InvoiceFormLine, type PartyKind, type TaxTreatment } from "./commercial-types";
import { addInventoryItem, addWarehouse, appendStock, makeQuantityOrder, planStock, requireInventory, setWorkloadLimits, setupInventory, stockLocation, transitionStockOrder, verifyStockPlan } from "./inventory";
import { combineEffects, planGroup, stableStockPlan, type GroupPlan } from "./inventory-group";
import { createTradeOrder, isFulfillment, isTradeReturn, planTrade, tradeOrderStage, tradeOrders } from "./trade-operations";

const maxMinor = 10_000_000_000;
const plans: Record<CommercialAccount, [AccountClass, string]> = {
  cash: ["ASSET", "خزنة تجارية / Commercial cash"], bank: ["ASSET", "بنك تجاري / Commercial bank"],
  receivable: ["ASSET", "رقابي عملاء / Commercial receivables"], payable: ["LIABILITY", "رقابي موردين / Commercial payables"],
  sales: ["REVENUE", "مبيعات تجارية / Commercial sales"], purchases: ["EXPENSE", "مشتريات مباشرة / Direct purchases"],
  inputTax: ["ASSET", "ضريبة المشتريات / Illustrative input tax"], outputTax: ["LIABILITY", "ضريبة المبيعات / Illustrative output tax"],
  customerAdvance: ["LIABILITY", "دفعات العملاء المقدمة / Customer advances"], supplierAdvance: ["ASSET", "دفعات الموردين المقدمة / Supplier advances"],
  openingEquity: ["EQUITY", "حساب مقابل الأرصدة الافتتاحية / Opening balance equity"],
  collectionTax: ["ASSET", "تحصيل ضريبي توضيحي / Illustrative collection tax"], withholdingTax: ["LIABILITY", "استقطاع ضريبي توضيحي / Illustrative withholding"],
  customerCredit: ["LIABILITY", "مبالغ مستحقة الرد للعملاء / Customer refunds payable"],
  supplierCredit: ["ASSET", "مبالغ مستردة من الموردين / Supplier refunds receivable"],
};
const accountKeys = Object.keys(plans) as CommercialAccount[];
const fail = (code: string): never => { throw new TrialError(code); };
const validDate = (date: string) => /^20\d{2}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const sum = (values: number[]) => values.reduce((total, item) => total + item, 0);
const roundedRatio = (amount: number, numerator: number, denominator: number) =>
  Number((BigInt(amount) * BigInt(numerator) * BigInt(2) + BigInt(denominator)) / (BigInt(2) * BigInt(denominator)));
export const invoiceKind = (document: CommercialDocument) => ["sale", "purchase", "opening-receivable", "opening-payable"].includes(document.kind);
const isReceivable = (document: CommercialDocument) => document.kind === "sale" || document.kind === "opening-receivable";
const isAdvance = (document: CommercialDocument) => document.kind === "customer-advance" || document.kind === "supplier-advance";
export const isReversible = (document: CommercialDocument) => ["receipt", "payment", "transfer", "customer-advance", "supplier-advance", "apply-advance", "refund"].includes(document.kind);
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

export function upgradeCommercial(state: Trial) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  const missing = accountKeys.filter(key => !book.accounts[key]);
  const existing = state.accounts.filter(account => account.organizationId === state.companyId);
  if (existing.length + missing.length > 120 || missing.some(key => existing.some(account => account.code === "V4-" + key.toUpperCase()))) fail("COMMERCIAL_SETUP");
  for (const key of missing) {
    const [type, name] = plans[key];
    book.accounts[key] = saveAccount(state, { code: "V4-" + key.toUpperCase(), name, type, normalBalance: normal[type], postable: true, active: true }).id;
  }
}

export function setCommercialTax(state: Trial, rate: string) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  if (!rate.trim()) fail("COMMERCIAL_FIELDS");
  const rateBps = parseAmount(rate);
  if (rateBps > 10000) fail("COMMERCIAL_FIELDS");
  book.rateBps = rateBps;
}

export function setSettlementTax(state: Trial, receipt: string, payment: string) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  const receiptBps = parseAmount(receipt), paymentBps = parseAmount(payment);
  if (!receipt.trim() || !payment.trim() || receiptBps > 10000 || paymentBps > 10000) fail("COMMERCIAL_FIELDS");
  book.settlementTax = { receiptBps, paymentBps };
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

export function setPartyTerms(state: Trial, id: string, termsDays: number, creditLimit: string) {
  const party = commercialBook(state)?.parties.find(item => item.id === id) ?? fail("COMMERCIAL_TARGET");
  if (!Number.isInteger(termsDays) || termsDays < 0 || termsDays > 365) fail("COMMERCIAL_FIELDS");
  const creditLimitMinor = creditLimit.trim() ? parseAmount(creditLimit) : undefined;
  party.termsDays = termsDays;
  party.creditLimitMinor = creditLimitMinor;
}

export function defaultCommercialDue(date: string, days: number) {
  if (!validDate(date)) fail("COMMERCIAL_FIELDS");
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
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
  return gross(invoice) - sum(posted.map(document => commercialAllocations(document).filter(item => item.invoiceId === invoice.id)
    .reduce((total, item) => total + (document.kind === "reversal" ? -1 : 1) * item.amountMinor, 0)));
}

export function commercialAllocations(document: CommercialDocument) {
  return document.allocations ?? (document.invoiceId && document.appliedMinor ? [{ invoiceId: document.invoiceId, amountMinor: document.appliedMinor }] : []);
}

export function advanceRemaining(advance: CommercialDocument, posted: CommercialDocument[]) {
  const reversed = new Set(posted.filter(item => item.kind === "reversal").map(item => item.reversalOfId));
  if (reversed.has(advance.id)) return 0;
  return advance.netMinor - sum(posted.filter(item => !reversed.has(item.id)).map(item =>
    item.kind === "apply-advance" && item.advanceId === advance.id ? item.appliedMinor : item.kind === "refund" && item.refundSourceId === advance.id ? item.netMinor : 0));
}

export function refundRemaining(source: CommercialDocument, posted: CommercialDocument[]) {
  if (isAdvance(source)) return advanceRemaining(source, posted);
  if (!returnKind(source) || !source.deferRefund) return 0;
  const reversed = new Set(posted.filter(item => item.kind === "reversal").map(item => item.reversalOfId));
  return gross(source) - source.appliedMinor - sum(posted.filter(item => item.kind === "refund" && item.refundSourceId === source.id &&
    !reversed.has(item.id)).map(item => item.netMinor));
}

function refundSource(state: Trial, document: CommercialDocument) {
  const posted = postedCommercial(state).filter(item => item.id !== document.id);
  const source = posted.find(item => item.id === document.refundSourceId) ?? fail("COMMERCIAL_REFUND");
  if (source.date > document.date || document.netMinor <= 0 || document.netMinor > refundRemaining(source, posted) ||
    posted.some(item => item.date > document.date && (item.refundSourceId === source.id || item.advanceId === source.id ||
      item.reversalOfId === source.id))) fail("COMMERCIAL_REFUND");
  const account = isAdvance(source) ? source.kind === "customer-advance" ? "customerAdvance" : "supplierAdvance"
    : source.kind === "sales-credit" ? "customerCredit" : "supplierCredit";
  return { partyId: source.partyId, refundAccount: account } as const;
}

function assertCredit(state: Trial, document: CommercialDocument) {
  if (document.kind !== "sale" && document.kind !== "purchase") return;
  const limit = commercialBook(state)?.parties.find(item => item.id === document.partyId)?.creditLimitMinor;
  if (limit === undefined) return;
  const posted = postedCommercial(state).filter(item => item.id !== document.id);
  const existing = sum(posted.filter(item => invoiceKind(item) && isReceivable(item) === isReceivable(document) && item.partyId === document.partyId).map(item => openInvoice(item, posted)));
  if (existing + gross(document) > limit) fail("COMMERCIAL_CREDIT_LIMIT");
}

function validateAllocations(state: Trial, document: CommercialDocument) {
  const posted = postedCommercial(state).filter(item => item.id !== document.id);
  const allocations = commercialAllocations(document);
  const unique = new Set(allocations.map(item => item.invoiceId));
  if (!allocations.length || allocations.length > 20 || unique.size !== allocations.length) fail("COMMERCIAL_ALLOCATION");
  const targets = allocations.map(({ invoiceId, amountMinor }) => {
    const invoice = posted.find(item => item.id === invoiceId);
    if (!invoice || !invoiceKind(invoice) || invoice.date > document.date || isReceivable(invoice) !== (document.side === "customer")) return fail("COMMERCIAL_TARGET");
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || amountMinor > openInvoice(invoice, posted) ||
      posted.some(item => item.date > document.date && commercialAllocations(item).some(allocation => allocation.invoiceId === invoiceId))) fail("COMMERCIAL_ALLOCATION");
    return invoice;
  });
  if (targets.some(item => item.partyId !== targets[0].partyId) || sum(allocations.map(item => item.amountMinor)) !== document.netMinor) fail("COMMERCIAL_ALLOCATION");
  if (document.advanceId) {
    const advance = posted.find(item => item.id === document.advanceId);
    if (!advance || !isAdvance(advance) || advance.partyId !== targets[0].partyId || advance.date > document.date ||
      document.netMinor > advanceRemaining(advance, posted) || posted.some(item => item.advanceId === advance.id && item.date > document.date)) fail("COMMERCIAL_ALLOCATION");
  }
  return targets[0].partyId;
}

function reversalSource(state: Trial, document: CommercialDocument) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  const original = postedCommercial(state).find(item => item.id === document.reversalOfId);
  if (!original || !isReversible(original) || original.date > document.date ||
    book.documents.some(item => item.id !== document.id && item.reversalOfId === original.id)) return fail("COMMERCIAL_REVERSAL");
  if (isAdvance(original) && advanceRemaining(original, postedCommercial(state, document.date)) !== original.netMinor) fail("COMMERCIAL_REVERSAL");
  if (isAdvance(original) && postedCommercial(state).some(item => item.advanceId === original.id && item.date > document.date)) fail("COMMERCIAL_REVERSAL");
  if (original.kind === "refund" && postedCommercial(state).some(item => item.date > original.date &&
    (item.reversalOfId === original.refundSourceId || (item.date > document.date &&
      (item.advanceId === original.refundSourceId || item.refundSourceId === original.refundSourceId))))) fail("COMMERCIAL_REVERSAL");
  const ids = new Set(commercialAllocations(original).map(item => item.invoiceId));
  if (postedCommercial(state).some(item => item.date > document.date && commercialAllocations(item).some(allocation => ids.has(allocation.invoiceId)))) fail("COMMERCIAL_REVERSAL");
  return original;
}

function application(state: Trial, document: CommercialDocument) {
  const posted = postedCommercial(state);
  const target = posted.find(item => item.id === document.invoiceId);
  const forSale = document.kind === "receipt" || document.kind === "sales-credit";
  if (!target || !invoiceKind(target) || isReceivable(target) !== forSale || (returnKind(document) && target.kind !== (forSale ? "sale" : "purchase")) || target.date > document.date) return fail("COMMERCIAL_TARGET");
  const applied = posted.filter(item => item.id !== document.id && (item.invoiceId === target.id || commercialAllocations(item).some(allocation => allocation.invoiceId === target.id)));
  if (applied.some(item => item.date > document.date)) fail("COMMERCIAL_TARGET");
  const available = openInvoice(target, applied);
  if (!returnKind(document)) {
    if (document.netMinor > available) fail("COMMERCIAL_ALLOCATION");
    return { partyId: target.partyId, taxMinor: 0, appliedMinor: document.netMinor };
  }
  const priorReturns = applied.filter(returnKind);
  if (target.operation && !document.operation) fail("TRADE_RETURN_REQUIRED");
  if ((target.stock && !document.stock) || (target.group && !document.group)) fail("STOCK_RETURN_REQUIRED");
  const netReturned = sum(priorReturns.map(item => item.netMinor));
  if (netReturned + document.netMinor > target.netMinor) fail("COMMERCIAL_ALLOCATION");
  const returnedTax = sum(priorReturns.map(item => item.taxMinor));
  const taxMinor = document.operation?.tax ?? document.group?.tax ?? document.stock?.tax ??
    (roundedRatio(netReturned + document.netMinor, target.taxMinor, target.netMinor) - returnedTax);
  if (taxMinor + returnedTax > target.taxMinor || (netReturned + document.netMinor === target.netMinor && taxMinor + returnedTax !== target.taxMinor)) fail("COMMERCIAL_ALLOCATION");
  return { partyId: target.partyId, taxMinor, appliedMinor: Math.min(available, document.netMinor + taxMinor) };
}

export function journalEffects(book: CompanyCommercialBook, document: CommercialDocument): { accountId: string; debitMinor: number; creditMinor: number }[] {
  type Effect = { accountId: string; debitMinor: number; creditMinor: number };
  const line = (account: CommercialAccount, debitMinor: number, creditMinor: number): Effect => ({
    accountId: book.accounts[account] ?? (debitMinor || creditMinor ? fail("COMMERCIAL_UPGRADE") : ""), debitMinor, creditMinor,
  });
  const { netMinor: net, taxMinor: tax, appliedMinor: allocated } = document;
  const total = gross(document), remainder = total - allocated;
  const treasury = document.treasury ?? "cash";
  const withheld = document.withheldMinor ?? 0;
  if (document.operation) {
    const combined = [...document.operation.effects];
    if (document.kind === "sales-credit") combined.push(line("receivable", 0, allocated), line(document.deferRefund ? "customerCredit" : treasury, 0, remainder));
    if (document.kind === "purchase-return") combined.push(line("payable", allocated, 0), line(document.deferRefund ? "supplierCredit" : treasury, remainder, 0));
    return combineEffects(combined);
  }
  if (document.group) {
    const balance: Effect[] = [];
    if (document.kind === "purchase") balance.push(line("payable", 0, total));
    if (document.kind === "sale") balance.push(line("receivable", total, 0));
    if (document.kind === "sales-credit") balance.push(line("receivable", 0, allocated), line(treasury, 0, remainder));
    if (document.kind === "purchase-return") balance.push(line("payable", allocated, 0), line(treasury, remainder, 0));
    return combineEffects([...document.group.effects, ...balance]);
  }
  if (document.stock) {
    const stock = document.stock;
    const control: Effect[] = [];
    if (document.kind === "purchase") control.push(line("inputTax", stock.input.recoverable === false ? 0 : tax, 0), line("payable", 0, total));
    if (document.kind === "sale") control.push(line("receivable", total, 0), line("outputTax", 0, tax));
    if (document.kind === "sales-credit") control.push(line("outputTax", tax, 0), line("receivable", 0, allocated), line(treasury, 0, remainder));
    if (document.kind === "purchase-return") control.push(line("payable", allocated, 0), line(treasury, remainder, 0),
      line("inputTax", 0, stock.input.recoverable === false ? 0 : tax));
    return [...stock.effects, ...control].filter(item => item.debitMinor || item.creditMinor);
  }
  const effects: Record<CommercialDocument["kind"], () => Effect[]> = {
    "stock-movement": () => fail("STOCK_SOURCE"),
    sale: () => [line("receivable", total, 0), line("sales", 0, net), line("outputTax", 0, tax)],
    purchase: () => [line("purchases", net, 0), line("inputTax", tax, 0), line("payable", 0, total)],
    "sales-credit": () => [line("sales", net, 0), line("outputTax", tax, 0), line("receivable", 0, allocated), line(document.deferRefund ? "customerCredit" : treasury, 0, remainder)],
    "purchase-return": () => [line("payable", allocated, 0), line(document.deferRefund ? "supplierCredit" : treasury, remainder, 0), line("purchases", 0, net), line("inputTax", 0, tax)],
    receipt: () => [line(treasury, total - withheld, 0), line("collectionTax", withheld, 0), line("receivable", 0, total)],
    payment: () => [line("payable", total, 0), line(treasury, 0, total - withheld), line("withholdingTax", 0, withheld)],
    transfer: () => [line(treasury === "cash" ? "bank" : "cash", total, 0), line(treasury, 0, total)],
    "opening-receivable": () => [line("receivable", total, 0), line("openingEquity", 0, total)],
    "opening-payable": () => [line("openingEquity", total, 0), line("payable", 0, total)],
    "customer-advance": () => [line(treasury, total, 0), line("customerAdvance", 0, total)],
    "supplier-advance": () => [line("supplierAdvance", total, 0), line(treasury, 0, total)],
    "apply-advance": () => document.side === "customer" ? [line("customerAdvance", total, 0), line("receivable", 0, total)] : [line("payable", total, 0), line("supplierAdvance", 0, total)],
    refund: () => {
      const account = document.refundAccount ?? fail("COMMERCIAL_REFUND");
      return account.startsWith("customer") ? [line(account, total, 0), line(treasury, 0, total)] : [line(treasury, total, 0), line(account, 0, total)];
    },
    reversal: () => {
      const source = book.documents.find(item => item.id === document.reversalOfId);
      if (!source || !isReversible(source)) return fail("COMMERCIAL_REVERSAL");
      return journalEffects(book, source).map(item => ({ accountId: item.accountId, debitMinor: item.creditMinor, creditMinor: item.debitMinor }));
    },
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
    const party = book.parties.find(party => party.id === input.partyId && party.kind === (input.kind === "sale" ? "customer" : "supplier")) ?? fail("COMMERCIAL_TARGET");
    const dueDate = input.dueDate || defaultCommercialDue(input.date, party.termsDays ?? 0);
    if (!validDate(dueDate) || dueDate < input.date) fail("COMMERCIAL_TARGET");
    Object.assign(document, priceInvoice(input.lines, book.rateBps, input.treatment), {
      partyId: input.partyId, dueDate, tax: { rateBps: book.rateBps, treatment: input.treatment },
    });
    assertCredit(state, document);
  } else if ("reversalOfId" in input) {
    document.reversalOfId = input.reversalOfId;
    const source = reversalSource(state, document);
    Object.assign(document, { netMinor: source.netMinor, partyId: source.partyId, treasury: source.treasury, allocations: commercialAllocations(source), appliedMinor: source.appliedMinor });
  } else if ("allocations" in input) {
    document.allocations = input.allocations.map(item => ({ invoiceId: item.invoiceId, amountMinor: parseAmount(item.amount) }));
    document.netMinor = sum(document.allocations.map(item => item.amountMinor));
    if (document.netMinor < 1 || document.netMinor > maxMinor) fail("COMMERCIAL_FIELDS");
    document.appliedMinor = document.netMinor;
    if ("advanceId" in input) {
      const advance = postedCommercial(state).find(item => item.id === input.advanceId && isAdvance(item)) ?? fail("COMMERCIAL_TARGET");
      document.advanceId = advance.id;
      document.side = advance.kind === "customer-advance" ? "customer" : "supplier";
    } else {
      document.treasury = input.treasury;
      document.side = input.kind === "receipt" ? "customer" : "supplier";
    }
    document.partyId = validateAllocations(state, document);
  } else {
    document.netMinor = parseAmount(input.amount);
    if (!document.netMinor) fail("COMMERCIAL_FIELDS");
    if ("deferRefund" in input) document.deferRefund = input.deferRefund;
    if ("refundSourceId" in input) {
      document.refundSourceId = input.refundSourceId;
      Object.assign(document, refundSource(state, document));
    }
    if ("partyId" in input) {
      const side = input.kind === "opening-receivable" || input.kind === "customer-advance" ? "customer" : "supplier";
      if (!book.parties.some(item => item.id === input.partyId && item.kind === side)) fail("COMMERCIAL_TARGET");
      document.partyId = input.partyId;
      if ("dueDate" in input) {
        if (input.date !== activeCompany(state)?.openingDate || !validDate(input.dueDate)) fail("COMMERCIAL_TARGET");
        document.dueDate = input.dueDate;
      }
    }
    if ("treasury" in input) document.treasury = input.treasury;
    if ("invoiceId" in input) {
      document.invoiceId = input.invoiceId;
      Object.assign(document, application(state, document));
    }
  }
  if ("treasury" in input) {
    if (input.treasury !== "cash" && input.treasury !== "bank") fail("COMMERCIAL_FIELDS");
  }
  if ("withTax" in input && input.withTax) {
    document.settlementRateBps = (input.kind === "receipt" ? book.settlementTax?.receiptBps : book.settlementTax?.paymentBps) ?? 0;
    document.withheldMinor = roundedRatio(document.netMinor, document.settlementRateBps, 10000);
  }
  const supplierReference = input.kind === "purchase" || input.kind === "purchase-return";
  storeCommercialDraft(state, book, document, supplierReference);
  return document;
}

function storeCommercialDraft(state: Trial, book: CompanyCommercialBook, document: CommercialDocument, supplierReference: boolean) {
  const { reference } = document;
  if (book.documents.some(item => item.kind === document.kind && item.reference.toLocaleLowerCase() === reference.toLocaleLowerCase() && (!supplierReference || item.partyId === document.partyId))) fail("COMMERCIAL_REFERENCE");
  const entry = saveDraft(state, {
    source: "COMMERCIAL", date: document.date, reference: "CM-" + document.id, memo: reference,
    lines: journalEffects(book, document).map(line => ({ accountId: line.accountId, debit: decimal(line.debitMinor), credit: decimal(line.creditMinor) })),
  });
  document.journalId = entry.id;
  book.documents.push(document);
}

export function createStockDocument(state: Trial, command: Extract<CommercialAction, { action: "stock-invoice" | "stock-order" }>) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  const { input, date, reference } = command;
  const id = crypto.randomUUID();
  if (book.documents.length >= 500) fail("COMMERCIAL_FIELDS");
  const stock = planStock(state, input, date, reference, id, book.rateBps);
  const priced = input.kind === "sale" || input.kind === "purchase";
  const returning = input.kind === "sales-credit" || input.kind === "purchase-return";
  if ((priced || returning) !== (command.action === "stock-invoice")) fail("STOCK_SOURCE");
  if (!priced && !returning && !stock.effects.length) {
    makeQuantityOrder(state, id, stock);
    return id;
  }
  const document: CommercialDocument = { id, journalId: "", kind: "stock-movement", date, reference: stock.reference,
    netMinor: stock.net || stock.cost, taxMinor: stock.tax, appliedMinor: 0, stock };
  if (command.action === "stock-invoice") {
    if (input.kind === "sale" || input.kind === "purchase") {
      document.kind = input.kind;
      const party = book.parties.find(item => item.id === command.partyId && item.kind === (input.kind === "sale" ? "customer" : "supplier")) ?? fail("COMMERCIAL_TARGET");
      const dueDate = command.dueDate || defaultCommercialDue(date, party.termsDays ?? 0);
      if (!validDate(dueDate) || dueDate < date) fail("COMMERCIAL_TARGET");
      document.partyId = party.id;
      document.dueDate = dueDate;
      const item = requireInventory(state).items.find(item => item.id === input.itemId)!;
      document.tax = { rateBps: book.rateBps, treatment: item.tax };
      assertCredit(state, document);
    } else if (input.kind === "sales-credit" || input.kind === "purchase-return") {
      document.kind = input.kind;
      document.invoiceId = input.originalId;
      document.treasury = command.treasury ?? "cash";
      const original = requireInventory(state).events.find(event => event.id === input.originalId)!;
      stock.input = { ...stock.input, recoverable: original.input.recoverable };
      Object.assign(document, application(state, document));
    }
  }
  storeCommercialDraft(state, book, document, document.kind === "purchase" || document.kind === "purchase-return");
  return id;
}

export function createGroupDocument(state: Trial, command: Extract<CommercialAction, { action: "stock-group" }>) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  const source = command.document, reference = command.reference.trim(), date = command.date;
  if (!reference || reference.length > 36 || book.documents.length >= 500 || !validDate(date)) fail("COMMERCIAL_FIELDS");
  const group = planGroup(state, book, source, date, reference, source.rows.map(() => crypto.randomUUID()), book.rateBps, postedCommercial(state));
  const id = crypto.randomUUID();
  if (source.kind === "count" && !group.effects.length) {
    makeQuantityOrder(state, id, group.rows[0].event!.plan, group);
    return id;
  }
  const document: CommercialDocument = { id, kind: source.kind === "count" ? "stock-movement" : source.kind,
    reference, date, journalId: "", netMinor: source.kind === "count" ? group.cost : group.net, taxMinor: group.tax, appliedMinor: 0, group };
  if ("partyId" in source) {
    const party = book.parties.find(item => item.id === source.partyId && item.kind === (source.kind === "sale" ? "customer" : "supplier")) ?? fail("COMMERCIAL_TARGET");
    const dueDate = source.dueDate || defaultCommercialDue(date, party.termsDays ?? 0);
    if (!validDate(dueDate) || dueDate < date) fail("COMMERCIAL_TARGET");
    document.partyId = party.id;
    document.dueDate = dueDate;
    assertCredit(state, document);
  } else if ("originalId" in source) {
    document.invoiceId = source.originalId;
    document.treasury = source.treasury;
    Object.assign(document, application(state, document));
  }
  storeCommercialDraft(state, book, document, document.kind === "purchase" || document.kind === "purchase-return");
  return id;
}

function recheckGroup(state: Trial, group: GroupPlan, date: string, reference: string) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  const current = planGroup(state, book, group.source, date, reference, group.rows.map(row => row.event?.id ?? ""), group.rateBps, postedCommercial(state));
  if (stableStockPlan(current) !== stableStockPlan(group)) fail("STOCK_REVIEW_AGAIN");
}

function setupTrade(state: Trial) {
  const book = requireInventory(state);
  if (book.tradeAccounts) return;
  const add = (base: string, name: string, type: AccountClass) => {
    let available = base;
    for (let suffix = 2; state.accounts.some(row => row.organizationId === state.companyId && row.code === available); suffix++) available = base + "-" + suffix;
    return saveAccount(state, { code: available, name, type, normalBalance: normal[type], active: true, postable: true }).id;
  };
  book.tradeAccounts = {
    grni: add("TRD-210", "بضاعة مستلمة غير مفوترة / Goods received not invoiced", "LIABILITY"),
    delivered: add("TRD-135", "تكلفة تسليم معلقة / Delivered cost clearing", "ASSET"),
    priceVariance: add("TRD-525", "فروق أسعار المشتريات / Purchase price variance", "EXPENSE"),
  };
}

export function createTradeDocument(state: Trial, command: Extract<CommercialAction, { action: "trade-document" }>) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  const reference = command.reference.trim(), date = command.date, input = command.input;
  if (!reference || reference.length > 36 || !validDate(date) || book.documents.length >= 500) fail("TRADE_FIELDS");
  const operation = planTrade(state, book, input, date, reference, input.lines.map(() => crypto.randomUUID()), postedCommercial(state), book.rateBps);
  const order = tradeOrders(state).find(row => row.id === input.orderId)!;
  const fulfillment = isFulfillment(input);
  const document: CommercialDocument = { id: crypto.randomUUID(), journalId: "", reference, date, partyId: fulfillment ? undefined : order.partyId,
    kind: fulfillment ? "stock-movement" : input.kind === "supplier-invoice" ? "purchase" : input.kind === "supplier-return" ? "purchase-return" :
      input.kind === "customer-return" ? "sales-credit" : "sale",
    netMinor: fulfillment ? sum(operation.rows.map(row => row.carrying)) : operation.net,
    taxMinor: operation.tax, appliedMinor: 0, operation };
  if (isTradeReturn(input)) {
    document.invoiceId = input.invoiceId;
    document.treasury = input.treasury;
    document.deferRefund = input.deferRefund;
    Object.assign(document, application(state, document));
  } else if (!fulfillment) {
    const party = book.parties.find(row => row.id === order.partyId) ?? fail("COMMERCIAL_TARGET");
    document.dueDate = defaultCommercialDue(date, party.termsDays ?? 0);
    if (!validDate(document.dueDate)) fail("TRADE_FIELDS");
    assertCredit(state, document);
  }
  storeCommercialDraft(state, book, document, document.kind === "purchase" || document.kind === "purchase-return");
  return document.id;
}

export function advanceCommercial(state: Trial, id: string, action: JournalAction) {
  const book = commercialBook(state) ?? fail("COMMERCIAL_SETUP");
  const document = book.documents.find(item => item.id === id) ?? fail("COMMERCIAL_TARGET");
  const entry = commercialEntry(state, document) ?? fail("COMMERCIAL_TARGET");
  if (document.operation && entry.status === "POSTED") fail("STATUS");
  if ((document.stock || document.group) && entry.status === "POSTED") fail("STATUS");
  if (action !== "return") {
    if (document.stock) verifyStockPlan(state, document.stock, id, document.tax?.rateBps ?? book.rateBps);
    if (document.group) recheckGroup(state, document.group, document.date, document.reference);
    if (document.operation) {
      const { input, rows, rateBps } = document.operation;
      const next = planTrade(state, book, input, document.date, document.reference, rows.map(row => row.event?.id ?? ""), postedCommercial(state), rateBps);
      if (stableStockPlan(next) !== stableStockPlan(document.operation)) fail("STOCK_REVIEW_AGAIN");
    }
    if (!matchesCommercialJournal(book, document, entry)) fail("COMMERCIAL_MISMATCH");
    assertCredit(state, document);
    if (document.reversalOfId) reversalSource(state, document);
    else if (document.refundSourceId) {
      const current = refundSource(state, document);
      if (current.partyId !== document.partyId || current.refundAccount !== document.refundAccount) fail("COMMERCIAL_REFUND");
    }
    else if (document.allocations) {
      if (validateAllocations(state, document) !== document.partyId) fail("COMMERCIAL_ALLOCATION");
    } else if (document.invoiceId) {
      const current = application(state, document);
      if (current.taxMinor !== document.taxMinor || current.appliedMinor !== document.appliedMinor || current.partyId !== document.partyId) fail("COMMERCIAL_ALLOCATION");
    }
  }
  transition(state, entry.id, action, "commercial");
  if (action === "post" && document.stock) appendStock(state, id, document.stock, entry.id);
  if (action === "post" && document.group) {
    for (const row of document.group.rows) if (row.event) appendStock(state, row.event.id, row.event.plan, entry.id, document.id);
  }
  if (action === "post" && document.operation) {
    for (const row of document.operation.rows) if (row.event) appendStock(state, row.event.id, row.event.plan, entry.id, document.id);
  }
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
  const receivable = sum(invoices.filter(item => isReceivable(item.document)).map(item => item.open));
  const payable = sum(invoices.filter(item => !isReceivable(item.document)).map(item => item.open));
  const controlReceivable = movements.get(book.accounts.receivable) ?? 0;
  const controlPayable = -(movements.get(book.accounts.payable) ?? 0);
  const advances = posted.filter(isAdvance).map(document => ({ document, open: advanceRemaining(document, posted) }));
  const expected = new Map<string, number>();
  for (const document of posted) for (const line of journalEffects(book, document)) expected.set(line.accountId, (expected.get(line.accountId) ?? 0) + line.debitMinor - line.creditMinor);
  const taxChecks = (["inputTax", "outputTax", "collectionTax", "withholdingTax"] as const).flatMap(account => {
    const id = book.accounts[account];
    if (!id) return [];
    const subledger = expected.get(id) ?? 0, ledger = movements.get(id) ?? 0;
    return [{ account, subledger, ledger, difference: subledger - ledger }];
  });
  const advanceChecks = (["customerAdvance", "supplierAdvance"] as const).flatMap(account => {
    const id = book.accounts[account];
    if (!id) return [];
    const customer = account === "customerAdvance";
    const subledger = sum(advances.filter(item => item.document.kind === (customer ? "customer-advance" : "supplier-advance")).map(item => item.open));
    const ledger = (movements.get(id) ?? 0) * (customer ? -1 : 1);
    return [{ account, subledger, ledger, difference: subledger - ledger }];
  });
  const refundChecks = (["customerCredit", "supplierCredit"] as const).flatMap(account => {
    const id = book.accounts[account];
    if (!id) return [];
    const customer = account === "customerCredit";
    const expected = sum(posted.filter(item => item.kind === (customer ? "sales-credit" : "purchase-return") && item.deferRefund)
      .map(item => refundRemaining(item, posted)));
    const actual = (movements.get(id) ?? 0) * (customer ? -1 : 1);
    return [{ account, subledger: expected, ledger: actual, difference: expected - actual }];
  });
  return { posted, invoices, advances, taxChecks, advanceChecks, refundChecks, receivable, payable, controlReceivable, controlPayable,
    receivableDifference: receivable - controlReceivable, payableDifference: payable - controlPayable,
    cash: movements.get(book.accounts.cash) ?? 0, bank: movements.get(book.accounts.bank) ?? 0 };
}

export function partyStatement(state: Trial, id: string, through: string) {
  const party = commercialBook(state)?.parties.find(item => item.id === id) ?? fail("COMMERCIAL_TARGET");
  let balance = 0;
  const postedAt = new Map(state.journals.filter(entry => entry.organizationId === state.companyId).map(entry => [entry.id, entry.postedAt ?? ""]));
  return commercialReport(state, through).posted.filter(item => item.partyId === id)
    .sort((a, b) => a.date.localeCompare(b.date) || (postedAt.get(a.journalId) ?? "").localeCompare(postedAt.get(b.journalId) ?? "")).map(document => {
    const amount = invoiceKind(document) ? gross(document) : document.kind === "reversal" ? document.appliedMinor : -document.appliedMinor;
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
  for (const item of [...report.taxChecks, ...report.advanceChecks, ...report.refundChecks]) if (item.difference) issues.push({ rule: "commercial-control", reference: `${item.account} · ${decimal(item.difference)}` });
  if (report.cash < 0) issues.push({ rule: "negative-cash", reference: decimal(report.cash) });
  if (report.bank < 0) issues.push({ rule: "negative-bank", reference: decimal(report.bank) });
  return issues;
}

export function runCommercialAction(state: Trial, command: CommercialAction) {
  switch (command.action) {
    case "stock-limits": setWorkloadLimits(state, command.limits); break;
    case "trade-setup": setupTrade(state); break;
    case "trade-order": return createTradeOrder(state, commercialBook(state) ?? fail("COMMERCIAL_SETUP"), command);
    case "trade-order-stage": return tradeOrderStage(state, command, postedCommercial(state));
    case "trade-document": return createTradeDocument(state, command);
    case "stock-access": {
      const inventory = requireInventory(state);
      if (!inventory.warehouses.some(row => row.id === command.warehouseId)) fail("STOCK_SCOPE");
      const scope = ((inventory.scopedUsers ??= {})[command.userId] ??= {});
      scope[command.warehouseId] = [...new Set(command.grants)];
      return command.warehouseId;
    }
    case "stock-setup":
      if (!commercialBook(state)) fail("COMMERCIAL_SETUP");
      setupInventory(state, command.method);
      break;
    case "stock-item": return addInventoryItem(state, command.item, commercialBook(state)?.accounts.sales ?? "");
    case "stock-warehouse": return addWarehouse(state, command.code, command.name, command.location);
    case "stock-active": stockLocation(state, command.target, command.id, command.active); return command.id;
    case "stock-order":
    case "stock-invoice": return createStockDocument(state, command);
    case "stock-group": return createGroupDocument(state, command);
    case "stock-transition": return transitionStockOrder(state, command, group => {
      const plan = requireInventory(state).orders.find(order => order.id === command.id)!.plan;
      recheckGroup(state, group, plan.date, plan.reference);
    });
    case "initialize": initializeCommercial(state); break;
    case "upgrade": upgradeCommercial(state); break;
    case "add-party": return addCommercialParty(state, command.kind, command.name).id;
    case "party-terms": setPartyTerms(state, command.id, command.termsDays, command.creditLimit); return command.id;
    case "tax": setCommercialTax(state, command.rate); break;
    case "settlement-tax": setSettlementTax(state, command.receipt, command.payment); break;
    case "create": return createCommercialDocument(state, command.document).id;
    default: {
      const document = commercialBook(state)?.documents.find(item => item.id === command.id) ?? fail("COMMERCIAL_TARGET");
      if (commercialEntry(state, document)?.revision !== command.version) fail("STALE");
      if (command.action === "discard") discardCommercialDraft(state, command.id);
      else advanceCommercial(state, command.id, command.action);
      return command.id;
    }
  }
  return "";
}
