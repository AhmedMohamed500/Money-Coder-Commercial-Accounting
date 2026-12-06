import { z } from "zod";

const id=z.uuid();
const optionalId=z.union([id,z.literal("")]);
const lineId=z.string().regex(/^[0-9a-f-]{36}:\d{1,4}$/i);
const date=z.iso.date();
const amount=z.int().min(0).max(10_000_000_000);
const signed=z.int().min(-10_000_000_000).max(10_000_000_000);
const months=z.int().min(1).max(600);
const label=z.string().max(120);
const branch=z.object({name:label,address:z.string().max(200),manager:label,warehouseIds:z.array(id).max(40),liquidIds:z.array(id).max(40),mappedFrom:date.optional()});
const center=z.object({name:label,manager:label,parentId:optionalId,branchId:optionalId,budget:amount.optional()});
const allocation=z.object({mode:z.enum(["percent","fixed"]),full:z.boolean(),rows:z.array(z.object({centerId:id,value:amount})).max(30)});
const bankRow=z.object({date,minor:signed,reference:z.string().max(94),description:z.string().max(240)});
const asset=z.object({name:label,category:z.string().max(48),description:z.string().max(240),serial:label,acquired:date,available:date,
  acquisition:amount,attributable:amount,residual:amount,months,method:z.enum(["straight","declining","none"]),
  annualBasisPoints:z.int().min(0).max(10_000).optional(),convention:z.enum(["actual-days","next-month"]),
  custodian:label,location:label,branchId:optionalId,centerId:optionalId,fixedId:id,accumulatedId:id,expenseId:id,
  fundingId:optionalId,relatedJournalId:id.optional(),taxId:optionalId.optional(),tax:amount.optional(),openingAccumulated:amount.optional(),ledgerDate:date.optional()});

export const financePayload=z.object({revision:z.int().min(0).max(2_147_483_646),command:z.discriminatedUnion("type",[
  z.object({type:z.literal("asset-accounts")}),
  z.object({type:z.literal("asset-add"),input:asset}),
  z.object({type:z.literal("asset-estimate"),assetId:id,effective:date,residual:amount,months}),
  z.object({type:z.literal("asset-transfer"),assetId:id,date,branchId:optionalId,centerId:optionalId,location:label}),
  z.object({type:z.literal("asset-dispose"),assetId:id,date,proceeds:amount,receiptId:optionalId,gainId:optionalId,lossId:optionalId}),
  z.object({type:z.literal("asset-depreciation"),month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),cutoff:date.optional(),assetId:id.optional()}),
  z.object({type:z.literal("asset-value"),input:z.object({assetId:id,date,kind:z.enum(["addition","impairment"]),minor:amount,offsetId:id,residual:amount,months})}),
  z.object({type:z.literal("branch-add"),input:branch}),
  z.object({type:z.literal("branch-scope"),userId:id,branchIds:z.array(id).max(40),clear:z.boolean()}),
  z.object({type:z.literal("center-add"),input:center}),
  z.object({type:z.literal("dimension-status"),kind:z.enum(["branch","center"]),id,active:z.boolean()}),
  z.object({type:z.literal("line-analysis"),input:allocation.extend({journalId:id,lineId,branchId:optionalId,asOf:date})}),
  z.object({type:z.literal("allocation-template"),input:allocation.extend({name:label})}),
  z.object({type:z.literal("branch-transfer"),input:z.object({from:id,to:id,fromAccount:id,toAccount:id,date,minor:amount})}),
  z.object({type:z.literal("bank-add"),input:z.object({label,bankName:label,last4:z.string().regex(/^\d{4}$/),accountId:id,tolerance:z.int().min(0).max(31)})}),
  z.object({type:z.literal("statement-add"),input:z.object({bankId:id,from:date,through:date,opening:signed,closing:signed,
    rows:z.array(bankRow).min(1).max(500),source:z.object({label:z.string().regex(/^synthetic[-.][a-z.]+$/i).max(70),
      detectedBank:label,confirmedBankMismatch:z.boolean(),table:z.array(z.array(z.string().max(240)).max(24)).max(501)})})}),
  z.object({type:z.literal("bank-match"),statementId:id,selection:z.object({
    bank:z.array(z.object({id,amount})).min(1).max(23),ledger:z.array(z.object({id:lineId,amount})).min(1).max(23),
  })}),
  z.object({type:z.literal("bank-adjustment"),statementId:id,rowId:id,kind:z.enum(["charge","interest","deposit","withdrawal","bank-error","ledger-error","unidentified"]),accountId:id,counterparty:label}),
  z.object({type:z.literal("bank-finalize"),statementId:id,timing:z.array(lineId).max(500)}),
  z.object({type:z.literal("finding-review"),from:date,through:date,id:z.string().min(1).max(180),reviewer:label,action:z.enum(["assigned","note","resolved"]),evidence:z.string().min(1).max(240)}),
])});
export type PilotFinancePayload=z.infer<typeof financePayload>;
