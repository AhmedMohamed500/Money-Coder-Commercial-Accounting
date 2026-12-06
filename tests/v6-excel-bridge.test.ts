import { expect, it } from "vitest";
import { applyBridge, reviewBridge, type BridgeImport } from "@/application/public-trial/excel-bridge";
import { financeBook } from "@/application/public-trial/finance-book";
import { runFinanceCommand } from "@/application/public-trial/finance-commands";
import { createCompany, emptyTrial } from "@/application/public-trial/ledger";

it("dry-runs opening asset accounts and saves an atomic draft with retained acquisition evidence",()=>{
  const state=emptyTrial();
  createCompany(state,{name:"Synthetic historical asset",activity:"Retail",year:2024,openingDate:"2024-01-01",preset:true});
  runFinanceCommand(state,{type:"asset-accounts"});
  const record={name:"Existing machine",category:"machinery",serial:"SYN-1",acquired:"2022-01-01",available:"2022-02-01",
    cost:"120000",directCosts:"0",residual:"20000",months:"36",method:"straight",annualRate:"0",fixedAccount:"150",
    accumulatedAccount:"155",expenseAccount:"540",fundingAccount:"300",branchCode:"",centerCode:"",journalReference:"",
    openingAccumulated:"40000",openingDate:"2024-01-01"};
  const batch:BridgeImport={template:"v6-assets",fingerprint:"a".repeat(64),records:[record]};
  const preview=reviewBridge(state,batch);
  expect(preview).toMatchObject({count:1,drafts:1,errors:[],debit:12_000_000,credit:12_000_000});
  expect(state.journals).toEqual([]);
  const invalid={...batch,records:[record,{...record,name:"Bad account",serial:"SYN-2",fundingAccount:"NO"}]};
  expect(reviewBridge(state,invalid).errors).toEqual([{row:3,code:"ACCOUNT"}]);
  expect(()=>applyBridge(state,invalid)).toThrow("BRIDGE_VALIDATION");
  expect(financeBook(state).assets).toEqual([]);
  applyBridge(state,batch);
  expect(financeBook(state).assets[0]).toMatchObject({serial:"SYN-1",acquired:"2022-01-01",months:36});
  expect(state.journals[0]).toMatchObject({date:"2024-01-01",status:"DRAFT"});
  expect(()=>applyBridge(state,batch)).toThrow("BRIDGE_DUPLICATE");
});
