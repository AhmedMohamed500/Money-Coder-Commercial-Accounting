import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { chromium } from "playwright-core";
import { emptyTrial, createCompany, transition } from "../src/application/public-trial/ledger.ts";
import { runFinanceCommand } from "../src/application/public-trial/finance-commands.ts";
import { financeJournal } from "../src/application/public-trial/finance-book.ts";
import { addAsset, draftDepreciation, reconcileAssets } from "../src/application/public-trial/fixed-assets.ts";
import { createBranch, createCostCenter, setLineAnalysis, dimensionalReport } from "../src/application/public-trial/finance-dimensions.ts";
import { createBankAccount, draftBankAdjustment, reconcileBank, saveBankStatement } from "../src/application/public-trial/bank-reconciliation.ts";
import { trialTarget } from "./public-trial-host.mjs";

function fixture() {
  const state=emptyTrial();
  state.locale="en";
  createCompany(state,{name:"Synthetic Finance V6",activity:"Example",year:2024,openingDate:"2024-01-01",preset:true});
  runFinanceCommand(state,{type:"asset-accounts"});
  const account=code=>state.accounts.find(row=>row.code===code).id;
  const post=entry=>{for(const action of ["submit","approve","post"])transition(state,entry.id,action);return entry;};
  const first=createBranch(state,{name:"Cairo show room",address:"",manager:"Example",warehouseIds:[],liquidIds:[account("100")]});
  const second=createBranch(state,{name:"Alexandria branch",address:"",manager:"Example",warehouseIds:[],liquidIds:[account("110")]});
  const centers=["Administration","Sales","Operations"].map((name,index)=>createCostCenter(state,{
    name,manager:"",parentId:"",branchId:index===1?second.id:first.id,budget:1000000,
  }));
  const {asset,entry}=addAsset(state,{name:"Example manufacturing machine",category:"machinery",description:"Synthetic example | fixed assets",
    serial:"ASSET-EXAMPLE",acquired:"2024-01-01",available:"2024-01-01",acquisition:12_000_000,attributable:0,residual:2_000_000,
    months:60,method:"straight",convention:"actual-days",custodian:"Example employee",location:"Synthetic site",branchId:first.id,centerId:centers[2].id,
    fixedId:account("150"),accumulatedId:account("155"),expenseId:account("540"),fundingId:account("300")});
  post(entry);
  post(draftDepreciation(state,"2024-01"));
  const rent=post(financeJournal(state,"2024-01-12","RENT","Synthetic rent",[{accountId:account("500"),signed:1_200_000},{accountId:account("100"),signed:-1_200_000}]));
  setLineAnalysis(state,{journalId:rent.id,lineId:rent.lines[0].id,branchId:first.id,asOf:rent.date,mode:"percent",full:true,
    rows:centers.map((center,index)=>({centerId:center.id,value:[2500,4000,3500][index]}))});
  const bank=createBankAccount(state,{label:"Operating account",bankName:"Money Coder Example Bank",last4:"1122",accountId:account("110"),tolerance:3});
  const activity=(date,memo,value)=>post(financeJournal(state,date,"EXB",memo,[{accountId:account("110"),signed:value},{accountId:account("100"),signed:-value}]));
  activity("2024-01-01","Opening bank balance",4_900_000);
  const transit=activity("2024-01-22","Deposit in transit",300_000);
  const check=activity("2024-01-25","Outstanding payment",-400_000);
  const statement=saveBankStatement(state,{bankId:bank.id,from:"2024-01-02",through:"2024-01-31",opening:4_900_000,closing:5_000_000,
    source:{label:"synthetic.csv",detectedBank:"",confirmedBankMismatch:false,table:[]},rows:[
      {date:"2024-01-18",reference:"FEE-1",description:"Synthetic bank charge",minor:-50_000},
      {date:"2024-01-19",reference:"DEP-1",description:"Synthetic direct customer deposit",minor:150_000},
    ]});
  const fee=draftBankAdjustment(state,statement.id,statement.rows[0].id,"charge",account("500"),"");
  const deposit=draftBankAdjustment(state,statement.id,statement.rows[1].id,"deposit",account("120"),"Synthetic customer");
  return {state,asset,statement,bank,reconciliation:reconcileBank(state,statement.id,[transit.lines[0].id,check.lines[0].id],[fee.id,deposit.id])};
}

const evidence=resolve(process.env.V6_EVIDENCE??"test-artifacts/advanced-finance-v6");
await mkdir(evidence,{recursive:true});
const chrome=[process.env.PUBLIC_TRIAL_CHROME,"C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path=>path&&existsSync(path));
const data=fixture(), server=await trialTarget(process.env.PUBLIC_TRIAL_URL);
const browser=await chromium.launch({headless:true,...(chrome?{executablePath:chrome}:{}),downloadsPath:evidence});
const errors=[], outside=[], milestones=[];
const monitor=(page)=>{
  page.on("pageerror",error=>errors.push(error.message));
  page.on("console",entry=>{if(entry.type()==="error")errors.push(entry.text());});
  page.on("request",request=>{if(!request.url().startsWith(server.origin+"/")&&!request.url().startsWith("blob:"))outside.push(request.url());});
};
const card=(page,title)=>page.locator("section.trial-card").filter({has:page.getByRole("heading",{name:title,exact:true})});
const shot=async(page,title,file)=>{
  const block=card(page,title);
  await block.screenshot({path:join(evidence,file),animations:"disabled"});
  milestones.push(file);
};
const load=async(page,route)=>{
  const res=await page.goto(server.origin+"/trial"+(route?"#"+route:""),{waitUntil:"load"});
  if(!res)await page.reload({waitUntil:"load"});
  else assert.equal(res.status(),200);
};
const seed=async(page,state)=>{
  await page.goto(server.origin+"/");
  await page.evaluate(state=>new Promise((resolve,reject)=>{
    const request=indexedDB.open("money-coder-public-trial-v1",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("trial");
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result,transaction=db.transaction("trial","readwrite");
      transaction.objectStore("trial").put(state,"state");
      transaction.oncomplete=()=>{db.close();resolve();};transaction.onabort=()=>reject(transaction.error);
    };
  }),state);
};
try {
  const desk=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:"reduce",acceptDownloads:true});
  const page=await desk.newPage();
  monitor(page);
  await seed(page,data.state);
  await page.getByRole("link",{name:"الأصول الثابتة والإهلاك",exact:true}).waitFor();
  await page.screenshot({path:join(evidence,"14-landing.png"),fullPage:true,animations:"disabled"});
  await load(page,"assets");
  await shot(page,"Fixed asset dashboard","01-asset-dashboard.png");
  await shot(page,"Asset register","02-asset-register.png");
  await page.getByRole("button",{name:data.asset.code,exact:true}).click();
  await shot(page,data.asset.code+" · "+data.asset.name,"03-asset-detail.png");
  await page.getByText("Depreciation schedule",{exact:true}).click();
  await page.locator("details").filter({has:page.getByText("Depreciation schedule",{exact:true})}).screenshot({path:join(evidence,"04-depreciation-schedule.png"),animations:"disabled"});
  await page.getByLabel("Depreciation month",{exact:true}).fill("2024-02");
  await page.getByRole("button",{name:"Calculate and preview journal",exact:true}).click();
  await page.getByRole("heading",{name:"Depreciation journal preview",exact:true}).waitFor();
  await shot(page,"Monthly depreciation batch","05-depreciation-preview.png");
  await page.getByRole("button",{name:"Create draft for review",exact:true}).click();
  await page.getByText(/^DEP-/).first().waitFor();
  await load(page,"centers");
  await shot(page,"Cost center profitability","06-cost-center-dashboard.png");
  const editor=card(page,"Cost allocation editor");
  await editor.locator('select[name="postedJournal"]').selectOption(data.state.journals.find(row=>row.memo==="Synthetic rent").id);
  await editor.locator('select[name="postedLine"]').selectOption(data.state.journals.find(row=>row.memo==="Synthetic rent").lines[0].id);
  await shot(page,"Cost allocation editor","07-allocation-editor.png");
  await load(page,"branches");
  await shot(page,"Branch comparison","08-branch-comparison.png");
  await load(page,"banking");
  await page.getByRole("button",{name:"Load synthetic XLSX",exact:true}).click();
  await card(page,"Bank statement import").getByText("Synthetic bank charge",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Load synthetic text PDF",exact:true}).click();
  await card(page,"Bank statement import").getByRole("status").waitFor({state:"hidden"});
  await card(page,"Bank statement import").getByText("Synthetic bank charge",{exact:true}).waitFor();
  await shot(page,"Bank statement import","09-bank-import.png");
  await shot(page,"Smart matching workspace","10-bank-matching.png");
  await card(page,"Bank reconciliation statement").getByText(/EXB-.*Deposit in transit/).check();
  await card(page,"Bank reconciliation statement").getByText(/EXB-.*Outstanding payment/).check();
  assert.equal(await card(page,"Bank reconciliation statement").getByText("49000.00 EGP",{exact:true}).count(),2);
  await shot(page,"Bank reconciliation statement","11-bank-reconciliation.png");
  await page.pdf({path:join(evidence,"bank-reconciliation.pdf"),format:"A4",landscape:true,printBackground:true});
  await load(page,"advanced-guardian");
  await shot(page,"Guardian Advanced","12-guardian.png");
  const mobileContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
  const mobile=await mobileContext.newPage();
  monitor(mobile);
  await seed(mobile,{...data.state,locale:"ar"});
  await load(mobile,"assets");
  await mobile.getByRole("heading",{name:"لوحة الأصول الثابتة",exact:true}).waitFor();
  assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await mobile.screenshot({path:join(evidence,"15-mobile-workspace.png"),fullPage:true,animations:"disabled"});
  await mobileContext.close();await desk.close();
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  const started=performance.now();
  for(let sample=0;sample<100;sample++)dimensionalReport(data.state,"2024-01-01","2024-12-31");
  const results={milestones,reconciliation:data.reconciliation,assetDifferences:reconcileAssets(data.state,"2024-01-31"),
    performance:{dimensionalReport100RunsMs:Math.round(performance.now()-started)},errors,outside};
  await writeFile(join(evidence,"results.json"),JSON.stringify(results,null,2)+"\n");
  console.log(JSON.stringify(results));
}finally{await browser.close();await server.close();}
