import { describe, expect, it } from "vitest";
import { addAsset, assetPosition, changeAssetEstimate, depreciationPreview, draftAssetDisposal, draftAssetValueChange, draftDepreciation, reconcileAssets } from "@/application/public-trial/fixed-assets";
import { financeBook } from "@/application/public-trial/finance-book";
import { runFinanceCommand } from "@/application/public-trial/finance-commands";
import { closePeriod, createCompany, draftReversal, emptyTrial, transition, type Trial } from "@/application/public-trial/ledger";
import { depreciationSchedule } from "@/application/public-trial/v6-math";

const policy={basis:12_000_000,residual:2_000_000,from:"2024-01-01",months:60,method:"straight",convention:"actual-days"} as const;
function fixture() {
  const state=emptyTrial();
  createCompany(state,{name:"Synthetic asset company",activity:"Retail",year:2024,openingDate:"2024-01-01",preset:true});
  runFinanceCommand(state,{type:"asset-accounts"});
  const account=(code:string)=>state.accounts.find(row=>row.code===code&&row.organizationId===state.companyId)!.id;
  const input={name:"Example machinery",category:"machinery",description:"Synthetic fixed asset",serial:"TEST-27",acquired:policy.from,
    available:policy.from,acquisition:policy.basis,attributable:0,residual:policy.residual,months:policy.months,method:policy.method,
    convention:policy.convention,custodian:"Reviewer",location:"Example",branchId:"",centerId:"",fixedId:account("150"),
    accumulatedId:account("155"),expenseId:account("540"),fundingId:account("100")};
  return {state,account,input};
}
const post=(state:Trial,id:string)=>{for(const action of ["submit","approve","post"] as const)transition(state,id,action);};

describe("V6 fixed asset ledger",()=>{
  it("prorates actual days in leap February and uses cumulative cent rounding",()=>{
    const year=depreciationSchedule(policy,"2024-12-31");
    expect(year[0].amount).toBe(166_667);
    expect(year.reduce((sum,row)=>sum+row.amount,0)).toBe(2_000_000);
    expect(year.at(-1)?.net).toBe(10_000_000);
    expect(depreciationSchedule({...policy,from:"2024-02-15"},"2024-02-29")[0].amount).toBeGreaterThan(80_000);
    expect(depreciationSchedule({...policy,from:"2024-02-15",convention:"next-month"},"2024-02-29")).toEqual([]);
    const declining=depreciationSchedule({...policy,method:"declining",annualBasisPoints:2500});
    expect(declining[0].amount).toBe(250_000);
    expect(declining.at(-1)?.net).toBe(policy.residual);
    expect(declining.every(row=>row.net>=policy.residual)).toBe(true);
  });
  it("posts twelve approved monthly drafts once and reconciles every asset account",()=>{
    const {state,input}=fixture();
    const {asset,entry}=addAsset(state,input);
    expect(assetPosition(state,asset,"2024-01-31").net).toBe(0);
    expect(depreciationPreview(state,"2024-01")).toEqual([]);
    post(state,entry.id);
    expect(()=>draftDepreciation(state,"2024-02")).toThrow("V6_DEPRECIATION");
    for(let month=1;month<=12;month++) {
      const key="2024-"+String(month).padStart(2,"0");
      const draft=draftDepreciation(state,key);
      expect(draft.status).toBe("DRAFT");
      expect(()=>draftDepreciation(state,key)).toThrow("V6_DEPRECIATION");
      post(state,draft.id);
    }
    expect(assetPosition(state,asset,"2024-12-31")).toMatchObject({cost:12_000_000,accumulated:2_000_000,net:10_000_000});
    expect(reconcileAssets(state,"2024-12-31").every(row=>row.difference===0)).toBe(true);
  });
  it("rejects double recognition and closes depreciation with the financial period",()=>{
    const {state,input}=fixture();
    const {entry}=addAsset(state,input);
    post(state,entry.id);
    expect(()=>addAsset(state,{...input,relatedJournalId:entry.id})).toThrow("V6_LINK");
    expect(()=>addAsset(state,{...input,category:"land"})).toThrow("V6_INPUT");
    closePeriod(state,state.financialPeriods[0].id);
    expect(()=>draftDepreciation(state,"2024-01")).toThrow();
    expect(financeBook(state).assetEvents).toHaveLength(1);
  });
  it("applies estimate changes prospectively and posts an explicit gain or loss on disposal",()=>{
    const {state,input,account}=fixture();
    const {asset,entry}=addAsset(state,input);
    post(state,entry.id);
    const january=draftDepreciation(state,"2024-01");
    post(state,january.id);
    changeAssetEstimate(state,asset.id,"2024-02-01",2_000_000,24);
    const february=draftDepreciation(state,"2024-02");
    expect(january.lines[0].debitMinor).toBe(166_667);
    expect(february.lines[0].debitMinor).toBe(409_722);
    post(state,february.id);
    const position=assetPosition(state,asset,"2024-02-29");
    const disposal=draftAssetDisposal(state,asset.id,"2024-02-29",position.net+50_000,account("100"),account("400"),account("500"));
    expect(disposal.gain).toBe(50_000);
    post(state,disposal.entry.id);
    expect(assetPosition(state,asset,"2024-02-29")).toMatchObject({net:0,disposed:true});
    expect(reconcileAssets(state,"2024-02-29").every(row=>row.difference===0)).toBe(true);

    const second=fixture();
    const nonDepreciable=addAsset(second.state,{...second.input,method:"none",residual:0});
    post(second.state,nonDepreciable.entry.id);
    const writeOff=draftAssetDisposal(second.state,nonDepreciable.asset.id,"2024-02-29",0,"","",second.account("500"));
    expect(writeOff.gain).toBe(-12_000_000);
  });
  it("keeps a linked reversal historical and requires later movements to be reversed first",()=>{
    const {state,input}=fixture();
    const {asset,entry}=addAsset(state,input);
    post(state,entry.id);
    const january=draftDepreciation(state,"2024-01");
    post(state,january.id);
    const reverse=draftReversal(state,january.id,"2024-02-01","Reverse example depreciation");
    post(state,reverse.id);
    expect(assetPosition(state,asset,"2024-01-31").accumulated).toBe(166_667);
    expect(assetPosition(state,asset,"2024-02-29").accumulated).toBe(0);
    expect(reconcileAssets(state,"2024-02-29").every(row=>row.difference===0)).toBe(true);
  });
  it("revises the carrying amount only after a capital addition or impairment is posted",()=>{
    const {state,input,account}=fixture();
    const {asset,entry}=addAsset(state,input);
    post(state,entry.id);
    post(state,draftDepreciation(state,"2024-01").id);
    const addition=draftAssetValueChange(state,{assetId:asset.id,date:"2024-02-01",kind:"addition",minor:1_000_000,offsetId:account("100"),
      residual:2_000_000,months:59});
    expect(assetPosition(state,asset,"2024-02-01").net).toBe(11_833_333);
    expect(()=>draftDepreciation(state,"2024-02")).toThrow("V6_DEPRECIATION");
    post(state,addition.id);
    expect(assetPosition(state,asset,"2024-02-01").net).toBe(12_833_333);
    post(state,draftDepreciation(state,"2024-02").id);
    const before=assetPosition(state,asset,"2024-02-29").net;
    const impairment=draftAssetValueChange(state,{assetId:asset.id,date:"2024-03-01",kind:"impairment",minor:500_000,offsetId:account("500"),
      residual:2_000_000,months:58});
    post(state,impairment.id);
    expect(assetPosition(state,asset,"2024-03-01").net).toBe(before-500_000);
    expect(reconcileAssets(state,"2024-03-01").every(row=>row.difference===0)).toBe(true);
  });
});
