import { isLedgerEntry } from "@/application/accounting/rules";
import { financeBook, financeJournal, financeText, ledgerBalance, scopedAccount, writeFinance } from "./finance-book";
import { journal, parseAmount, type Trial } from "./ledger";
import { assertFinance, assertMinor, dayCount, validFinanceDate } from "./v6-math";

export type BankAccount = {id:string; label:string; bankName:string; masked:string; accountId:string; tolerance:number};
export type BankRow = {id:string; date:string; reference:string; description:string; minor:number};
export type BankStatement = {
  id:string; bankId:string; from:string; through:string; opening:number; closing:number; rows:BankRow[];
  source:{label:string; detectedBank:string; confirmedBankMismatch:boolean; table:string[][]};
  finalized?: {at:string; adjustedBank:number; adjustedLedger:number; difference:number; timingIds:string[]};
};
export type Settlement = {id:string; statementId:string; bank:{id:string; amount:number}[]; ledger:{id:string; amount:number}[]; at:string};
export type AdjustmentKind = "charge" | "interest" | "deposit" | "withdrawal" | "bank-error" | "ledger-error" | "unidentified";
export type BankAdjustment = {statementId:string; rowId:string; journalId:string; kind:AdjustmentKind; counterparty:string};
export type LedgerBankRow = BankRow & {journalId:string};
export type ColumnMapping = {date:number; debit:number; credit:number; amount:number; reference:number; description:number; dateOrder:"iso"|"dmy"|"mdy"};
export const normalizeBankText = (value:string) => value.normalize("NFKC").toLocaleLowerCase("en").replace(/[^\p{L}\p{N}]+/gu," ").trim();

export function createBankAccount(state:Trial,input:{label:string;bankName:string;last4:string;accountId:string;tolerance:number}) {
  const book=writeFinance(state);
  scopedAccount(state,input.accountId,"ASSET","DEBIT");
  assertFinance(financeText(input.label) && financeText(input.bankName) && /^\d{4}$/.test(input.last4) &&
    Number.isInteger(input.tolerance) && input.tolerance>=0 && input.tolerance<=31 &&
    book.banks.length<30 && !book.banks.some(row=>row.accountId===input.accountId));
  const row={id:crypto.randomUUID(),label:financeText(input.label),bankName:financeText(input.bankName),
    masked:"•••• "+input.last4,accountId:input.accountId,tolerance:input.tolerance};
  book.banks.push(row);
  return row;
}
const aliases = {
  date:["date","transaction date","value date","التاريخ","تاريخ العملية"],
  debit:["debit","withdrawal","withdrawals","مدين","سحب","مسحوبات"],
  credit:["credit","deposit","deposits","دائن","ايداع","إيداع"],
  amount:["amount","net","المبلغ","صافي"],
  reference:["reference","ref","المرجع"],
  description:["description","narrative","memo","الوصف","البيان"],
};
export function detectBankColumns(headers:string[]):ColumnMapping {
  const names=headers.map(normalizeBankText);
  const find=(key:keyof typeof aliases)=>names.findIndex(name=>aliases[key].some(word=>normalizeBankText(word)===name));
  return {date:find("date"),debit:find("debit"),credit:find("credit"),amount:find("amount"),
    reference:find("reference"),description:find("description"),dateOrder:"iso"};
}
function bankDate(cell:string,order:ColumnMapping["dateOrder"]) {
  const text=cell.trim();
  if (validFinanceDate(text)) return text;
  if (/^\d{5}$/.test(text)) {
    const serial=Number(text);
    assertFinance(serial>=36_526 && serial<=73_050,"V6_BANK_PARSE");
    return new Date(Date.UTC(1899,11,30)+serial*86_400_000).toISOString().slice(0,10);
  }
  const parts=/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(text);
  assertFinance(parts && order!=="iso","V6_BANK_PARSE");
  const [month,day]=order==="dmy"?[parts[2],parts[1]]:[parts[1],parts[2]];
  const date=parts[3]+"-"+month.padStart(2,"0")+"-"+day.padStart(2,"0");
  assertFinance(validFinanceDate(date),"V6_BANK_PARSE");
  return date;
}
function bankAmount(raw:string) {
  const cell=raw.trim().replace(/[٬\u00a0 ]/g,"");
  const grouped=cell.replace(/,(?=\d{3}(?:[.,]|$))/g,"");
  const negative=grouped.startsWith("-")||/^\(.*\)$/.test(grouped);
  return (negative?-1:1)*parseAmount(grouped.replace(/^[-+(]|[)]$/g,""));
}
export function parseBankTable(table:string[][],mapping:ColumnMapping) {
  assertFinance(table.length>=2 && table.length<=501,"V6_BANK_PARSE");
  const read=(row:string[],column:number)=>column<0?"":row[column]??"";
  const columns=[mapping.date,...(mapping.amount>=0?[mapping.amount]:[mapping.debit,mapping.credit]),mapping.reference,mapping.description].filter(value=>value>=0);
  assertFinance(mapping.date>=0 && (mapping.amount>=0 || (mapping.debit>=0 && mapping.credit>=0)) &&
    columns.every(value=>Number.isInteger(value) && value<table[0].length) &&
    new Set(columns).size===columns.length,"V6_BANK_PARSE");
  return table.slice(1).filter(row=>row.some(cell=>cell.trim())).map((row,index)=>{
    try {
      const debit=mapping.amount<0?bankAmount(read(row,mapping.debit)):0;
      const credit=mapping.amount<0?bankAmount(read(row,mapping.credit)):0;
      assertFinance(debit>=0 && credit>=0 && !(debit && credit),"V6_BANK_PARSE");
      const minor=mapping.amount>=0?bankAmount(read(row,mapping.amount)):credit-debit;
      assertMinor(Math.abs(minor),1);
      return {date:bankDate(read(row,mapping.date),mapping.dateOrder),minor,
        reference:financeText(read(row,mapping.reference),94),description:financeText(read(row,mapping.description),240)};
    } catch {
      return {row:index+2,error:"V6_BANK_PARSE"} as const;
    }
  });
}
const fingerprint=(row:Omit<BankRow,"id">)=>[row.date,row.minor,normalizeBankText(row.reference),normalizeBankText(row.description)].join("|");
export function saveBankStatement(state:Trial,input:Omit<BankStatement,"id"|"rows"|"finalized">&{rows:Omit<BankRow,"id">[]}) {
  const book=writeFinance(state), bank=book.banks.find(row=>row.id===input.bankId);
  assertFinance(bank && validFinanceDate(input.from) && validFinanceDate(input.through) && input.from<=input.through &&
    dayCount(input.from,input.through)<=366 && input.rows.length>0 && input.rows.length<=500 && book.statements.length<36,"V6_BANK_PARSE");
  assertMinor(Math.abs(input.opening)); assertMinor(Math.abs(input.closing));
  assertFinance(!input.source.detectedBank || normalizeBankText(input.source.detectedBank)===normalizeBankText(bank.bankName) ||
    input.source.confirmedBankMismatch,"V6_BANK_MISMATCH");
  assertFinance(!book.statements.some(row=>row.bankId===bank.id && row.from<=input.through && row.through>=input.from),"V6_BANK_DUPLICATE");
  assertFinance(input.source.table.length<=501 && input.source.table.every(row=>row.length<=32 && row.every(cell=>cell.length<=512)),"V6_BANK_PARSE");
  const rows=input.rows.map(row=>{
    assertFinance(validFinanceDate(row.date) && row.date>=input.from && row.date<=input.through,"V6_BANK_PARSE");
    assertMinor(Math.abs(row.minor),1);
    return {...row,reference:financeText(row.reference,94),description:financeText(row.description,240),id:crypto.randomUUID()};
  });
  assertFinance(new Set(rows.map(fingerprint)).size===rows.length,"V6_BANK_DUPLICATE");
  assertFinance(input.opening+rows.reduce((sum,row)=>sum+row.minor,0)===input.closing,"V6_BANK_BALANCE");
  const prior=book.statements.find(row=>row.bankId===bank.id && dayCount(row.through,input.from)===2);
  const next=book.statements.find(row=>row.bankId===bank.id && dayCount(input.through,row.from)===2);
  assertFinance((!prior||prior.closing===input.opening) && (!next||next.opening===input.closing),"V6_BANK_BALANCE");
  const statement: BankStatement={...input,rows,id:crypto.randomUUID()};
  book.statements.push(statement);
  return statement;
}
function bankContext(state:Trial,statementId:string) {
  const book=financeBook(state), statement=book.statements.find(row=>row.id===statementId);
  const bank=book.banks.find(row=>row.id===statement?.bankId);
  assertFinance(statement && bank,"V6_BANK_PARSE");
  return {book,statement,bank};
}
function ledgerRows(state:Trial,accountId:string,through:string):LedgerBankRow[] {
  return state.journals.filter(entry=>entry.organizationId===state.companyId && isLedgerEntry(entry) && entry.date<=through)
    .flatMap(entry=>entry.lines.filter(line=>line.accountId===accountId).map(line=>({
      id:line.id,journalId:entry.id,date:entry.date,reference:entry.reference,description:entry.memo,minor:line.debitMinor-line.creditMinor,
    })));
}
export function unmatchedRows(state:Trial,statementId:string) {
  const {book,statement,bank}=bankContext(state,statementId);
  const consumed=new Map<string,number>();
  for(const item of book.settlements) {
    for(const row of [...item.bank,...item.ledger]) consumed.set(row.id,(consumed.get(row.id)??0)+row.amount);
  }
  const prior=book.statements.filter(row=>row.bankId===bank.id && row.finalized && row.through<statement.from)
    .sort((a,b)=>b.through.localeCompare(a.through))[0];
  const carried=new Set(prior?.finalized?.timingIds??[]);
  const ledger=ledgerRows(state,bank.accountId,statement.through)
    .filter(row=>row.date>=statement.from||carried.has(row.id));
  for(const adjustment of book.bankAdjustments.filter(row=>row.statementId===statementId)) {
    const entry=journal(state,adjustment.journalId);
    if (entry.status!=="POSTED") continue;
    const source=statement.rows.find(row=>row.id===adjustment.rowId);
    const posting=ledger.find(row=>row.journalId===entry.id);
    if(source && posting && posting.minor===source.minor) {
      consumed.set(source.id,Math.abs(source.minor));
      consumed.set(posting.id,Math.abs(posting.minor));
    }
  }
  const remaining=<T extends BankRow>(rows:T[])=>rows.map(row=>({...row,
    remaining:Math.abs(row.minor)-(consumed.get(row.id)??0)})).filter(row=>row.remaining>0);
  return {bank:remaining(statement.rows),ledger:remaining(ledger)};
}

export function suggestBankMatches(source:BankRow&{remaining:number},ledger:(LedgerBankRow&{remaining:number})[],tolerance:number) {
  const dayDistance=(date:string)=>Math.abs(Date.parse(date)-Date.parse(source.date))/86_400_000;
  const candidates=ledger.filter(row=>Math.sign(row.minor)===Math.sign(source.minor) &&
    dayDistance(row.date)<=tolerance && row.remaining<=source.remaining);
  const singles=candidates.filter(row=>row.remaining===source.remaining).map(row=>{
    const reference=normalizeBankText(source.reference);
    const sameReference=Boolean(reference && reference===normalizeBankText(row.reference));
    const sameDescription=Boolean(source.description && normalizeBankText(source.description)===normalizeBankText(row.description));
    const exactDate=row.date===source.date;
    return {ids:[row.id],score:60+(sameReference?20:0)+(sameDescription?10:0)+(exactDate?10:0),
      evidence:[sameReference?"reference":"",sameDescription?"description":"",exactDate?"same date":"date tolerance"].filter(Boolean)};
  });
  const nearest=candidates.filter(row=>row.remaining<source.remaining).sort((a,b)=>dayDistance(a.date)-dayDistance(b.date)||a.id.localeCompare(b.id)).slice(0,24);
  const pairs=nearest.flatMap((first,index)=>nearest.slice(index+1).filter(second=>first.remaining+second.remaining===source.remaining)
    .map(second=>({ids:[first.id,second.id],score:65,evidence:["grouped amount","date tolerance"]})));
  return [...singles,...pairs].sort((a,b)=>b.score-a.score||a.ids.join().localeCompare(b.ids.join())).slice(0,12);
}
export function confirmBankSettlement(state:Trial,statementId:string,selection:{bank:Settlement["bank"];ledger:Settlement["ledger"]}) {
  const {book,statement}=bankContext(state,statementId);
  assertFinance(!statement.finalized && selection.bank.length&&selection.ledger.length &&
    selection.bank.length+selection.ledger.length<=24,"V6_BANK_MATCH");
  const available=unmatchedRows(state,statementId);
  const validate=(items:Settlement["bank"],list:ReturnType<typeof unmatchedRows>["bank"])=>{
    assertFinance(new Set(items.map(row=>row.id)).size===items.length,"V6_BANK_MATCH");
    let direction=0, total=0;
    for(const item of items) {
      const row=list.find(value=>value.id===item.id);
      assertMinor(item.amount,1);
      assertFinance(row && row.remaining>=item.amount &&
        (!direction||direction===Math.sign(row.minor)),"V6_BANK_MATCH");
      direction=Math.sign(row.minor);
      total+=item.amount;
    }
    return total*direction;
  };
  assertFinance(validate(selection.bank,available.bank)===validate(selection.ledger,available.ledger),"V6_BANK_MATCH");
  assertFinance(!selection.bank.some(item=>book.bankAdjustments.some(row=>row.rowId===item.id && journal(state,row.journalId).status!=="REVERSED")),"V6_BANK_MATCH");
  const item={...selection,statementId,id:crypto.randomUUID(),at:new Date().toISOString()};
  book.settlements.push(item);
  return item;
}
export function draftBankAdjustment(state:Trial,statementId:string,rowId:string,kind:AdjustmentKind,counterId:string,counterparty:string) {
  const {book,statement,bank}=bankContext(state,statementId);
  const source=unmatchedRows(state,statementId).bank.find(row=>row.id===rowId);
  assertFinance(!statement.finalized && source && source.remaining===Math.abs(source.minor) &&
    !book.bankAdjustments.some(item=>item.rowId===rowId && journal(state,item.journalId).status!=="REVERSED"),"V6_BANK_MATCH");
  const account=scopedAccount(state,counterId);
  const expected:Partial<Record<AdjustmentKind,string>>={charge:"EXPENSE",interest:"REVENUE",deposit:"ASSET",unidentified:"LIABILITY"};
  assertFinance(account.id!==bank.accountId && (!expected[kind]||expected[kind]===account.type), "ACCOUNT");
  const incoming=["interest","deposit","unidentified"].includes(kind);
  assertFinance(kind==="ledger-error" || kind==="bank-error" || (incoming===(source.minor>0)),"V6_BANK_MATCH");
  assertFinance(kind!=="bank-error","V6_BANK_TIMING");
  assertFinance(!["deposit","unidentified","ledger-error"].includes(kind)||financeText(counterparty),"V6_BANK_COUNTERPARTY");
  const entry=financeJournal(state,source.date,"BNK","Bank adjustment / تسوية بنكية · "+kind,[
    {accountId:bank.accountId,signed:source.minor},{accountId:counterId,signed:-source.minor},
  ]);
  book.bankAdjustments.push({statementId,rowId,kind,journalId:entry.id,counterparty:financeText(counterparty)});
  return entry;
}
export function reconcileBank(state:Trial,statementId:string,timingIds:string[],adjustmentIds:string[]) {
  const {book,bank,statement}=bankContext(state,statementId);
  const open=unmatchedRows(state,statementId);
  assertFinance(new Set(timingIds).size===timingIds.length&&new Set(adjustmentIds).size===adjustmentIds.length,"V6_BANK_MATCH");
  const timing=timingIds.map(id=>{
    const row=open.ledger.find(row=>row.id===id);
    assertFinance(row,"V6_BANK_MATCH");
    return Math.sign(row.minor)*row.remaining;
  });
  const adjustments=adjustmentIds.map(id=>{
    const item=book.bankAdjustments.find(row=>row.statementId===statementId&&row.journalId===id);
    const posting=item?journal(state,item.journalId):undefined;
    assertFinance(item&&posting&&["DRAFT","PENDING_APPROVAL","APPROVED"].includes(posting.status),"V6_BANK_MATCH");
    return posting.lines.filter(line=>line.accountId===bank.accountId).reduce((sum,line)=>sum+line.debitMinor-line.creditMinor,0);
  });
  const ledger=ledgerBalance(state,bank.accountId,statement.through);
  const adjustedBank=statement.closing+timing.reduce((sum,value)=>sum+value,0);
  const adjustedLedger=ledger+adjustments.reduce((sum,value)=>sum+value,0);
  return {closing:statement.closing,ledger,adjustedBank,adjustedLedger,difference:adjustedBank-adjustedLedger,
    unresolvedBank:open.bank.length,unclassifiedLedger:open.ledger.length-timingIds.length};
}
export function finalizeBank(state:Trial,statementId:string,timingIds:string[]) {
  const {statement}=bankContext(state,statementId);
  const result=reconcileBank(state,statementId,timingIds,[]);
  assertFinance(!statement.finalized && !result.difference && !result.unresolvedBank && !result.unclassifiedLedger,"V6_BANK_BALANCE");
  statement.finalized={at:new Date().toISOString(),adjustedBank:result.adjustedBank,adjustedLedger:result.adjustedLedger,difference:0,
    timingIds:[...timingIds]};
}
