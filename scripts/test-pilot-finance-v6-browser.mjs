import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { start } from "local-postgres/tmp";

const out=resolve("test-artifacts/advanced-finance-v6");
await mkdir(out,{recursive:true});
const host=Object.fromEntries(Object.entries(process.env).filter(([key])=>
  /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|SYSTEMDRIVE|COMSPEC|USERPROFILE|HOME|TEMP|TMP)$/i.test(key)));
const postgres=await start({host:"127.0.0.1",timeout:0,prewarm:false,
  postgresOptions:process.platform==="win32"?"-c unix_socket_directories=":undefined,
  postgres:{version:"17",strategy:"prefer-download",cacheDir:process.env.CLIENT_STAGING_PG_CACHE??resolve(".cache/local-postgres")}});
let app,browser,prisma;
try {
  assert.equal(new URL(postgres.dsn).hostname,"127.0.0.1");
  process.env.DATABASE_URL=postgres.dsn;
  process.env.REAL_CLIENT_PILOT="1";
  process.env.ADVANCED_FINANCE_PILOT="1";
  process.env.DEMO_ONLY_DEPLOYMENT="0";
  const migrated=spawnSync(process.execPath,[resolve("node_modules/prisma/build/index.js"),"migrate","deploy"],{
    env:{...host,DATABASE_URL:postgres.dsn,PRISMA_HIDE_UPDATE_MESSAGE:"true"},stdio:"inherit",
  });
  assert.equal(migrated.status,0);
  const {db}=await import("../src/lib/db.ts");
  prisma=db;
  const {executePilotCommand}=await import("../src/lib/pilot-accounting.ts");
  const {executePilotFinance,readPilotFinance}=await import("../src/lib/pilot-finance.ts");
  const person=displayName=>db.user.create({data:{displayName,email:randomUUID()+"@v6-local.test",emailVerifiedAt:new Date(),passwordHash:"synthetic-only"}});
  const [owner,reviewer,staff]=await Promise.all([person("Synthetic owner"),person("Synthetic independent reviewer"),person("Synthetic office accountant")]);
  const company=await db.organization.create({data:{type:"COMMERCIAL_COMPANY",legalName:"Synthetic Advanced Finance Company",createdById:owner.id,
    memberships:{create:[{userId:owner.id,role:"COMPANY_OWNER"},{userId:reviewer.id,role:"COMPANY_MANAGER"}]}}});
  const office=await db.organization.create({data:{type:"ACCOUNTING_OFFICE",legalName:"Synthetic Accounting Office",createdById:staff.id,
    memberships:{create:{userId:staff.id,role:"OFFICE_ACCOUNTANT"}}},include:{memberships:true}});
  const grants=["organization:view","accounting:view","accounting:review"];
  const engagement=await db.officeCompanyEngagement.create({data:{companyOrganizationId:company.id,officeOrganizationId:office.id,status:"ACTIVE",
    requestedById:owner.id,permissions:grants,staff:{create:{userId:staff.id,membershipId:office.memberships[0].id,permissions:grants}}}});
  await db.companyAccountingSettings.create({data:{organizationId:company.id,baseCurrency:"EGP",openingBalanceDate:new Date("2024-01-01")}});
  const scope={organizationId:company.id,actorUserId:owner.id};
  await executePilotCommand(scope,{action:"setup",name:"2024",start:"2024-01-01",end:"2024-12-31"});
  const {id:cash}=await executePilotCommand(scope,{action:"account",code:"100",name:"Cash",class:"ASSET",normalSide:"DEBIT",postable:true,parentId:null});
  await executePilotFinance(scope,{revision:0,command:{type:"asset-accounts"}});
  const snapshot=await readPilotFinance(scope);
  const account=code=>snapshot.state.accounts.find(row=>row.code===code).id;
  await executePilotFinance(scope,{revision:1,command:{type:"asset-add",input:{name:"Synthetic building asset",category:"building",
    description:"",serial:"TEST",available:"2024-01-01",acquired:"2024-01-01",acquisition:12_000_000,attributable:0,residual:2_000_000,months:60,
    method:"straight",convention:"actual-days",custodian:"",location:"",branchId:"",centerId:"",fixedId:account("150"),accumulatedId:account("155"),
    expenseId:account("540"),fundingId:cash}}});
  const created=await db.pilotJournal.findFirstOrThrow({where:{organizationId:company.id}});
  await executePilotCommand(scope,{action:"submit",journalId:created.id,version:1});
  await executePilotCommand({...scope,actorUserId:reviewer.id},{action:"approve",journalId:created.id,version:2});
  await executePilotCommand(scope,{action:"post",journalId:created.id,version:3});
  await executePilotFinance(scope,{revision:2,command:{type:"asset-depreciation",month:"2024-01"}});
  const listener=createServer();
  await new Promise((resolve,reject)=>{listener.once("error",reject);listener.listen(0,"127.0.0.1",resolve);});
  const port=listener.address().port;
  await new Promise(resolve=>listener.close(resolve));
  const origin="http://127.0.0.1:"+port;
  app=spawn(process.execPath,[resolve("node_modules/next/dist/bin/next"),"dev","--webpack","--hostname","127.0.0.1","--port",String(port)],{
    env:{...host,APP_URL:origin,DATABASE_URL:postgres.dsn,REAL_CLIENT_PILOT:"1",ADVANCED_FINANCE_PILOT:"1",DEMO_ONLY_DEPLOYMENT:"0",
      NEXT_TELEMETRY_DISABLED:"1",AUTH_SECRET:randomBytes(32).toString("hex"),RATE_LIMIT_BACKEND:"postgresql"},stdio:"inherit",windowsHide:true,
  });
  const chrome=[process.env.PUBLIC_TRIAL_CHROME,"C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path=>path&&existsSync(path));
  browser=await chromium.launch({headless:true,...(chrome?{executablePath:chrome}:{})});
  let available=false;
  for(let attempt=0;attempt<45&&!available;attempt++){
    try{available=(await fetch(origin+"/auth/login",{signal:AbortSignal.timeout(5000)})).ok;}
    catch{}
    if(!available)await new Promise(resolve=>setTimeout(resolve,750));
  }
  assert.ok(available,"Local Pilot never became ready");
  const view=await browser.newContext({viewport:{width:1440,height:1000}});
  async function as(user) {
    const token=randomBytes(32).toString("hex");
    await db.session.create({data:{userId:user.id,tokenHash:createHash("sha256").update(token).digest("hex"),expiresAt:new Date(Date.now()+300_000)}});
    await view.addCookies([{name:"money_coder_session",value:token,url:origin,httpOnly:true,sameSite:"Lax"}]);
  }
  const page=await view.newPage();
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await as(owner);
  const direct=await page.goto(origin+"/company/"+company.id+"/accounting/advanced?lang=en",{timeout:90_000});
  assert.equal(direct.status(),200);
  await page.getByRole("heading",{name:"Fixed asset dashboard",exact:true}).waitFor();
  await page.screenshot({path:join(out,"pilot-advanced-workspace.png"),fullPage:true,caret:"initial"});
  await as(staff);
  await page.goto(origin+"/office/"+office.id+"/commercial?lang=en",{timeout:90_000});
  const controls=page.locator("section.trial-card").filter({has:page.getByRole("heading",{name:"V6 accounting office controls",exact:true})});
  await controls.getByText("120000.00 EGP",{exact:true}).waitFor();
  await controls.screenshot({path:join(out,"13-pilot-office.png"),caret:"initial"});
  await db.officeCompanyEngagement.update({where:{id:engagement.id},data:{status:"REVOKED",revokedAt:new Date()}});
  await page.reload({timeout:90_000});
  await page.getByText("No authorized and assigned companies",{exact:true}).waitFor({state:"attached"});
  assert.equal(await controls.count(),0);
  assert.deepEqual(errors,[]);
  const result={pilot:true,delegatedOffice:true,revocation:true,errors,screenshot:"13-pilot-office.png"};
  await writeFile(join(out,"pilot-browser.json"),JSON.stringify(result,null,2)+"\n");
  console.log(JSON.stringify(result));
}finally{
  await browser?.close();
  if(app&&app.exitCode===null)app.kill();
  await prisma?.$disconnect();
  await postgres.stop({force:true});
}
