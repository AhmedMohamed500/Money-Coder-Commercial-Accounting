import { isLedgerEntry } from "@/application/accounting/rules";
import { assetPosition } from "./fixed-assets";
import { financeBook, financeJournal, financeText, scopedAccount, writeFinance } from "./finance-book";
import { inventoryBook } from "./inventory";
import { journal, type Trial } from "./ledger";
import { assertFinance, assertMinor, validFinanceDate } from "./v6-math";
import { commercialBook } from "./commercial";
import { roleOf } from "./guidance";
import type { AssetEvent } from "./fixed-assets";

export type Branch = { id: string; code: string; name: string; address: string; manager: string; active: boolean; warehouseIds: string[]; liquidIds: string[]; mappedFrom?:string };
export type CostCenter = { id: string; code: string; name: string; branchId: string; parentId: string; manager: string; active: boolean; budget?: number };
export type Allocation = { centerId: string; minor: number };
export type AllocationInput = { centerId: string; value: number };
export type LineAnalysis = { journalId: string; lineId: string; branchId: string; asOf: string; breakdown: Allocation[] };
export type AllocationTemplate = { id: string; name: string; mode: "percent" | "fixed"; full: boolean; rows: AllocationInput[] };

export function createBranch(state: Trial, input: Omit<Branch,"id"|"code"|"active">) {
  const book = writeFinance(state);
  const name = financeText(input.name);
  assertFinance(name && book.branches.length < 40 && !book.branches.some(row => row.name === name));
  const warehouseIds = [...new Set(input.warehouseIds)], liquidIds = [...new Set(input.liquidIds)];
  const mappedFrom=input.mappedFrom||new Date().toISOString().slice(0,10);
  assertFinance(validFinanceDate(mappedFrom),"V6_BRANCH");
  assertFinance(warehouseIds.every(id => inventoryBook(state)?.warehouses.some(row => row.active && row.id === id)) &&
    !book.branches.some(row => row.warehouseIds.some(id => warehouseIds.includes(id)) || row.liquidIds.some(id => liquidIds.includes(id))));
  for (const id of liquidIds) scopedAccount(state, id, "ASSET", "DEBIT");
  const row = {id: crypto.randomUUID(), code: "BR-" + String(book.branches.length + 1).padStart(3,"0"), name,
    address: financeText(input.address, 200), manager: financeText(input.manager), active: true, warehouseIds, liquidIds,mappedFrom};
  book.branches.push(row);
  return row;
}
export function createCostCenter(state: Trial, input: Omit<CostCenter,"id"|"code"|"active">) {
  const book = writeFinance(state);
  const name = financeText(input.name);
  const parent = book.centers.find(center => center.id === input.parentId && center.active);
  assertFinance(name && book.centers.length < 120 && (!input.parentId || (parent && parent.branchId === input.branchId)) &&
    (!input.branchId || book.branches.some(row => row.id === input.branchId && row.active)) &&
    !book.centers.some(row => row.name === name && row.branchId === input.branchId && row.parentId === input.parentId));
  if (input.budget !== undefined) assertMinor(input.budget);
  const row = {...input, manager: financeText(input.manager), id: crypto.randomUUID(),
    code: "CC-" + String(book.centers.length + 1).padStart(3,"0"), name, active: true};
  book.centers.push(row);
  return row;
}
export function setDimensionActive(state: Trial, kind: "branch" | "center", id: string, active: boolean) {
  const book = writeFinance(state);
  const record = (kind === "branch" ? book.branches : book.centers).find(row => row.id === id);
  assertFinance(record);
  if (!active) assertFinance(!book.centers.some(row => row.active && (kind === "branch" ? row.branchId === id : row.parentId === id)));
  if (active && "parentId" in record) {
    assertFinance(!record.parentId || book.centers.some(row => row.id === record.parentId && row.active));
    assertFinance(!record.branchId || book.branches.some(row => row.id === record.branchId && row.active));
  }
  record.active = active;
}
export function allocateMinor(total: number, mode: "percent"|"fixed", rows: AllocationInput[], full: boolean) {
  assertMinor(total, 1);
  assertFinance(["percent", "fixed"].includes(mode) && rows.length <= 30 &&
    rows.every(row => row.centerId && Number.isSafeInteger(row.value) && row.value > 0) &&
    new Set(rows.map(row => row.centerId)).size === rows.length, "V6_ALLOCATION");
  const sum = rows.reduce((value, row) => value + row.value, 0);
  const cap = mode === "fixed" ? total : 10_000;
  assertFinance(sum <= cap && (!full || sum === cap), "V6_ALLOCATION");
  if (mode === "fixed") return {allocated: rows.map(row => ({centerId: row.centerId, minor: row.value})), unallocated: total - sum};

  const divisor = BigInt(10_000);
  const ranked = rows.map((row, index) => {
    const product = BigInt(total) * BigInt(row.value);
    return {index, centerId: row.centerId, minor: Number(product / divisor), remainder: Number(product % divisor)};
  });
  const target = Number((BigInt(total) * BigInt(sum) + BigInt(5_000)) / divisor);
  const extra = target - ranked.reduce((sum, row) => sum + row.minor, 0);
  for (const row of [...ranked].sort((a,b) => b.remainder - a.remainder || a.index - b.index).slice(0,extra)) row.minor++;
  return {allocated: ranked.filter(row => row.minor > 0).map(({centerId, minor}) => ({centerId, minor})), unallocated: total - target};
}
export function addAllocationTemplate(state: Trial, input: Omit<AllocationTemplate,"id">) {
  const book = writeFinance(state);
  const name = financeText(input.name);
  assertFinance(name && book.allocationTemplates.length < 40 && !book.allocationTemplates.some(row => row.name === name));
  assertFinance(input.rows.length && input.rows.every(row => book.centers.some(center => center.id === row.centerId && center.active)));
  allocateMinor(input.mode === "percent" ? 10_000 : input.rows.reduce((total,row) => total + row.value,0), input.mode, input.rows, input.full);
  const row = {...input, name, id: crypto.randomUUID()};
  book.allocationTemplates.push(row);
  return row;
}
export function setLineAnalysis(state: Trial, input: {
  journalId: string; lineId: string; branchId: string; asOf: string; mode: "percent"|"fixed"; rows: AllocationInput[]; full: boolean;
}) {
  const book = writeFinance(state);
  const entry = journal(state,input.journalId), line = entry.lines.find(row => row.id === input.lineId);
  assertFinance(entry.status === "POSTED" && line && validFinanceDate(input.asOf) && input.asOf >= entry.date, "V6_ALLOCATION");
  const account = state.accounts.find(row => row.id === line.accountId && row.organizationId === state.companyId);
  assertFinance(account && (!input.rows.length || ["REVENUE","EXPENSE"].includes(account.type)));
  assertFinance(!input.branchId || book.branches.some(row => row.id === input.branchId && row.active));
  assertFinance(input.rows.every(row => book.centers.some(center => center.id === row.centerId && center.active &&
    (!input.branchId || !center.branchId || center.branchId === input.branchId || account.type === "EXPENSE"))), "V6_ALLOCATION");
  const result = allocateMinor(Math.abs(line.debitMinor - line.creditMinor),input.mode,input.rows,input.full);
  const prior = book.analysis.filter(item => item.lineId === line.id).at(-1);
  assertFinance(!prior || prior.asOf <= input.asOf, "V6_ALLOCATION");
  book.analysis.push({journalId:entry.id,lineId:line.id,branchId:input.branchId,asOf:input.asOf,breakdown:result.allocated});
  return result;
}

export function draftBranchTransfer(state: Trial, input: {from: string; to: string; fromAccount: string; toAccount: string; date: string; minor: number}) {
  const book = writeFinance(state);
  assertMinor(input.minor,1);
  const from = book.branches.find(row => row.id === input.from && row.active);
  const to = book.branches.find(row => row.id === input.to && row.active);
  assertFinance(from && to && from.id !== to.id && from.liquidIds.includes(input.fromAccount) && to.liquidIds.includes(input.toAccount), "V6_BRANCH");
  scopedAccount(state,input.fromAccount,"ASSET","DEBIT");
  scopedAccount(state,input.toAccount,"ASSET","DEBIT");
  const draft = financeJournal(state,input.date,"BRT","Internal cash transfer / تحويل نقدية داخلي",
    [{accountId:input.fromAccount,signed:-input.minor},{accountId:input.toAccount,signed:input.minor}]);
  for (const line of draft.lines) book.analysis.push({journalId:draft.id,lineId:line.id,
    branchId:line.accountId === input.fromAccount ? from.id : to.id,asOf:draft.date,breakdown:[]});
  return draft;
}

type Analytics = { revenue:number; cogs:number; expense:number; allocatedExpense:number; purchase:number; cash:number; inventory:number; fixed:number; receivable:number; payable:number };
const totals = (): Analytics => ({revenue:0,cogs:0,expense:0,allocatedExpense:0,purchase:0,cash:0,inventory:0,fixed:0,receivable:0,payable:0});
export function dimensionalReport(state: Trial, from: string, through: string) {
  assertFinance(validFinanceDate(from) && validFinanceDate(through) && through >= from);
  const book = financeBook(state);
  const branches = new Map(book.branches.map(row => [row.id, totals()]));
  const centers = new Map(book.centers.map(row => [row.id, totals()]));
  const centerRecords=new Map(book.centers.map(row=>[row.id,row]));
  const unattributed = totals(), unallocated = totals(), ledger = totals();
  const byLine = new Map(book.analysis.filter(row => row.asOf <= through).map(row => [row.lineId,row]));
  const accounts = new Map(state.accounts.filter(row=>row.organizationId===state.companyId).map(row => [row.id,row]));
  const journalById = new Map(state.journals.filter(row=>row.organizationId===state.companyId).map(row => [row.id,row]));
  const stock = inventoryBook(state);
  const stockBranches = new Map(book.branches.flatMap(row=>row.warehouseIds.map(id=>[id,row] as const)));
  const stockJournals = new Map(stock?.events.filter(event=>event.journalId).map(event=>[event.journalId,event]) ?? []);
  const cashBranches = new Map(book.branches.flatMap(row=>row.liquidIds.map(id=>[id,row] as const)));
  const controlAccounts=commercialBook(state)?.accounts;
  const assetAccounts=new Map(book.assets.map(asset=>[asset.id,asset.expenseId]));
  const depreciationByJournal=new Map<string,AssetEvent[]>();
  for(const asset of book.assetEvents.filter(row=>row.kind==="depreciation")) {
    const rows=depreciationByJournal.get(asset.journalId)??[];
    rows.push(asset);depreciationByJournal.set(asset.journalId,rows);
  }
  const inScope=(branch:Branch|undefined,date:string)=>branch&&(!branch.mappedFrom||date>=branch.mappedFrom)?branch.id:"";
  for (const entry of journalById.values()) {
    if (!isLedgerEntry(entry) || entry.date > through) continue;
    const original = entry.reversalOfId ? journalById.get(entry.reversalOfId) : undefined;
    const assets = depreciationByJournal.get(original?.id ?? entry.id)??[];
    const movement = stockJournals.get(original?.id ?? entry.id);
    const warehouseIds = new Set(movement?.movements.map(row=>row.warehouseId));
    const stockBranch = warehouseIds.size === 1 ? inScope(stockBranches.get([...warehouseIds][0]),original?.date??entry.date) : "";
    for (const [index,line] of entry.lines.entries()) {
      const account = accounts.get(line.accountId);
      if (!account) continue;
      const signed = line.debitMinor - line.creditMinor;
      const analysis = byLine.get(line.id) ?? (original ? byLine.get(original.lines[index]?.id) : undefined);
      const branch = analysis?.branchId || stockBranch || inScope(cashBranches.get(line.accountId),original?.date??entry.date);
      const target=branches.get(branch)??unattributed,role=roleOf(account);
      if(cashBranches.has(line.accountId)||role==="cash"||role==="bank"||line.accountId===controlAccounts?.cash||
        line.accountId===controlAccounts?.bank)target.cash+=signed;
      if(role==="receivable"||line.accountId===controlAccounts?.receivable)target.receivable+=signed;
      if(role==="payable"||line.accountId===controlAccounts?.payable)target.payable-=signed;
      if (entry.date < from || !["REVENUE","EXPENSE"].includes(account.type)) continue;
      const key = account.type === "REVENUE" ? "revenue" : account.statementGroup === "COST_OF_SALES" ? "cogs" : "expense";
      const amount = key === "revenue" ? -signed : signed;
      ledger[key] += amount;
      const fixedAllocations = key === "expense" ? assets.filter(row=>assetAccounts.get(row.assetId)===account.id) : [];
      if (!analysis && fixedAllocations.length) {
        for (const row of fixedAllocations) {
          const value = original ? -row.accumulated : row.accumulated;
          (branches.get(row.branchId ?? "") ?? unattributed).expense += value;
          (centers.get(row.centerId ?? "") ?? unallocated).expense += value;
        }
        continue;
      }
      let remainder = amount;
      for (const allocation of analysis?.breakdown ?? []) {
        const value = allocation.minor * Math.sign(amount);
        const center = centerRecords.get(allocation.centerId);
        (centers.get(allocation.centerId) ?? unallocated)[key] += value;
        const target = branches.get(center?.branchId || branch) ?? unattributed;
        target[key] += value;
        if (key === "expense") target.allocatedExpense += value;
        remainder -= value;
      }
      (branches.get(branch) ?? unattributed)[key] += remainder;
      unallocated[key] += remainder;
    }
  }
  for (const event of stock?.events ?? []) {
    if (event.date > through) continue;
    for (const movement of event.movements) (branches.get(inScope(stockBranches.get(movement.warehouseId),event.date)) ?? unattributed).inventory += movement.value;
    if (event.date >= from && (event.input.kind === "purchase" || event.fulfillment === "receipt")) {
      for (const movement of event.movements) (branches.get(inScope(stockBranches.get(movement.warehouseId),event.date)) ?? unattributed).purchase += movement.value;
    }
  }
  for(const asset of book.assets) {
    const position=assetPosition(state,asset,through);
    (branches.get(position.branchId)??unattributed).fixed+=position.net;
  }
  return {branches,centers,unattributed,unallocated,ledger};
}
