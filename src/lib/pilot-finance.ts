import type { Prisma } from "@prisma/client";
import { runFinanceCommand } from "@/application/public-trial/finance-commands";
import { financeBook, type FinanceBook } from "@/application/public-trial/finance-book";
import { inventoryBook } from "@/application/public-trial/inventory";
import { type Trial, TrialError } from "@/application/public-trial/ledger";
import type { PilotFinancePayload } from "@/application/pilot/finance-contracts";
import type { JournalEntry } from "@/domain/demo/types";
import { writeAudit } from "./audit";
import { db } from "./db";
import { lockPilotCompany } from "./pilot-accounting";
import { pilotCapabilities, PilotError } from "./pilot-access";
import { loadCommercialPilot } from "./pilot-commercial";
import { pilotFinanceEnabled } from "./pilot-finance-access";
import { canReadFullInventory } from "./pilot-stock-access";
import { warehousePermissions } from "./pilot-stock-access";
import { dimensionalReport } from "@/application/public-trial/finance-dimensions";
import { validFinanceDate } from "@/application/public-trial/v6-math";

type Tx=Prisma.TransactionClient;
type Scope={organizationId:string;actorUserId:string;request?:Request};
const date=(value:Date)=>value.toISOString().slice(0,10);
const fail=(code:string,status=409):never=>{throw new PilotError(code,status);};
const states={DRAFT:"DRAFT",SUBMITTED:"PENDING_APPROVAL",APPROVED:"APPROVED",POSTED:"POSTED",REJECTED:"REJECTED"} as const;
const minor=(value:bigint)=>{
  const number=Number(value);
  if(!Number.isSafeInteger(number)||number>10_000_000_000||number<0)return fail("V6_RANGE",422);
  return number;
};
const control=new Set(["asset-accounts","branch-add","branch-scope","center-add","dimension-status","bank-add","allocation-template","asset-estimate","asset-transfer","bank-finalize"]);
export function mapFinanceAccounts(state:Trial) {
  const book=financeBook(state);
  for(const account of state.accounts) {
    if(account.type==="ASSET") {
      if(account.code==="150"||account.code==="V6-150"||book.assets.some(row=>row.fixedId===account.id))account.trialRole="fixed";
      if(account.code==="155"||account.code==="V6-155"||book.assets.some(row=>row.accumulatedId===account.id))account.trialRole="accumulated";
      if(account.trialRole==="fixed"||account.trialRole==="accumulated") {
        account.statementGroup="NON_CURRENT_ASSET";
        account.contra=account.normalBalance==="CREDIT";
        account.statementSign=account.contra?-1:1;
      }
    }
    if(account.type==="EXPENSE"&&(account.code==="540"||account.code==="V6-540"))account.trialRole="depreciation";
  }
}
export async function loadFinanceLedger(tx:Tx,state:Trial) {
  const organizationId=state.companyId;
  const [record,raw]=await Promise.all([
    tx.pilotFinanceBook.findUnique({where:{organizationId}}),
    tx.pilotJournal.findMany({where:{organizationId},take:5001,orderBy:[{date:"asc"},{id:"asc"}],
      include:{lines:{orderBy:{position:"asc"}},commercialDocument:{select:{id:true}}}}),
  ]);
  if(raw.length>5000)return fail("V6_RANGE",422);
  if(record)state.finance={[organizationId]:record.book as unknown as FinanceBook};
  mapFinanceAccounts(state);
  const reversals=new Map(raw.filter(row=>row.status==="POSTED"&&row.reversalOfId).map(row=>[row.reversalOfId!,row]));
  state.journals=raw.map((row):JournalEntry=>{
    const reversal=reversals.get(row.id);
    return {id:row.id,organizationId,periodId:row.periodId,reference:row.reference,date:date(row.date),memo:row.description,
      status:reversal?"REVERSED":states[row.status],source:row.commercialDocument?"COMMERCIAL":row.reversalOfId?"REVERSAL":"MANUAL",
      revision:row.version,createdAt:row.createdAt.toISOString(),createdByRole:"COMPANY_ACCOUNTANT",postedAt:row.postedAt?.toISOString(),
      reversalOfId:row.reversalOfId??undefined,reversedById:reversal?.id,
      lines:row.lines.map(line=>({id:row.id+":"+line.position,accountId:line.accountId,description:"",
        debitMinor:minor(line.debitMinor),creditMinor:minor(line.creditMinor)}))};
  });
  state.revision=record?.revision??0;
  return state;
}
async function readAuthorized(tx:Tx,scope:Scope,branchSummary=false) {
  if(!pilotFinanceEnabled())return fail("NOT_FOUND",404);
  const grants=await pilotCapabilities(tx,scope.actorUserId,scope.organizationId);
  if(!grants.directMembership)return fail("NOT_FOUND",404);
  const {pilot,state}=await loadCommercialPilot(tx,scope.organizationId,grants.organization.tradeName||grants.organization.legalName);
  if(!pilot)return fail("BOOK_REQUIRED");
  await loadFinanceLedger(tx,state);
  const finance=financeBook(state);
  if(!branchSummary&&finance.branchScopes?.[scope.actorUserId])return fail("V6_BRANCH_SCOPE",403);
  if(!branchSummary&&!canReadFullInventory(state,scope.actorUserId))return fail("WAREHOUSE_VIEW_RESTRICTED",403);
  const inventory=inventoryBook(state);
  if(inventory&&!branchSummary)delete inventory.scopedUsers;
  return {state,canDraft:grants.draft,canReview:grants.review,canControl:grants.control};
}
export function readPilotFinance(scope:Scope) {
  return db.$transaction(async tx=>{
    const result=await readAuthorized(tx,scope);
    const people=result.canControl?await tx.organizationMembership.findMany({where:{organizationId:scope.organizationId,status:"ACTIVE",deletedAt:null,
      role:{notIn:["COMPANY_OWNER","COMPANY_MANAGER"]}},select:{userId:true,user:{select:{displayName:true}}},take:80}):[];
    if(!result.canControl)delete financeBook(result.state).branchScopes;
    return {...result,people:people.map(row=>({id:row.userId,name:row.user.displayName}))};
  },{isolationLevel:"RepeatableRead",timeout:15_000});
}
export function readPilotBranchAnalytics(scope:Scope,branchId:string,from:string,through:string) {
  return db.$transaction(async tx=>{
    if(!validFinanceDate(from)||!validFinanceDate(through)||from>through)return fail("INVALID_INPUT",400);
    const {state}=await readAuthorized(tx,scope,true);
    const finance=financeBook(state);
    const branch=finance.branches.find(row=>row.id===branchId);
    const allowed=finance.branchScopes?.[scope.actorUserId];
    const warehouse=warehousePermissions(state,scope.actorUserId);
    if(!branch||(allowed&&!allowed.includes(branch.id))||(warehouse&&branch.warehouseIds.some(id=>
      !warehouse[id]?.includes("view")||!warehouse[id]?.includes("cost"))))return fail("NOT_FOUND",404);
    const result=dimensionalReport(state,from,through);
    return {branch:{id:branch.id,code:branch.code,name:branch.name},from,through,totals:result.branches.get(branch.id)};
  },{isolationLevel:"RepeatableRead",timeout:15_000});
}
export function executePilotFinance(scope:Scope,payload:PilotFinancePayload) {
  const {organizationId,actorUserId}=scope;
  return db.$transaction(async tx=>{
    if(!pilotFinanceEnabled())return fail("NOT_FOUND",404);
    await lockPilotCompany(tx,organizationId);
    const {state,canControl,canDraft,canReview}=await readAuthorized(tx,scope);
    const {command,revision}=payload;
    const allowed=control.has(command.type)?canControl:command.type==="finding-review"?canReview:canDraft;
    if(!allowed)return fail("FORBIDDEN",403);
    if(state.revision!==revision)return fail("STALE",409);
    const originalJournals=new Set(state.journals.map(row=>row.id)), originalAccounts=new Set(state.accounts.map(row=>row.id));
    if(command.type==="asset-add"&&!command.input.relatedJournalId) {
      for(const [id,role] of [[command.input.fixedId,"fixed"],[command.input.accumulatedId,"accumulated"]] as const) {
        const account=state.accounts.find(row=>row.id===id&&row.type==="ASSET"&&row.normalBalance===(role==="fixed"?"DEBIT":"CREDIT"));
        if(account)account.statementGroup="NON_CURRENT_ASSET";
      }
    }
    if(command.type==="finding-review") {
      const actor=await tx.user.findUniqueOrThrow({where:{id:actorUserId},select:{displayName:true}});
      command.reviewer=actor.displayName;
    }
    let id:string,finance:FinanceBook;
    if(command.type==="branch-scope") {
      finance=financeBook(state);
      const member=await tx.organizationMembership.findFirst({where:{organizationId,userId:command.userId,status:"ACTIVE",
        deletedAt:null,role:{notIn:["COMPANY_OWNER","COMPANY_MANAGER"]}},select:{id:true}});
      if(!member||!command.branchIds.every(branch=>finance.branches.some(row=>row.id===branch&&row.active)))return fail("V6_BRANCH_SCOPE",403);
      const scopes=finance.branchScopes??={};
      if(command.clear)delete scopes[command.userId];
      else scopes[command.userId]=[...new Set(command.branchIds)];
      id=command.userId;
    } else {
      try { id=runFinanceCommand(state,command); }
      catch (error) { if(error instanceof TrialError)return fail(error.message);throw error; }
      finance=financeBook(state);
    }
    for(const account of state.accounts.filter(row=>!originalAccounts.has(row.id))) {
      await tx.pilotAccount.create({data:{id:account.id,organizationId,code:account.code,name:account.name,class:account.type,
        normalSide:account.normalBalance,active:account.active,postable:account.postingAllowed}});
    }
    for(const entry of state.journals.filter(row=>!originalJournals.has(row.id))) {
      if(entry.status!=="DRAFT"||entry.organizationId!==organizationId)return fail("INVALID_TRANSITION");
      await tx.pilotJournal.create({data:{id:entry.id,organizationId,periodId:entry.periodId,reference:entry.reference,
        date:new Date(entry.date+"T00:00:00Z"),description:entry.memo,createdById:actorUserId}});
      await tx.pilotJournalLine.createMany({data:entry.lines.map((row,index)=>({organizationId,journalId:entry.id,position:index+1,
        accountId:row.accountId,debitMinor:BigInt(row.debitMinor),creditMinor:BigInt(row.creditMinor)}))});
      for(const row of finance.analysis.filter(row=>row.journalId===entry.id)) {
        const index=entry.lines.findIndex(line=>line.id===row.lineId);
        if(index<0)return fail("V6_LINK");
        row.lineId=entry.id+":"+(index+1);
      }
    }
    const nextRevision=revision+1;
    const data={revision:nextRevision,book:JSON.parse(JSON.stringify(finance)) as Prisma.InputJsonValue};
    await tx.pilotFinanceBook.upsert({where:{organizationId},create:{organizationId,...data},update:data});
    await writeAudit({...scope,client:tx,action:"PILOT_ADVANCED_FINANCE",entityType:"PilotFinanceBook",entityId:organizationId,
      metadata:{command:command.type,targetId:id,revision:nextRevision}});
    return {id,revision:nextRevision};
  },{timeout:20_000});
}
