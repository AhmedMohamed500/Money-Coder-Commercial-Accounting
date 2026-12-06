import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { financePayload } from "@/application/pilot/finance-contracts";
import { assetPosition, reconcileAssets } from "@/application/public-trial/fixed-assets";
import { financeBook } from "@/application/public-trial/finance-book";
import { db } from "@/lib/db";
import { executePilotCommand } from "@/lib/pilot-accounting";
import { readCommercialOffice } from "@/lib/pilot-commercial-office";
import { executePilotFinance, readPilotBranchAnalytics, readPilotFinance } from "@/lib/pilot-finance";
import { readPilotWorkspace } from "@/lib/pilot-reporting";
import { executeCommercialPilot } from "@/lib/pilot-commercial";
import { executePilotImport } from "@/lib/pilot-excel-bridge";

describe.skipIf(process.env.RUN_DB_TESTS!=="1")("V6 local persistent Pilot",()=>{
  it("uses one ledger, a separate reviewer, tenant locks, and delegated read-only office controls",async()=>{
    expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
    vi.stubEnv("REAL_CLIENT_PILOT","1");
    vi.stubEnv("ADVANCED_FINANCE_PILOT","1");
    try {
      const person=(displayName:string)=>db.user.create({data:{email:randomUUID()+"@v6-fixture.test",passwordHash:"synthetic",displayName,emailVerifiedAt:new Date()}});
      const [owner,reviewer,outsider,officeUser]=await Promise.all([person("Owner"),person("Reviewer"),person("Outsider"),person("Office reviewer")]);
      const company=await db.organization.create({data:{legalName:"Synthetic V6 financial company",type:"COMMERCIAL_COMPANY",createdById:owner.id,
        memberships:{create:[{userId:owner.id,role:"COMPANY_OWNER"},{userId:reviewer.id,role:"COMPANY_MANAGER"}]}}});
      const office=await db.organization.create({data:{legalName:"Synthetic V6 accounting office",type:"ACCOUNTING_OFFICE",createdById:officeUser.id,
        memberships:{create:{userId:officeUser.id,role:"OFFICE_ACCOUNTANT"}}},include:{memberships:true}});
      const ownerScope={organizationId:company.id,actorUserId:owner.id};
      const reviewScope={...ownerScope,actorUserId:reviewer.id};
      const officeScope={...ownerScope,actorUserId:officeUser.id};
      const grants=["organization:view","accounting:view","accounting:review"];
      const engagement=await db.officeCompanyEngagement.create({data:{companyOrganizationId:company.id,officeOrganizationId:office.id,
        status:"ACTIVE",permissions:grants,requestedById:owner.id,staff:{create:{membershipId:office.memberships[0].id,userId:officeUser.id,permissions:grants}}}});
      await db.companyAccountingSettings.create({data:{organizationId:company.id,baseCurrency:"EGP",openingBalanceDate:new Date("2024-01-01")}});
      const period=await executePilotCommand(ownerScope,{action:"setup",name:"2024",start:"2024-01-01",end:"2024-12-31"});
      const cash=await executePilotCommand(ownerScope,{action:"account",code:"100",name:"Cash",class:"ASSET",normalSide:"DEBIT",parentId:null,postable:true});
      const init=await executePilotFinance(ownerScope,financePayload.parse({revision:0,command:{type:"asset-accounts"}}));
      const config=await readPilotFinance(ownerScope);
      const account=(code:string)=>config.state.accounts.find(row=>row.code===code)!.id;
      const raw={revision:init.revision,command:{type:"asset-add",input:{name:"Synthetic machinery",category:"machinery",description:"",serial:"V6-01",acquired:"2024-01-01",
        available:"2024-01-01",acquisition:12_000_000,attributable:0,residual:2_000_000,months:60,method:"straight",convention:"actual-days",
        custodian:"",location:"",branchId:"",centerId:"",fixedId:account("150"),accumulatedId:account("155"),expenseId:account("540"),fundingId:cash.id}}};
      await expect(readPilotFinance({...ownerScope,actorUserId:outsider.id})).rejects.toMatchObject({status:404});
      await expect(executePilotFinance(officeScope,financePayload.parse(raw))).rejects.toMatchObject({status:404});
      const concurrent=await Promise.allSettled([executePilotFinance(ownerScope,financePayload.parse(raw)),executePilotFinance(ownerScope,financePayload.parse(raw))]);
      expect(concurrent.filter(row=>row.status==="fulfilled")).toHaveLength(1);
      expect(concurrent.filter(row=>row.status==="rejected").map(row=>row.reason)).toMatchObject([{code:"STALE"}]);
      const {state}=await readPilotFinance(ownerScope);
      const book=financeBook(state), entryId=book.assetEvents[0].journalId;
      expect(book.assets).toHaveLength(1);
      expect(state.journals).toHaveLength(1);
      expect(state.journals[0].status).toBe("DRAFT");
      await expect(executePilotCommand(ownerScope,{action:"edit",journalId:entryId,version:1,date:"2024-01-01",
        reference:"INVALID",description:"Forbidden managed edit",documentId:null,lines:[{accountId:account("150"),debit:"20",credit:"0"},{accountId:cash.id,debit:"0",credit:"20"}]}))
        .rejects.toMatchObject({code:"V6_LINK"});
      await executePilotCommand(ownerScope,{action:"submit",journalId:entryId,version:1});
      await expect(executePilotCommand(ownerScope,{action:"approve",journalId:entryId,version:2})).rejects.toMatchObject({code:"SELF_APPROVAL"});
      await executePilotCommand(reviewScope,{action:"approve",journalId:entryId,version:2});
      await executePilotCommand(ownerScope,{action:"post",journalId:entryId,version:3});
      const dep=await executePilotFinance(ownerScope,financePayload.parse({revision:state.revision,command:{type:"asset-depreciation",month:"2024-01"}}));
      expect((await readCommercialOffice(officeUser.id,office.id)).clients[0].advancedFinance).toMatchObject({fixedNet:12_000_000,depreciationPending:1});
      await executePilotCommand(ownerScope,{action:"submit",journalId:dep.id,version:1});
      await executePilotCommand(reviewScope,{action:"approve",journalId:dep.id,version:2});
      await executePilotCommand(ownerScope,{action:"post",journalId:dep.id,version:3});
      const posted=(await readPilotFinance(ownerScope)).state;
      expect(assetPosition(posted,financeBook(posted).assets[0],"2024-01-31")).toMatchObject({net:11_833_333,accumulated:166_667});
      expect(reconcileAssets(posted,"2024-01-31").every(row=>row.difference===0)).toBe(true);
      await expect(executePilotCommand(ownerScope,{action:"reverse",journalId:entryId,date:"2024-02-01",description:"Has depreciation"}))
        .rejects.toMatchObject({code:"V6_ASSET_DEPENDENCY"});
      await executePilotCommand(ownerScope,{action:"close",periodId:period.id});
      await expect(executePilotFinance(ownerScope,financePayload.parse({revision:posted.revision,command:{type:"asset-depreciation",month:"2024-02"}}))).rejects.toThrow();
      expect((await readPilotFinance(ownerScope)).state.revision).toBe(posted.revision);
      const first=await executePilotFinance(ownerScope,{revision:posted.revision,command:{type:"branch-add",input:{
        name:"First synthetic branch",address:"",manager:"",warehouseIds:[],liquidIds:[],
      }}});
      const second=await executePilotFinance(ownerScope,{revision:first.revision,command:{type:"branch-add",input:{
        name:"Second synthetic branch",address:"",manager:"",warehouseIds:[],liquidIds:[],
      }}});
      await db.organizationMembership.create({data:{organizationId:company.id,userId:outsider.id,role:"COMPANY_ACCOUNTANT"}});
      await executePilotFinance(ownerScope,{revision:second.revision,command:{type:"branch-scope",userId:outsider.id,branchIds:[first.id],clear:false}});
      const memberScope={...ownerScope,actorUserId:outsider.id};
      await expect(readPilotFinance(memberScope)).rejects.toMatchObject({code:"V6_BRANCH_SCOPE"});
      await expect(readPilotWorkspace(outsider.id,company.id,{report:"ledger"})).rejects.toMatchObject({code:"V6_BRANCH_SCOPE"});
      await expect(readPilotBranchAnalytics(memberScope,first.id,"2024-01-01","2024-12-31")).resolves.toMatchObject({branch:{id:first.id}});
      await expect(readPilotBranchAnalytics(memberScope,second.id,"2024-01-01","2024-12-31")).rejects.toMatchObject({status:404});
      await executeCommercialPilot(ownerScope,{requestId:randomUUID(),command:{action:"initialize"}});
      const imported={fingerprint:"e".repeat(64),template:"v6-centers" as const,records:[{name:"Imported center",parentCode:"",branchCode:"BR-001",manager:"",budget:"12000"}]};
      const batch=await executePilotImport(ownerScope,{action:"stage",batch:imported});
      await expect(executePilotImport(ownerScope,{action:"approve",id:batch.id!,version:1})).rejects.toMatchObject({code:"SELF_APPROVAL"});
      await executePilotImport(reviewScope,{action:"approve",id:batch.id!,version:1});
      await executePilotImport(ownerScope,{action:"commit",id:batch.id!,version:2});
      expect(financeBook((await readPilotFinance(ownerScope)).state).centers[0]).toMatchObject({name:"Imported center",branchId:first.id,budget:1_200_000});
      await db.officeCompanyEngagement.update({where:{id:engagement.id},data:{status:"REVOKED",revokedAt:new Date()}});
      expect((await readCommercialOffice(officeUser.id,office.id)).clients).toEqual([]);
    }finally{vi.unstubAllEnvs();}
  },60_000);
});
