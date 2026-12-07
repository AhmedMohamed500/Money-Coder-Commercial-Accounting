import { buildReportCenter } from "@/application/demo/report-center";
import { statementBalance } from "@/application/demo/reporting";
import { financeBook, scopedAccount } from "./finance-book";
import { commercialBook, commercialEntry, commercialReport, postedCommercial } from "./commercial";
import { annualCycles, annualSpan, yearEnd } from "./annual-close";
import { inventoryReport } from "./inventory-reports";
import { dayOffset } from "./v6-math";
import { checkedSpan, intelligence, netLine, postedEntries, reportPeriod, required, scopedAccounts, sumMinor, writeIntelligence, type FlowGroup, type Span } from "./v7-book";
import type { Trial } from "./ledger";

export const flowGroups = ["operating", "investing", "financing"] as const;
export function setCashAccounts(state: Trial, ids: string[]) {
  required(ids.length > 0 && new Set(ids).size === ids.length && ids.length <= 30);
  for (const id of ids) scopedAccount(state, id, "ASSET", "DEBIT");
  writeIntelligence(state).cashAccounts = ids;
}
export function setFlowClassification(state: Trial, kind: "account" | "journal", id: string, group: FlowGroup | "") {
  const book = intelligence(state);
  required((group === "" || flowGroups.includes(group)) && (kind === "account"
    ? !book.cashAccounts.includes(id) && scopedAccounts(state).some(account => account.id === id)
    : postedEntries(state, "9999-12-31").some(entry => entry.id === id && entry.source !== "OPENING")));
  const writable = writeIntelligence(state);
  const mapping = kind === "account" ? writable.flowMappings : writable.flowOverrides;
  if (group) mapping[id] = group;
  else delete mapping[id];
}

export function cashFlowStatement(state: Trial, span: Span) {
  checkedSpan(state, span);
  const fromYear = span.from.slice(0, 4);
  const archived = fromYear === span.through.slice(0, 4) ? annualCycles(state).find(row => row.year === Number(fromYear) && row.closing.postedAt && !row.voidedAt)?.archive : undefined;
  const book = archived?.settings ?? intelligence(state);
  const cash = new Set(book.cashAccounts);
  const accounts = new Map(scopedAccounts(state).map(row => [row.id, row]));
  const depreciation = new Set(financeBook(state).assetEvents.filter(row => row.kind === "depreciation").map(row => row.journalId));
  const cashTotal = (lines: Parameters<typeof netLine>[0][]) => sumMinor(lines.filter(line => cash.has(line.accountId)).map(netLine));
  const data = buildReportCenter(state, state.companyId, reportPeriod(state, span));
  let opening = 0, depreciationAdjustment = 0, otherNonCashAdjustment = 0, operatingTiming = 0, nonOperatingResult = 0;
  const entries = data.ledgerEntries.filter(entry => !isClosingTransfer(entry)).flatMap(entry => {
    const cashMotion = cashTotal(entry.lines);
    if (entry.date < span.from || entry.source === "OPENING") {
      opening = sumMinor([opening, cashMotion]);
      return [];
    }
    const profitImpact = -sumMinor(entry.lines.filter(line => {
      const account = accounts.get(line.accountId);
      return account?.type === "REVENUE" || account?.type === "EXPENSE";
    }).map(netLine));
    const otherLines = entry.lines.filter(line => !cash.has(line.accountId));
    const cashSides = new Set(entry.lines.filter(line => cash.has(line.accountId)).map(line => Math.sign(netLine(line))));
    if (!cashSides.size) {
      if (depreciation.has(entry.reversalOfId ?? entry.id)) depreciationAdjustment = sumMinor([depreciationAdjustment, -profitImpact]);
      else otherNonCashAdjustment = sumMinor([otherNonCashAdjustment, -profitImpact]);
      return [];
    }
    if (!otherLines.length && !cashMotion) return [];
    const mapped = new Set(otherLines.map(line => book.flowMappings[line.accountId]));
    const classification = cashSides.size > 1 ? undefined : book.flowOverrides[entry.id] ??
      (entry.reversalOfId ? book.flowOverrides[entry.reversalOfId] : undefined) ?? (mapped.size === 1 ? [...mapped][0] : undefined);
    if (classification === "operating") operatingTiming = sumMinor([operatingTiming, cashMotion, -profitImpact]);
    else if (classification) nonOperatingResult = sumMinor([nonOperatingResult, -profitImpact]);
    return [{ entry, classification, minor: cashMotion, mixed: cashSides.size > 1 }];
  });
  const categories = flowGroups.map(group => ({ group, minor: sumMinor(entries.filter(row => row.classification === group).map(row => row.minor)) }));
  const unclassified = entries.filter(row => !row.classification);
  const closing = sumMinor(data.position.filter(row => cash.has(row.account.id)).map(row => row.rawBalanceMinor));
  const net = sumMinor(entries.map(row => row.minor));
  const difference = sumMinor([opening, net, -closing]);
  const indirect = sumMinor([data.statements.profitMinor, depreciationAdjustment, otherNonCashAdjustment, operatingTiming, nonOperatingResult]);
  const ready = cash.size > 0 && unclassified.length === 0 && difference === 0;
  return { opening, closing, net, difference, entries, categories, unclassified, ready, directOperating: categories[0].minor,
    indirect: ready ? { profit: data.statements.profitMinor, depreciationAdjustment, otherNonCashAdjustment, operatingTiming, nonOperatingResult,
      operating: indirect, difference: indirect - categories[0].minor } : undefined };
}

export function equityStatement(state: Trial, span: Span) {
  const data = buildReportCenter(state, state.companyId, reportPeriod(state, span));
  const previous = dayOffset(span.from, -1);
  const first = span.from === state.companies.find(company => company.id === state.companyId)?.openingDate;
  const openingPeriod = first ? undefined : reportPeriod(state, { from: state.companies.find(company => company.id === state.companyId)!.openingDate, through: previous });
  const openingNetResult = openingPeriod ? buildReportCenter(state, state.companyId, openingPeriod).currentProfitInEquityMinor : 0;
  const equityIds = new Set(data.position.filter(row => row.account.type === "EQUITY").map(row => row.account.id));
  const openingLines = data.periodEntries.filter(entry => entry.source === "OPENING").flatMap(entry => entry.lines);
  const rows = data.trial.filter(row => equityIds.has(row.account.id)).map(row => {
    const carry = openingLines.filter(line => line.accountId === row.account.id);
    const debit = sumMinor(carry.map(line => line.debitMinor)), credit = sumMinor(carry.map(line => line.creditMinor));
    return { account: row.account, opening: row.openingCreditMinor - row.openingDebitMinor + credit - debit,
      increases: row.movementCreditMinor - credit, decreases: row.movementDebitMinor - debit, closing: row.closingCreditMinor - row.closingDebitMinor };
  });
  const opening = sumMinor([...rows.map(row => row.opening), openingNetResult]);
  const transfer = -sumMinor(data.periodEntries.filter(isClosingTransfer).flatMap(entry => entry.lines.filter(line => equityIds.has(line.accountId)).map(netLine)));
  const movement = sumMinor([...rows.map(row => row.increases - row.decreases), data.statements.profitMinor, -transfer]);
  const closing = data.statements.equityMinor;
  return { opening, openingNetResult, movement, closing, difference: sumMinor([opening, movement, -closing]), rows, profit: data.statements.profitMinor, transfer };
}

export function financialIndicators(state: Trial, span: Span) {
  const data = buildReportCenter(state, state.companyId, reportPeriod(state, span));
  const company = state.companies.find(row => row.id === state.companyId)!;
  const before = dayOffset(span.from, -1);
  const previous = before >= company.openingDate
    ? buildReportCenter(state, state.companyId, reportPeriod(state, { from: company.openingDate, through: before })).statements : undefined;
  const ratio = (numerator: number, denominator: number | undefined) => denominator !== undefined && denominator > 0 ? numerator / denominator : null;
  const group = (rows: typeof data.position, symbol: string) => sumMinor(rows.filter(row => row.account.statementGroup === symbol).map(statementBalance));
  const currentAssets = group(data.position, "CURRENT_ASSET"), currentLiabilities = group(data.position, "CURRENT_LIABILITY");
  const cost = group(data.activity, "COST_OF_SALES"), operating = group(data.activity, "OPERATING_EXPENSE");
  const { revenueMinor, profitMinor, assetsMinor, equityMinor, liabilitiesMinor } = data.statements;
  const configured = intelligence(state).cashAccounts;
  const receivable = commercialBook(state)?.accounts.receivable;
  const quickAssets = sumMinor(data.position.filter(row => configured.includes(row.account.id) || row.account.id === receivable).map(statementBalance));
  const stock = (through: string) => inventoryReport(state, { from: "", through, warehouse: "", item: "" })?.value;
  const openingStock = before >= company.openingDate ? stock(before) : undefined, closingStock = stock(span.through);
  const tradeTurnover = counterpartyTurnover(state, span);
  return { currentAssets, currentLiabilities, workingCapital: currentAssets - currentLiabilities,
    current: ratio(currentAssets, currentLiabilities), quick: configured.length && receivable ? ratio(quickAssets, currentLiabilities) : null,
    gross: data.activity.some(row => row.account.statementGroup === "COST_OF_SALES") ? ratio(revenueMinor - cost, revenueMinor) : null,
    operating: ratio(revenueMinor - cost - operating, revenueMinor), net: ratio(profitMinor, revenueMinor),
    roa: ratio(profitMinor, previous && (previous.assetsMinor + assetsMinor) / 2),
    roe: previous && previous.equityMinor > 0 && equityMinor > 0 ? ratio(profitMinor, (previous.equityMinor + equityMinor) / 2) : null,
    stockTurnover: openingStock !== undefined && closingStock !== undefined ? ratio(cost, (openingStock + closingStock) / 2) : null,
    customerTurnover: tradeTurnover.customer,
    supplierTurnover: tradeTurnover.supplier,
    debtToEquity: ratio(liabilitiesMinor, equityMinor), liabilitiesToAssets: ratio(liabilitiesMinor, assetsMinor) };
}

export function counterpartyTurnover(state: Trial, span: Span) {
  const book = commercialBook(state);
  if (!book) return { customer: null, supplier: null };
  const company = state.companies.find(row => row.id === state.companyId)!;
  const before = dayOffset(span.from, -1);
  const opening = before >= company.openingDate ? commercialReport(state, before) : undefined;
  const closing = commercialReport(state, span.through);
  const documents = postedCommercial(state, span.through);
  const byId = new Map(documents.map(row => [row.id, row]));
  const calculate = (customer: boolean) => {
    const [invoice, returnKind, openingKind, control] = customer
      ? ["sale", "sales-credit", "opening-receivable", book.accounts.receivable] as const
      : ["purchase", "purchase-return", "opening-payable", book.accounts.payable] as const;
    if (customer ? opening?.receivableDifference || closing.receivableDifference : opening?.payableDifference || closing.payableDifference) return null;
    const initial = span.from === company.openingDate ? sumMinor(documents.filter(row => row.date === span.from && row.kind === openingKind).map(row => row.netMinor + row.taxMinor)) : 0;
    const average = (initial + (customer ? (opening?.receivable ?? 0) + closing.receivable : (opening?.payable ?? 0) + closing.payable)) / 2;
    if (average <= 0) return null;
    const isCredit = (row: typeof documents[number]) => commercialEntry(state, row)?.lines.some(line => line.accountId === control &&
      (customer ? line.debitMinor > 0 : line.creditMinor > 0));
    const impact = (row: typeof documents[number]) => {
      if (row.kind === invoice && isCredit(row)) return row.netMinor + row.taxMinor;
      const original = row.invoiceId ? byId.get(row.invoiceId) : undefined;
      return row.kind === returnKind && original?.kind === invoice && isCredit(original) ? -(row.netMinor + row.taxMinor) : 0;
    };
    const net = sumMinor(documents.filter(row => row.date >= span.from).map(row => {
      const original = row.kind === "reversal" && row.reversalOfId ? byId.get(row.reversalOfId) : undefined;
      return original ? -impact(original) : impact(row);
    }));
    return net >= 0 ? net / average : null;
  };
  return { customer: calculate(true), supplier: calculate(false) };
}

export function compareFinancialYears(state: Trial, years: number[]) {
  return [...new Set(years)].sort((a, b) => a - b).map(year => {
    const span = annualSpan(state, year);
    const report = buildReportCenter(state, state.companyId, reportPeriod(state, span));
    return { year, ...report.statements, cash: cashFlowStatement(state, span).closing, ...counterpartyTurnover(state, span), through: yearEnd(year) };
  });
}
import { isClosingTransfer } from "@/application/accounting/rules";
