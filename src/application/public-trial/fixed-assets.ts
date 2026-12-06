import { assertOpenPeriod } from "@/application/accounting/rules";
import type { JournalEntry } from "@/domain/demo/types";
import { journal, TrialError, type Trial } from "./ledger";
import { financeBook, financeJournal, financeText, ledgerBalance, postedAt, scopedAccount, writeFinance } from "./finance-book";
import { assertFinance, assertMinor, dayOffset, depreciationSchedule, monthEnd, validFinanceDate, type DepreciationPolicy } from "./v6-math";

export const assetCategories = ["building", "machinery", "vehicle", "furniture", "computer", "office", "land", "construction", "other"] as const;
export type AssetInput = {
  name: string; category: string; description: string; serial: string; acquired: string; available: string;
  acquisition: number; attributable: number; residual: number; months: number; method: DepreciationPolicy["method"];
  annualBasisPoints?: number; convention: DepreciationPolicy["convention"]; custodian: string; location: string;
  branchId: string; centerId: string; fixedId: string; accumulatedId: string; expenseId: string;
  fundingId: string; relatedJournalId?: string; taxId?: string; tax?: number; openingAccumulated?: number;
  ledgerDate?: string;
};
export type AssetEstimate = { at: string; residual: number; months: number; basis: number };
export type Asset = Omit<AssetInput, "fundingId" | "relatedJournalId" | "taxId" | "tax" | "openingAccumulated" | "ledgerDate"> & {
  id: string; code: string; estimates: AssetEstimate[];
};
export type AssetEvent = {
  assetId: string; journalId: string; kind: "acquisition" | "depreciation" | "disposal" | "addition" | "impairment" | "transfer";
  date: string; cost: number; accumulated: number; opening?: boolean;
  through?: string; branchId?: string; centerId?: string; location?: string; proceeds?: number; estimate?: AssetEstimate;
};
export const totalAssetCost = (asset: Pick<Asset,"acquisition"|"attributable">) => asset.acquisition + asset.attributable;

function checkDimensions(state: Trial, branchId: string, centerId: string) {
  const book = financeBook(state);
  const center = book.centers.find(row => row.id === centerId && row.active);
  assertFinance(!branchId || book.branches.some(row => row.id === branchId && row.active));
  assertFinance(!centerId || (center && (!center.branchId || center.branchId === branchId)));
}
export function addAsset(state: Trial, input: AssetInput) {
  const book = writeFinance(state);
  assertFinance(book.assets.length < 200, "LIMIT");
  const name = financeText(input.name);
  const category = financeText(input.category, 48);
  assertFinance(name && category && validFinanceDate(input.acquired) && validFinanceDate(input.available) && input.available >= input.acquired);
  assertFinance(!["land", "construction"].includes(category) || input.method === "none");
  assertMinor(input.acquisition, 1); assertMinor(input.attributable); assertMinor(input.tax ?? 0);
  const cost = totalAssetCost(input), accumulated = input.openingAccumulated ?? 0;
  const ledgerDate=input.ledgerDate||input.acquired;
  assertFinance(validFinanceDate(ledgerDate)&&ledgerDate>=input.acquired&&
    (ledgerDate===input.acquired||ledgerDate===state.companies.find(company=>company.id===state.companyId)?.openingDate));
  assertMinor(cost, 1); assertMinor(accumulated);
  assertFinance(accumulated <= cost - input.residual && (!accumulated || (input.method !== "none"&&ledgerDate>=input.available)));
  depreciationSchedule({basis: cost, residual: input.residual, from: input.available, months: input.months,
    method: input.method, convention: input.convention, annualBasisPoints: input.annualBasisPoints}, input.available);
  checkDimensions(state, input.branchId, input.centerId);
  const fixed = scopedAccount(state, input.fixedId, "ASSET", "DEBIT");
  const contra = scopedAccount(state, input.accumulatedId, "ASSET", "CREDIT");
  scopedAccount(state, input.expenseId, "EXPENSE", "DEBIT");
  assertFinance(fixed.statementGroup === "NON_CURRENT_ASSET" && contra.statementGroup === "NON_CURRENT_ASSET", "ACCOUNT");
  let entry: JournalEntry;
  const {relatedJournalId, taxId, tax = 0, fundingId} = input;
  if (relatedJournalId) {
    entry = journal(state, relatedJournalId);
    assertFinance(entry.status === "POSTED" && entry.date === ledgerDate &&
      !book.assetEvents.some(row => row.journalId === relatedJournalId) &&
      entry.lines.reduce((sum, line) => sum + (line.accountId === input.fixedId ? line.debitMinor - line.creditMinor : 0), 0) === cost &&
      entry.lines.reduce((sum, line) => sum + (line.accountId === input.accumulatedId ? line.creditMinor - line.debitMinor : 0), 0) === accumulated, "V6_LINK");
  } else {
    const funding = scopedAccount(state, fundingId);
    assertFinance(["ASSET", "LIABILITY", "EQUITY"].includes(funding.type) &&
      funding.id !== fixed.id && funding.id !== contra.id && (!accumulated || funding.type === "EQUITY"), "ACCOUNT");
    const rows = [{accountId: fixed.id, signed: cost}, {accountId: fundingId, signed: -(cost + tax - accumulated)}];
    if (accumulated) rows.push({accountId: contra.id, signed: -accumulated});
    if (tax) {
      const receivableTax = scopedAccount(state, taxId ?? "", "ASSET", "DEBIT");
      assertFinance(![fixed.id, fundingId, contra.id].includes(receivableTax.id), "ACCOUNT");
      rows.push({accountId: receivableTax.id, signed: tax});
    }
    entry = financeJournal(state, ledgerDate, "FA", "Fixed asset acquisition / اقتناء أصل ثابت", rows);
  }
  const asset: Asset = {id: crypto.randomUUID(), code: "FA-" + String(book.assets.length + 1).padStart(4, "0"),
    name, category, description: financeText(input.description, 240), serial: financeText(input.serial),
    acquired: input.acquired, available: input.available, acquisition: input.acquisition, attributable: input.attributable,
    residual: input.residual, months: input.months, method: input.method, annualBasisPoints: input.annualBasisPoints,
    convention: input.convention, custodian: financeText(input.custodian), location: financeText(input.location),
    branchId: input.branchId, centerId: input.centerId, fixedId: fixed.id, accumulatedId: contra.id, expenseId: input.expenseId, estimates: [],
  };
  book.assets.push(asset);
  const opening=ledgerDate>input.available||accumulated>0;
  const estimate=opening?{at:ledgerDate,basis:cost-accumulated,residual:input.residual,months:input.months}:undefined;
  book.assetEvents.push({assetId: asset.id, journalId: entry.id, kind: "acquisition", date: entry.date, cost, accumulated, opening,estimate});
  return {asset, entry};
}
export function assetPosition(state: Trial, asset: Asset, through: string) {
  const book = financeBook(state);
  const events = book.assetEvents.filter(row => row.assetId === asset.id && row.date <= through &&
    (row.kind === "transfer" || postedAt(state, journal(state, row.journalId), through)));
  const latest = events.filter(row => row.kind === "transfer").sort((a, b) => b.date.localeCompare(a.date))[0];
  return {cost: events.reduce((total, row) => total + row.cost, 0), accumulated: events.reduce((total, row) => total + row.accumulated, 0),
    net: events.reduce((total, row) => total + row.cost - row.accumulated, 0),
    disposed: events.some(row => row.kind === "disposal"), recognized: events.some(row => row.kind === "acquisition"),
    branchId: latest?.branchId ?? asset.branchId, centerId: latest?.centerId ?? asset.centerId, location: latest?.location ?? asset.location, events};
}
function schedulePolicies(asset:Asset,state?:Trial,through?:string) {
  const known=state?financeBook(state).assetEvents.filter(row=>row.assetId===asset.id&&row.estimate&&
    postedAt(state,journal(state,row.journalId),through??"2199-12-31")):[];
  const opening=known.find(row=>row.opening)?.estimate;
  return [opening??{at:asset.available,basis:totalAssetCost(asset),residual:asset.residual,months:asset.months},
    ...known.flatMap(row=>row.opening||!row.estimate?[]:[row.estimate]),...asset.estimates].sort((a,b)=>a.at.localeCompare(b.at));
}
export function assetSchedule(asset: Asset, through?: string, state?:Trial) {
  const policies = schedulePolicies(asset,state,through);
  return policies.flatMap((estimate, index) => {
    const next = policies[index + 1];
    const beforeNext = next ? dayOffset(next.at, -1) : undefined;
    const last = !through || (beforeNext && beforeNext < through) ? beforeNext : through;
    return depreciationSchedule({basis: estimate.basis, residual: estimate.residual, from: estimate.at, months: estimate.months,
      method: asset.method, convention: asset.convention, annualBasisPoints: asset.annualBasisPoints}, last);
  });
}
export function depreciationPreview(state: Trial, month: string, cutoff = monthEnd(month), assetId?: string) {
  assertFinance(validFinanceDate(cutoff) && cutoff.startsWith(month + "-") && (cutoff === monthEnd(month) || assetId));
  const book = financeBook(state);
  return book.assets.filter(asset => !assetId || asset.id === assetId).flatMap(asset => {
    const position = assetPosition(state, asset, cutoff);
    if (!position.recognized || position.disposed) return [];
    const accumulatedOpening = position.events.find(event => event.opening);
    if (accumulatedOpening && cutoff <= accumulatedOpening.date) return [];
    const existing = book.assetEvents.filter(row => row.assetId === asset.id && row.kind === "depreciation" &&
      row.date.startsWith(month + "-") && !["REVERSED","REJECTED"].includes(journal(state, row.journalId).status));
    if (existing.length) return [];
    const schedule = assetSchedule(asset, cutoff,state);
    const priorBoundary = schedulePolicies(asset,state,cutoff).filter(estimate=>estimate.at<=cutoff).at(-1)?.at ?? asset.available;
    const prior = schedule.filter(row => row.through >= priorBoundary && !row.month.startsWith(month));
    const since = position.events.filter(row => row.kind === "depreciation" && row.date >= priorBoundary && !row.date.startsWith(month) &&
      (!accumulatedOpening || row.date > accumulatedOpening.date)).reduce((total, row) => total + row.accumulated, 0);
    const required = prior.filter(row => !accumulatedOpening || row.through > accumulatedOpening.date).reduce((total, row) => total + row.amount, 0);
    const amount = schedule.filter(row => row.month === month).reduce((sum, row) => sum + row.amount, 0);
    const pendingValueChange=book.assetEvents.some(row=>row.assetId===asset.id&&row.date<=cutoff&&
      ["addition","impairment","disposal"].includes(row.kind)&&["DRAFT","PENDING_APPROVAL","APPROVED"].includes(journal(state,row.journalId).status));
    return amount > 0 ? [{asset, amount, cutoff, ...position, priorPosted: since === required&&!pendingValueChange}] : [];
  });
}
export function draftDepreciation(state: Trial, month: string, cutoff?: string, assetId?: string) {
  const rows = depreciationPreview(state, month, cutoff, assetId);
  assertFinance(rows.length && rows.every(row => row.priorPosted), "V6_DEPRECIATION");
  const date = cutoff ?? monthEnd(month);
  assertOpenPeriod(state, state.companyId, date);
  const book = writeFinance(state);
  const entry = financeJournal(state, date, "DEP", "Depreciation / إهلاك " + month, rows.flatMap(row => [
    {accountId: row.asset.expenseId, signed: row.amount}, {accountId: row.asset.accumulatedId, signed: -row.amount},
  ]));
  for (const row of rows) book.assetEvents.push({assetId: row.asset.id, journalId: entry.id, kind: "depreciation",
    date, through: date, cost: 0, accumulated: row.amount, branchId: row.branchId, centerId: row.centerId});
  return entry;
}
export function changeAssetEstimate(state: Trial, assetId: string, effective: string, residual: number, months: number) {
  const book = writeFinance(state);
  const asset = book.assets.find(item => item.id === assetId);
  assertFinance(asset && validFinanceDate(effective) && effective.endsWith("-01") && effective > asset.available &&
    effective > (asset.estimates.at(-1)?.at ?? asset.available) && asset.method !== "none");
  assertOpenPeriod(state, state.companyId, effective);
  const position = assetPosition(state, asset, dayOffset(effective, -1));
  assertFinance(position.recognized && !position.disposed && !book.assetEvents.some(row =>
    row.assetId === assetId && row.kind === "depreciation" && row.date >= effective && journal(state, row.journalId).status !== "REVERSED"), "V6_DEPRECIATION");
  const last = assetSchedule(asset, dayOffset(effective, -1),state).filter(row => row.amount > 0).at(-1);
  assertFinance(!last || position.events.some(row => row.kind === "depreciation" && row.through === last.through), "V6_DEPRECIATION");
  depreciationSchedule({basis: position.net, residual, months, from: effective, method: asset.method,
    convention: asset.convention, annualBasisPoints: asset.annualBasisPoints}, effective);
  asset.estimates.push({at: effective, basis: position.net, residual, months});
}
export function transferAsset(state: Trial, assetId: string, date: string, branchId: string, centerId: string, location: string) {
  const book = writeFinance(state);
  const asset = book.assets.find(item => item.id === assetId);
  assertFinance(asset && validFinanceDate(date));
  assertOpenPeriod(state, state.companyId, date);
  const before = assetPosition(state, asset, date);
  assertFinance(before.recognized && !before.disposed && !book.assetEvents.some(row => row.assetId === assetId && row.date >= date));
  checkDimensions(state, branchId, centerId);
  book.assetEvents.push({assetId, journalId: "", kind: "transfer", date, cost: 0, accumulated: 0, branchId, centerId, location: financeText(location)});
}
export function draftAssetDisposal(state: Trial, assetId: string, date: string, proceeds: number, receiptId: string, gainId: string, lossId: string) {
  assertMinor(proceeds);
  const book = writeFinance(state);
  const asset = book.assets.find(item => item.id === assetId);
  assertFinance(asset && validFinanceDate(date) && !book.assetEvents.some(row => row.assetId === assetId && row.kind === "disposal" && journal(state, row.journalId).status !== "REVERSED"));
  const position = assetPosition(state, asset, date);
  assertFinance(position.recognized && !position.disposed && position.net >= 0);
  assertFinance(!book.assetEvents.some(row=>row.assetId===assetId&&row.date>date&&
    (row.kind==="transfer"||!["REVERSED","REJECTED"].includes(journal(state,row.journalId).status))),"V6_ASSET_DEPENDENCY");
  const expected = assetSchedule(asset, date,state).filter(row => row.amount > 0).at(-1);
  assertFinance(!expected || position.events.some(row => row.kind === "depreciation" && row.through === expected.through), "V6_DEPRECIATION");
  const gain = proceeds - position.net;
  const rows = [{accountId: asset.fixedId, signed: -position.cost}];
  if (position.accumulated) rows.push({accountId: asset.accumulatedId, signed: position.accumulated});
  if (proceeds) rows.push({accountId: scopedAccount(state, receiptId, "ASSET", "DEBIT").id, signed: proceeds});
  if (gain !== 0) rows.push({accountId: scopedAccount(state, gain > 0 ? gainId : lossId, gain > 0 ? "REVENUE" : "EXPENSE").id, signed: -gain});
  const entry = financeJournal(state, date, "DIS", "Fixed asset disposal / استبعاد أصل ثابت", rows);
  book.assetEvents.push({assetId, journalId: entry.id, kind: "disposal", date, cost: -position.cost, accumulated: -position.accumulated,
    proceeds, branchId: position.branchId, centerId: position.centerId});
  return {entry, gain};
}
export function draftAssetValueChange(state:Trial,input:{assetId:string;date:string;kind:"addition"|"impairment";minor:number;offsetId:string;residual:number;months:number}) {
  const book=writeFinance(state), asset=book.assets.find(row=>row.id===input.assetId);
  assertFinance(asset&&validFinanceDate(input.date)&&input.date.endsWith("-01")&&input.date>asset.available&&
    !asset.estimates.some(row=>row.at>=input.date),"V6_ASSET_DEPENDENCY");
  assertMinor(input.minor,1);
  const previous=dayOffset(input.date,-1), position=assetPosition(state,asset,previous);
  const last=assetSchedule(asset,previous,state).filter(row=>row.amount>0).at(-1);
  assertFinance(position.recognized&&!position.disposed&&(!last||position.events.some(row=>row.kind==="depreciation"&&row.through===last.through))&&
    !book.assetEvents.some(row=>row.assetId===input.assetId&&row.date>=input.date&&
      (row.kind==="transfer"||!["REVERSED","REJECTED"].includes(journal(state,row.journalId).status))),"V6_ASSET_DEPENDENCY");
  const offset=scopedAccount(state,input.offsetId);
  const addition=input.kind==="addition";
  const delta=addition?input.minor:-input.minor;
  assertFinance(offset.id!==asset.fixedId&&offset.id!==asset.accumulatedId&&
    (addition?["ASSET","LIABILITY"].includes(offset.type):offset.type==="EXPENSE"),"ACCOUNT");
  const estimate={at:input.date,basis:position.net+delta,residual:input.residual,months:input.months};
  depreciationSchedule({basis:estimate.basis,residual:estimate.residual,from:estimate.at,months:estimate.months,
    method:asset.method,convention:asset.convention,annualBasisPoints:asset.annualBasisPoints},input.date);
  const entry=financeJournal(state,input.date,addition?"CAP":"IMP",addition?"Capital addition / إضافة رأسمالية":"Asset impairment / انخفاض قيمة الأصل",
    [{accountId:asset.fixedId,signed:delta},{accountId:offset.id,signed:-delta}]);
  book.assetEvents.push({assetId:asset.id,journalId:entry.id,kind:input.kind,date:input.date,cost:delta,accumulated:0,estimate,
    branchId:position.branchId,centerId:position.centerId});
  return entry;
}
export function reconcileAssets(state: Trial, through: string) {
  const register = new Map<string, number>();
  const assets = financeBook(state).assets;
  for (const asset of assets) {
    const row = assetPosition(state, asset, through);
    register.set(asset.fixedId, (register.get(asset.fixedId) ?? 0) + row.cost);
    register.set(asset.accumulatedId, (register.get(asset.accumulatedId) ?? 0) - row.accumulated);
  }
  const accountIds = new Set([...register.keys(), ...state.accounts.filter(account => account.organizationId === state.companyId &&
    (account.trialRole === "fixed" || account.trialRole === "accumulated")).map(account => account.id)]);
  return [...accountIds].map(accountId => {
    const expected = register.get(accountId) ?? 0;
    const actual = ledgerBalance(state, accountId, through);
    return {accountId, expected, actual, difference: actual - expected};
  });
}
export function ensureAssetJournalAction(state: Trial, entryId: string, action: string) {
  const entry = journal(state, entryId);
  if (action !== "post" || !entry.reversalOfId) return;
  const book = financeBook(state);
  for (const original of book.assetEvents.filter(row => row.journalId === entry.reversalOfId)) {
    const index=book.assetEvents.indexOf(original);
    const hasDependent = book.assetEvents.some((row,i) => row.assetId === original.assetId &&
      (row.date>original.date||(row.date===original.date&&i>index)) &&
      row.journalId !== original.journalId && (row.kind === "transfer" || !["REVERSED","REJECTED"].includes(journal(state, row.journalId).status))) ||
      book.assets.find(row=>row.id===original.assetId)?.estimates.some(row=>row.at>original.date);
    if (hasDependent) throw new TrialError("V6_ASSET_DEPENDENCY");
  }
}
