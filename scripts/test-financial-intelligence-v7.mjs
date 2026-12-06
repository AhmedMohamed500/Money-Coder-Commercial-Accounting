import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { chromium } from "playwright-core";
import { emptyTrial } from "../src/application/public-trial/ledger.ts";
import { loadUnifiedExample } from "../src/application/public-trial/unified-example.ts";
import { trialTarget } from "./public-trial-host.mjs";

const evidence=resolve(process.env.V7_EVIDENCE??"test-artifacts/financial-intelligence-v7");
await mkdir(evidence,{recursive:true});
const server=await trialTarget(process.env.PUBLIC_TRIAL_URL);
const executablePath=[process.env.PUBLIC_TRIAL_CHROME,"C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path=>path&&existsSync(path));
const widths=[360,390,768,1024,1280,1440,1920],errors=[],external=[],exports=[],checks=[];
let browser;
try {
  browser=await chromium.launch({headless:true,executablePath,downloadsPath:evidence});
  function monitor(page) {
    page.on("pageerror", error=>errors.push(error.message));
    page.on("console", item=>{if(item.type()==="error")errors.push(item.text());});
    page.on("request",request=>{if(!request.url().startsWith(server.origin+"/")&&!request.url().startsWith("blob:"))external.push(request.url());});
  }
  for(const width of widths){
    const context=await browser.newContext({viewport:{width,height:900},acceptDownloads:true,reducedMotion:"reduce"});
    const page=await context.newPage();
    monitor(page);
    const button=name=>page.getByRole("button",{name,exact:true});
    const heading=name=>page.getByRole("heading",{name,exact:true});
    const shot=name=>page.screenshot({path:join(evidence,`${name}-${width}.png`),fullPage:true,animations:"disabled"});
    const nav=page.getByRole("navigation",{name:"Planning and statements",exact:true});
    const tab=name=>nav.getByRole("button",{name,exact:true}).click();
    assert.equal((await page.goto(server.origin+"/")).status(),200);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if([390,1440].includes(width))await shot("landing");
    await page.getByRole("link",{name:"الإقفال والتخطيط المالي",exact:true}).click();
    await button("افتح شركة V7 المالية").waitFor();
    if(width===1440)await shot("welcome");
    await button("افتح شركة V7 المالية").click();
    await heading("مركز الإقفال المالي").waitFor();
    assert.equal(await page.locator("main").getAttribute("dir"),"rtl");
    await button("English").click();
    await heading("Financial Close Center").waitFor();
    assert.equal(await page.locator("main").getAttribute("dir"),"ltr");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(width===390)await shot("mobile-close");
    if(width===1440){
      await shot("financial-close");
      await page.getByText("Checklist and close approval",{exact:true}).click();
      const checkbox=page.getByRole("checkbox");
      assert.equal(await checkbox.count(),18);
      for(const box of await checkbox.all())await box.check();
      await page.getByLabel("Prepared by",{exact:true}).fill("QA fictional preparer");
      await page.getByLabel("Reviewed by",{exact:true}).fill("QA fictional reviewer");
      await page.getByLabel("Closing evidence reference",{exact:true}).fill("Fictional January reconciliations");
      await button("Approve financial close").click();
      await page.getByText("QA fictional preparer · QA fictional reviewer · Fictional January reconciliations",{exact:true}).waitFor();
      await page.reload();
      await page.getByText("QA fictional preparer · QA fictional reviewer · Fictional January reconciliations",{exact:true}).waitFor();
      await page.getByText("Controlled reopening",{exact:true}).click();
      await page.getByLabel("Reviewer",{exact:true}).fill("QA fictional reviewer");
      await page.getByLabel("Reopening reason",{exact:true}).fill("Verify controlled reopening");
      await button("Reopen periods").click();
      await page.getByText(/Reopened · QA fictional reviewer/).waitFor();
      await shot("guardian-and-reopening");
    }
    await tab("Adjustments");
    await heading("Accounting Adjustment Center").waitFor();
    await page.getByText("32000.00 EGP",{exact:true}).waitFor();
    if(width===1440)await shot("adjustments");
    await tab("Adjusted trial balance");
    await heading("Adjusted trial balance").waitFor();
    if(width===1440)await shot("adjusted-trial");
    await tab("Cash flows");
    await heading("Cash flow statement · direct method").waitFor();
    const cash=page.locator("section.intelligence-report").filter({has:heading("Cash flow statement · direct method")});
    const closing=await cash.getByRole("row").filter({hasText:"Closing cash and equivalents"}).locator("td").last().innerText();
    assert.equal(closing,"144000.00");
    await heading("Operating cash reconciliation · indirect method").waitFor();
    if(width===1440){
      await shot("cash-flow");
      for(const extension of ["csv","xlsx"]){
        const [download]=await Promise.all([page.waitForEvent("download"),cash.getByRole("button",{name:extension.toUpperCase(),exact:true}).click()]);
        const file=join(evidence,"v7-cash-flow."+extension);
        await download.saveAs(file);
        const bytes=await readFile(file);
        const text=extension==="csv"?bytes.toString("utf8"):strFromU8(unzipSync(new Uint8Array(bytes))["xl/worksheets/sheet1.xml"]);
        assert.match(text,/Closing cash and equivalents/);assert.match(text,/144000\.00/);assert.doesNotMatch(text,/<f[\s>]/);
        exports.push(extension);
      }
      await page.pdf({path:join(evidence,"v7-cash-flow.pdf"),format:"A4",landscape:true,printBackground:true});
    }
    await tab("Changes in equity");await heading("Statement of changes in equity").waitFor();
    if(width===1440)await shot("equity");
    await tab("Budgets");await heading("Budget Center").waitFor();
    if(width===1440)await shot("budgets");
    await tab("Financial analysis");await heading("Financial analysis").waitFor();
    assert.doesNotMatch(await page.locator("main").innerText(),/\b(?:NaN|Infinity)\b/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if([390,1440].includes(width))await shot("analysis");
    if(width===1440){
      const side=page.getByRole("navigation",{name:"Workspace navigation",exact:true});
      await side.getByRole("button",{name:"Excel Bridge",exact:true}).click();
      await page.locator('select[name="bridgeTemplate"]').selectOption("v7-budget");
      await page.locator('input[name="bridgeFile"]').setInputFiles({name:"fictional-budget.csv",mimeType:"text/csv",
        buffer:Buffer.from("Version,Month,Account,Amount,Branch,CostCenter\r\nFictional imported budget,2026-03,400,325.00,,\r\n")});
      await button("Validate without saving").click();
      await page.getByRole("checkbox",{name:"I reviewed the fictional batch and approve saving it"}).check();
      await button("Save import batch").click();
      await page.getByText("Budget lines · 1",{exact:true}).waitFor();
      await shot("excel-budget-import");
      await side.getByRole("button",{name:"Dashboard",exact:true}).click();
      await page.getByRole("heading",{name:"Your company at a glance",exact:true}).waitFor();
      await shot("dashboard-and-sidebar");
      await button("Discover Money Coder in five minutes").click();
      await button("Next tour stop").click();
      await page.getByText("Review sales, purchasing and trade balances.",{exact:true}).waitFor();
      await button("Skip tour").click();
      await side.getByRole("button",{name:"Accounting office · simulation",exact:true}).click();
      await heading("Fictional company review").waitFor();
      await shot("office-simulation");
    }
    checks.push({width,arabic:true,english:true,cash:closing});
    await context.close();
  }
  const previous=emptyTrial();previous.locale="en";loadUnifiedExample(previous);
  const context=await browser.newContext();const page=await context.newPage();monitor(page);await page.goto(server.origin+"/");
  await page.evaluate(old=>new Promise((resolve,reject)=>{
    const result=indexedDB.open("money-coder-public-trial-v1",1);
    result.onerror=reject;
    result.onupgradeneeded=()=>result.result.createObjectStore("trial");
    result.onsuccess=()=>{const db=result.result,tx=db.transaction("trial","readwrite");tx.objectStore("trial").put(old,"state");tx.oncomplete=()=>{db.close();resolve();};tx.onerror=reject;};
  }),previous);
  await page.goto(server.origin+"/trial#cash-flow");
  await page.getByText("Choose the cash accounts to generate the statement.",{exact:true}).waitFor();
  assert.equal(await page.getByLabel("Select company").locator("option").count(),2);
  await page.reload();
  await page.getByText("Choose the cash accounts to generate the statement.",{exact:true}).waitFor();
  await context.close();
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  const result={origin:server.origin,checks,errors,external,exports,monthlyCloseReopen:true,legacyV6IndexedDB:true};
  await writeFile(join(evidence,"browser-results.json"),JSON.stringify(result,null,2)+"\n");
  console.log(JSON.stringify(result));
} finally {await browser?.close();await server.close();}
