import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { defaultOutput, trialTarget } from "./public-trial-host.mjs";

const output = process.argv[2] ? resolve(process.argv[2]) : defaultOutput;
const evidence = resolve(process.env.PUBLIC_TRIAL_EVIDENCE ?? "test-artifacts/public-trial");
const views = join(evidence, "after");
const clarity = join(evidence, "clarity");
const widths = [390, 768, 1280, 1440, 1920];
const browserPath = [process.env.PUBLIC_TRIAL_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path => path && existsSync(path));
const cash = /^100 ·/;
const capital = /^300 ·/;
const sales = /^400 ·/;
const expense = /^500 ·/;
const companyA = "Example Island N4D7";
const companyB = "Example Orchard T3R2";
const protocol = await trialTarget(process.env.PUBLIC_TRIAL_URL, output);
const origin = protocol.origin;
const undesired = [];
const pageErrors = [];
const paths = new Set();
const results = [];
let requestCount = 0;
let browser;

const button = (page, name) => page.getByRole("button", { name, exact: true });
async function visible(locator) { await locator.waitFor({ state: "visible" }); }
async function saved(page) { await visible(page.getByText("Saved on this device.", { exact: true })); }
async function nav(page, name) {
  const item=page.locator("#workspace-nav").getByRole("button",{name,exact:true});
  if (page.viewportSize().width<=1000) await button(page,"Menu").click();
  await item.click();
}
async function snap(page,name) { await page.screenshot({path:join(views,name+".png"),fullPage:true,animations:"disabled"}); }
async function loadLandingImages(page){
  const images=page.locator(".v6-sectors img");
  for(const image of await images.all()){
    await image.scrollIntoViewIfNeeded();
    assert.equal(await image.evaluate(element=>element.decode().then(()=>element.naturalWidth>=840).catch(()=>false)),true);
  }
  await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0);});
}
async function checkHeroClarity(page) {
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  const measured=await page.evaluate(()=>{
    const headline=document.querySelector(".v6-hero-copy h1");
    const [first,second]=headline.children;
    const inkBounds=(element)=>{
      const range=document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect();
    };
    const hasRasterLayer=(selector)=>{
      for(let element=document.querySelector(selector); element; element=element.parentElement){
        const style=getComputedStyle(element);
        if(style.transform!=="none"||style.filter!=="none")return true;
      }
      return false;
    };
    return {
      cssWidth:innerWidth,scale:devicePixelRatio,
      headlineGap:Math.round((inkBounds(second).top-inkBounds(first).bottom)*10)/10,
      lineHeights:[first.getBoundingClientRect().height,second.getBoundingClientRect().height],
      typography:getComputedStyle(headline).letterSpacing,
      rasterLayers:[".v6-hero .v6-laptop-screen"].filter(hasRasterLayer),
    };
  });
  assert.ok(measured.headlineGap>=8,"Arabic headline rows need visual breathing room: "+JSON.stringify(measured));
  assert.equal(measured.typography,"normal","Arabic glyphs should use natural tracking");
  assert.deepEqual(measured.rasterLayers,[],"Device interface text must not be transformed or filtered");
  assert.ok(Math.abs(measured.lineHeights[0]-measured.lineHeights[1])<1,"Both desktop headline clauses must stay on one line");
  return measured;
}
async function checkChoices(page, columns) {
  const cards = page.locator(".v2-choice-grid > label");
  await visible(cards.first());
  assert.deepEqual(await cards.evaluateAll(labels => {
    const rows = new Map();
    for (const label of labels) {
      const card = label.getBoundingClientRect();
      const radio = label.querySelector("input").getBoundingClientRect();
      const text = label.querySelector("span").getBoundingClientRect();
      const inside = [radio, text].every(rect => rect.left >= card.left && rect.right <= card.right &&
        rect.top >= card.top && rect.bottom <= card.bottom);
      if (!inside || radio.width < 16 || radio.width > 24 || radio.left < text.right || Math.abs(radio.top - text.top) > 8) {
        throw new Error("Misaligned RTL choice: " + label.innerText);
      }
      rows.set(card.top, (rows.get(card.top) ?? 0) + 1);
    }
    return [...rows.values()];
  }), columns);
}
async function checkOnboardingLayout(page, desktop, capture) {
  await page.goto(origin + "/trial");
  await button(page, "إعداد شركة جديدة").click();
  await page.getByLabel("اسم الشركة التجريبية").fill("شركة اختبار تنسيق النماذج");
  await button(page, "متابعة").click();
  await checkChoices(page, desktop ? [4, 3] : [2, 2, 2, 1]);
  await page.locator(".v2-choice-grid label span").filter({ hasText: /^الخدمات$/ }).click();
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.getByRole("radio", { name: "التصنيع", exact: true }).isChecked(), true);
  await capture("01-activity");
  await button(page, "متابعة").click();
  await button(page, "متابعة").click();
  await checkChoices(page, [2]);
  await capture("02-chart");
  await button(page, "متابعة").click();
  await checkChoices(page, [2]);
  await page.getByRole("radio", { name: /^أدخلها بقيد افتتاحي/ }).check();
  await button(page, "متابعة").click();
  await button(page, "إنشاء الشركة").click();
  const lines = page.locator(".trial-entry[data-opening] .trial-line");
  await visible(lines.last());
  const fields = await page.locator(".trial-entry[data-opening] .trial-fields label").evaluateAll(labels =>
    labels.map(label => label.getBoundingClientRect().top));
  assert.equal(fields[0], fields[1]);
  assert.equal(fields[2], fields[3]);
  assert.equal(desktop, fields[0] === fields[2], "Opening metadata must fit one row on desktop and two on mobile");
  const [first, second] = await lines.evaluateAll(cards => cards.map(card => {
    const pos = node => { const { left, right, top } = node.getBoundingClientRect(); return { left, right, top }; };
    return { ...pos(card), labels: [...card.querySelectorAll("label")].map(pos) };
  }));
  assert.equal(desktop, Math.abs(first.top - second.top) < 1, "Opening line cards must fit their container: " + JSON.stringify([first, second]));
  if (desktop) assert.ok(first.left >= second.right, "Opening lines must follow RTL order");
  for (const { labels: [account, debit, credit] } of [first, second]) {
    assert.equal(debit.top, credit.top, "Debit and credit must share a row");
    assert.equal(desktop, account.top === debit.top);
    assert.ok(debit.left >= credit.right, "Debit and credit must not overlap");
  }
  await fit(page, page.viewportSize().width);
  await capture("03-opening");
}
async function selectLabel(element, match) {
  const options = await element.locator("option").evaluateAll(nodes => nodes.map(node => ({ label: node.label, value: node.value })));
  const option = options.find(item => match.test(item.label));
  assert.ok(option, "Missing option " + match + " in " + options.map(item => item.label).join(", "));
  await element.selectOption(option.value);
}
async function template(page, kind, reference, description, amount, debit, credit, attachment, capture=false) {
  await nav(page,"Financial operations");
  await button(page,kind).click();
  await page.getByLabel("Transaction reference").fill(reference);
  await page.getByLabel("Transaction description").fill(description);
  await page.getByLabel("Amount (EGP)").fill(amount);
  await selectLabel(page.getByLabel("Debit account"), debit);
  await selectLabel(page.getByLabel("Credit account"), credit);
  if (attachment) await selectLabel(page.getByLabel("Sample attachment"),attachment);
  await visible(page.getByText("Projected posting impact",{exact:true}));
  assert.match(await page.locator(".v2-impact").innerText(),new RegExp(amount.replace(".","\\.")));
  assert.match(await page.locator(".v2-guide-body .v2-callout").innerText(),new RegExp(amount.replace(".","\\.")));
  await button(page, "Preview journal").click();
  await visible(page.getByRole("heading",{name:"Journal preview before saving"}));
  assert.equal((await databaseState(page)).journals.some(entry=>entry.reference===reference),false);
  if(capture) { await snap(page,"08-guided-transaction"); await snap(page,"09-journal-preview"); }
  await button(page,"Confirm and save draft").click();
  await visible(page.locator("[data-entry=detail]").getByRole("heading", { name: reference + " · Draft" }));
}
async function journal(page, { reference, description, debit, credit, debitValue, creditValue, date, attachment }) {
  await page.getByLabel("Journal reference").fill(reference);
  await page.getByLabel("Journal description").fill(description);
  if (date) await page.getByLabel("Journal date").fill(date);
  if (attachment) await selectLabel(page.getByLabel("Sample attachment"), attachment);
  const lines = page.locator(".trial-line");
  await selectLabel(lines.nth(0).locator("select"), debit);
  await selectLabel(lines.nth(1).locator("select"), credit);
  await lines.nth(0).getByLabel("Debit", { exact: true }).fill(debitValue);
  await lines.nth(1).getByLabel("Credit", { exact: true }).fill(creditValue);
  await button(page, "Save draft").click();
}
async function approval(page) {
  await button(page, "Submit for review").click();
  await button(page, "Simulate approval").click();
  await visible(button(page, "Post entry"));
}
async function post(page, reference) {
  await approval(page);
  await button(page, "Post entry").click();
  await button(page,"Confirm posting").click();
  await visible(page.locator("[data-entry=detail]").getByRole("heading", { name: reference ? reference + " · Posted" : /REV-.* · Posted/ }));
}
async function create(page, name, preset, screenshot=false) {
  await page.getByLabel("Example company name").fill(name);
  await button(page,"Continue").click();
  await page.getByRole("radio",{name:"Services",exact:true}).check();
  if(screenshot) {
    await snap(page,"03-onboarding");
    await button(page,"Save and continue later").click();
    await saved(page);
    await page.reload();
    await button(page,"Continue company setup").click();
    assert.equal(await page.getByRole("radio",{name:"Services",exact:true}).isChecked(),true);
  }
  await button(page,"Continue").click();
  await page.getByRole("spinbutton",{name:"Financial year"}).fill("2026");
  await button(page,"Continue").click();
  if (!preset) await page.getByRole("radio",{name:/Blank chart/}).check();
  await button(page,"Continue").click();
  await button(page,"Continue").click();
  await button(page, "Create company").click();
  await visible(page.locator(".v2-breadcrumb").filter({hasText:name}));
}
async function context(options={}) {
  const isolated = await browser.newContext({ viewport: { width: 1440, height: 920 }, acceptDownloads: true, serviceWorkers: "block", ...options });
  isolated.on("page", page => {
    page.setDefaultTimeout(8000);
    if (process.env.PUBLIC_TRIAL_URL) page.setDefaultNavigationTimeout(30_000);
    page.on("pageerror", error => pageErrors.push(error.message));
    page.on("console", entry => { if (entry.type() === "error" && /content security policy|hydration/i.test(entry.text())) pageErrors.push(entry.text()); });
    page.on("websocket", socket => undesired.push("WebSocket " + socket.url()));
  });
  await isolated.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    requestCount++;
    paths.add(url.pathname);
    if (url.origin !== origin || url.search || req.method() !== "GET" || req.postData() ||
        [companyA, companyB, "SYNTHETIC-LEDGER-N4D7", "150.37", "40.12"].some(value => decodeURIComponent(url.href).includes(value))) {
      undesired.push(req.method() + " " + url.href);
      await route.abort();
    } else await route.continue();
  });
  return isolated;
}
async function fit(page, width) {
  await page.setViewportSize({ width, height: 920 });
  assert.equal(await page.locator("body").evaluate(body => body.scrollWidth <= window.innerWidth), true, "Page overflows at " + width);
}
async function metric(page, name, amount) {
  const metric = page.locator(".trial-report .trial-metrics div").filter({ has: page.getByText(name, { exact: true }) });
  assert.equal(await metric.locator("strong").textContent(), amount);
}

function legacyTrial() {
  const organizationId="v1-company";
  const date="2026-01-01";
  const account=(id,code,name,type,normalBalance,statementGroup)=>({id,organizationId,code,name,type,normalBalance,statementGroup,
    level:0,contra:false,statementSign:1,postingAllowed:true,active:true,openingBalanceMinor:0});
  return {
    version:1, revision:21, companyId:organizationId, locale:"en",
    companies:[{id:organizationId,name:"V1 Example",activity:"Fictional services",year:2026,openingDate:date,currency:"EGP"}],
    accounts:[account("v1-cash","100","النقدية / Cash","ASSET","DEBIT","CURRENT_ASSET"),
      account("v1-capital","300","رأس المال / Capital","EQUITY","CREDIT","EQUITY")],
    financialPeriods:[{id:"v1-jan",organizationId,name:"2026-01",startsAt:date,endsAt:"2026-01-31",status:"OPEN",reopeningRequiresApproval:true}],
    documents:[{id:"v1-invoice",organizationId,kind:"invoice",createdAt:date+"T00:00:00.000Z"}],
    history:[{id:"v1-event",organizationId,entryId:"v1-open",action:"POSTED",at:date+"T00:00:00.000Z"}],
    acknowledgements:[{organizationId,entryId:"v1-open",rule:"BALANCE",revision:1}],
    journals:[{id:"v1-open",organizationId,periodId:"v1-jan",reference:"V1-POSTED",memo:"Existing trial",source:"OPENING",status:"POSTED",date,
      revision:4,createdAt:date+"T00:00:00.000Z",postedAt:date+"T00:00:00.000Z",createdByRole:"COMPANY_ACCOUNTANT",sourceDocumentId:"v1-invoice",
      lines:[{id:"v1-debit",accountId:"v1-cash",description:"",debitMinor:98765,creditMinor:0},
        {id:"v1-credit",accountId:"v1-capital",description:"",debitMinor:0,creditMinor:98765}]}],
  };
}

async function databaseState(page, seed) {
  return page.evaluate(model=>new Promise((done,fail)=>{
    const open=indexedDB.open("money-coder-public-trial-v1",1);
    open.onerror=()=>fail(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction("trial",model?"readwrite":"readonly");
      const table=tx.objectStore("trial");
      const request=model?table.put(model,"state"):table.get("state");
      tx.onabort=()=>fail(tx.error);
      tx.oncomplete=()=>{db.close();done(request.result);};
    };
  }),seed);
}

try {
  await mkdir(views, { recursive: true });
  await mkdir(clarity, { recursive: true });
  for (const path of ["/", "/trial", "/trial/", "/sample-invoice.svg", "/sample-receipt.svg"]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get("content-security-policy"), /connect-src 'none'/);
    await response.arrayBuffer();
  }
  for (const path of ["/demo", "/admin", "/api/auth/login", "/api/guardian", "/.env"]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 404, path);
    await response.arrayBuffer();
  }
  const mutation = await fetch(origin + "/trial", { method: "POST", body: "synthetic probe" });
  assert.equal(mutation.status, 405);
  await mutation.arrayBuffer();
  results.push("Static routes, security headers and server-route isolation");

  browser = await chromium.launch({ executablePath: browserPath, headless: true, downloadsPath: evidence });
  const scaled=await context({viewport:{width:1481,height:750},deviceScaleFactor:1.25,reducedMotion:"reduce"});
  const scaledPage=await scaled.newPage();
  await scaledPage.goto(origin,{waitUntil:"networkidle"});
  const clarityCheck=await checkHeroClarity(scaledPage);
  await scaledPage.screenshot({path:join(clarity,"after-desktop-125-percent.png"),animations:"disabled"});
  await scaled.close();
  results.push("Arabic headline spacing and untransformed device screens at 125% desktop scale");
  const onboardingEvidence = join(evidence, "onboarding-layout");
  await mkdir(onboardingEvidence, { recursive: true });
  for (const [width, scale] of [[1310, 1.25], [390, 1]]) {
    const layout = await context({ viewport: { width, height: 920 }, deviceScaleFactor: scale, reducedMotion: "reduce" });
    const layoutPage = await layout.newPage();
    const desktop = width > 1000;
    await checkOnboardingLayout(layoutPage, desktop, name => layoutPage.screenshot({
      path: join(onboardingEvidence, name + (desktop ? "-desktop-125.png" : "-mobile.png")),
      fullPage: true, animations: "disabled",
    }));
    await layout.close();
  }
  results.push("RTL onboarding cards and opening journal geometry at 1310px / 125% and 390px; native arrow-key selection");
  const first = await context();
  const page = await first.newPage();
  const cta = page.getByRole("link", { name: "جرّب الآن مجانًا", exact:true });
  await page.goto(origin);
  await cta.waitFor();
  await loadLandingImages(page);
  for (const width of widths) {
    await fit(page, width);
    if(width===390){
      const table=page.locator("#v6-report-result").getByRole("table",{name:"قائمة الدخل",exact:true});
      assert.equal(await table.evaluate(element=>element.scrollWidth<=element.clientWidth),true,
        "The mobile two-column report must show the full amounts");
    }
    if (width === 390 || width === 1440) {
      await snap(page,width===1440?"01-landing":"01-mobile-landing");
    }
  }
  await page.setViewportSize({ width: 1440, height: 920 });
  await visible(page.locator("#v6-report-result").getByText("4,800",{exact:true}));
  const selector=page.getByRole("group",{name:"اختر التقرير المالي"});
  for(const name of ["المركز المالي","ميزان المراجعة","دفتر الأستاذ","دفتر اليومية","المؤشرات المالية","قائمة الدخل"]){
    const choice=selector.getByRole("button",{name:new RegExp("^"+name)});
    await choice.click();
    await visible(page.locator("#v6-report-result").getByRole("table",{name,exact:true}));
    assert.equal(await choice.getAttribute("aria-pressed"),"true");
  }
  await snap(page,"01b-landing-reports");
  const modeContext=await context();
  const preview=await modeContext.newPage();
  await preview.goto(origin);
  await preview.getByRole("link",{name:"افتح الوضع الاحترافي",exact:true}).click();
  await visible(preview.getByRole("button",{name:"الوضع الاحترافي",exact:true,pressed:true}));
  assert.equal(await button(preview,"الوضع الاحترافي").getAttribute("aria-pressed"),"true");
  await modeContext.close();
  const sampleContext=await context();
  const samplePage=await sampleContext.newPage();
  await samplePage.goto(origin+"/trial#report-ledger");
  await button(samplePage,"ابدأ تجربة سريعة").click();
  await visible(samplePage.locator(".trial-report").getByRole("heading",{name:"الأستاذ العام",exact:true}));
  await visible(samplePage.locator(".trial-report .trial-metrics").getByText("1248500.00",{exact:true}));
  await sampleContext.close();
  await cta.click();
  await visible(button(page, "ابدأ تجربة سريعة"));
  await snap(page,"02-trial-entry");
  await button(page, "English").click();
  await button(page, "Set up a new company").click();
  await create(page, companyA, true,true);
  await nav(page,"Dashboard");
  await snap(page,"04-guided-dashboard");
  await button(page,"Professional mode").click();
  await saved(page);
  await snap(page,"05-professional-dashboard");
  await page.reload();
  await visible(page.getByRole("heading",{name:companyA,exact:true}));
  assert.equal(await button(page,"Professional mode").getAttribute("aria-pressed"),"true");
  await button(page,"Guided mode").click();
  await saved(page);
  results.push("Empty visitor, Arabic landing, English trial and first local company");

  await nav(page,"Chart of accounts");
  await button(page,"New account").click();
  await page.getByLabel("Account code").fill("170");
  await page.getByLabel("Account name").fill("Example asset group");
  await page.getByLabel("Non-posting group").check();
  await button(page, "Add account").click();
  await visible(button(page,"170 · Example asset group"));
  await button(page,"New account").click();
  await page.getByLabel("Account code").fill("161");
  await page.getByLabel("Account name").fill("Example contra asset");
  await page.getByLabel("Normal side").selectOption("CREDIT");
  await selectLabel(page.getByLabel("Parent group"), /^170 ·/);
  await page.getByLabel("Non-posting group").uncheck();
  await button(page, "Add account").click();
  await visible(button(page,"161 · Example contra asset"));
  await page.getByRole("button",{name:"Toggle account 170"}).click();
  assert.equal(await button(page,"161 · Example contra asset").count(),0);
  await page.getByRole("button",{name:"Toggle account 170"}).click();
  await snap(page,"06-chart-of-accounts");
  await page.getByLabel("Search by code or name").fill("161");
  assert.equal(await page.locator(".v2-accounts tbody tr").count(), 1);
  await button(page,"161 · Example contra asset").click();
  await button(page, "Edit").click();
  await page.getByRole("checkbox", { name: "Active", exact: true }).uncheck();
  await button(page, "Save account").click();
  await visible(page.locator(".v2-accounts tbody").getByText("Inactive",{exact:true}));
  results.push("Hierarchical chart, contra account, search, edit and deactivate");

  await nav(page, "Sample documents");
  await button(page, "Add Sample invoice").click();
  await visible(page.getByRole("link", { name: "Sample invoice" }));
  assert.equal(await page.locator('input[type="file"]').count(), 0);
  await nav(page,"Opening balances");
  await journal(page, { reference: "TR-OPEN", description: "Fictional opening", debit: cash, credit: capital, debitValue: "1000.00", creditValue: "1000.00" });
  await post(page, "TR-OPEN");

  await nav(page,"Financial operations");
  await snap(page,"07-operations-center");
  await template(page, "Cash sale", "TR-SALE", "SYNTHETIC-LEDGER-N4D7", "150.37", cash, sales, /^Sample invoice/,true);
  await approval(page);

  const duplicate = await first.newPage();
  await duplicate.addInitScript(() => { window.BroadcastChannel = undefined; });
  await duplicate.goto(origin + "/trial");
  await nav(duplicate,"Journal entries");
  await duplicate.getByRole("button", { name: /^TR-SALE ·/ }).click();
  await visible(button(duplicate, "Post entry"));
  await button(page, "Post entry").click();
  await snap(page,"09b-posting-confirmation");
  await button(page,"Confirm posting").click();
  await visible(page.getByRole("heading", { name: "TR-SALE · Posted" }));
  await button(duplicate, "Post entry").click();
  await button(duplicate,"Confirm posting").click();
  await visible(duplicate.getByRole("alert").filter({ hasText: "Another tab changed" }));
  await visible(duplicate.getByRole("heading", { name: "TR-SALE · Posted" }));
  await duplicate.close();
  await visible(button(page, "Show sample attachment"));
  await button(page, "Show sample attachment").click();
  await button(page, "Remove attachment").click();
  await visible(page.getByRole("alert").filter({ hasText: "linked to an entry" }));
  await template(page, "Paid administration expense", "TR-EXP", "Fictional expenses", "40.12", expense, cash);
  await post(page, "TR-EXP");
  await nav(page,"Financial operations");
  await visible(page.getByRole("heading",{name:"Frequently used operations"}));
  await visible(button(page,"Reuse Cash sale"));
  await nav(page,"Journal entries");
  results.push("Balanced opening, mapped sale and expense, simulated approvals, sample attachment and two-tab duplicate rejection");

  await button(page, "New entry").click();
  await journal(page, { reference: "TR-CHECK", description: "Fictional validation", debit: cash, credit: sales, debitValue: "10.00", creditValue: "9.00", date: "2026-02-03" });
  await button(page, "Submit for review").click();
  await visible(page.getByRole("alert").filter({ hasText: "unbalanced" }));
  await nav(page,"Guardian");
  await visible(page.getByRole("heading",{name:/TR-CHECK ·/}));
  await button(page, "Acknowledge finding").click();
  await visible(button(page, "Acknowledged · issue remains"));
  await snap(page,"14-guardian");
  await button(page, "Open entry").click();
  await page.locator(".trial-line").nth(1).getByLabel("Credit", { exact: true }).fill("10.00");
  await button(page, "Save draft").click();
  await saved(page);
  await nav(page,"Guardian");
  await visible(page.getByText("No findings from the current checks."));
  results.push("Unbalanced posting gate and Guardian acknowledgement and correction");

  await nav(page,"Reports");
  assert.equal(await page.locator(".trial-report h2").textContent(), "KPIs");
  for (const name of ["Journal", "General ledger", "Trial balance", "Income statement", "Financial position"]) {
    await page.locator(".trial-report-controls").getByRole("button",{name,exact:true}).click();
    assert.equal(await page.locator(".trial-report h2").textContent(), name);
    assert.equal(await page.locator(".trial-reconcile").getAttribute("data-valid"), "true");
    assert.ok(await page.locator(".trial-report tbody tr").count());
    const screenshot={"General ledger":"10-general-ledger","Trial balance":"11-trial-balance","Income statement":"12-income-statement","Financial position":"13-financial-position"}[name];
    if(screenshot)await snap(page,screenshot);
  }
  await metric(page, "Revenue", "150.37");
  await metric(page, "Expenses", "40.12");
  await metric(page, "Net profit", "110.25");
  await metric(page, "Assets", "1110.25");
  await metric(page, "Liabilities", "0.00");
  await metric(page, "Equity", "1110.25");
  await page.locator(".trial-report tr").filter({hasText:"100 ·"}).getByRole("button",{name:"Account",exact:true}).click();
  await visible(page.getByRole("dialog",{name:"Account details"}));
  await page.keyboard.press("Escape");
  assert.match(await page.locator(".trial-reconcile").innerText(), /1150\.37 = 1150\.37/);
  await selectLabel(page.getByLabel("Report period"), /^2026-02$/);
  await metric(page, "Revenue", "0.00");
  await metric(page, "Assets", "1110.25");
  await page.getByLabel("Report period").selectOption("");
  await page.locator(".trial-report-controls").getByRole("button",{name:"General ledger",exact:true}).click();
  await selectLabel(page.getByLabel("Report account"), cash);
  await page.locator("tr").filter({ hasText: "TR-EXP" }).getByRole("button", { name: "Entry", exact: true }).click();
  await visible(page.getByRole("heading", { name: "TR-EXP · Posted" }));
  await page.getByText("Create reversal",{exact:true}).click();
  await page.getByLabel("Reversal reason").fill("Reverse fictional expense");
  await button(page, "Draft reversal").click();
  await visible(page.getByRole("heading", { name: /REV-.* · Draft/ }));
  await post(page);
  await button(page, "Original entry").click();
  await visible(page.getByRole("heading", { name: "TR-EXP · Reversed" }));
  await nav(page,"Financial periods");
  await selectLabel(page.getByLabel("Period to close"), /^2026-02$/);
  page.once("dialog", dialog => dialog.accept());
  await button(page, "Close period").click();
  await visible(page.getByText("Closed periods: 2026-02", { exact: true }));
  await nav(page,"Journal entries");
  await page.getByRole("button", { name: /^TR-CHECK ·/ }).click();
  await button(page, "Submit for review").click();
  await visible(page.getByRole("alert").filter({ hasText: "period is closed" }));

  await nav(page,"Financial position");
  await metric(page, "Expenses", "0.00");
  await metric(page, "Net profit", "150.37");
  await metric(page, "Assets", "1150.37");
  await metric(page, "Equity", "1150.37");
  await page.getByLabel("Search report rows").fill("300");
  assert.equal(await page.locator(".trial-report tbody tr").count(),1);
  await page.getByLabel("Search report rows").clear();
  assert.match(await page.locator(".trial-reconcile").innerText(), /1150\.37 = 1150\.37/);
  const pendingDownload = page.waitForEvent("download");
  await button(page, "Download CSV").click();
  const download = await pendingDownload;
  assert.equal(download.suggestedFilename(), "money-coder-position.csv");
  assert.match(await readFile(await download.path(), "utf8"), /"Assets","1150\.37"/);
  await page.evaluate(() => { window.print = () => { window.moneyCoderPrintCalled = true; }; });
  await button(page, "Print / PDF").click();
  assert.equal(await page.evaluate(() => window.moneyCoderPrintCalled), true);
  await snap(page,"13-financial-position");
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator("#workspace-nav").isVisible(), false);
  assert.equal(await page.locator(".trial-report").isVisible(), true);
  const pdf = await page.pdf({ path: join(evidence, "financial-position.pdf"), format: "A4", printBackground: true });
  assert.match(pdf.subarray(0, 8).toString(), /^%PDF-/);
  await page.emulateMedia({ media: "screen" });
  results.push("All six reports, period/account filters, entry drill-down, reversal, closed period, CSV and PDF");

  await button(page, "العربية").click();
  await visible(button(page, "English"));
  for (const width of widths) {
    await fit(page, width);
    if (width === 390) await snap(page,"13-mobile-financial-position");
  }
  await button(page, "English").click();
  await visible(button(page, "Add company"));
  await page.reload();
  await visible(page.getByRole("heading", { name: companyA, exact: true }));
  await button(page, "Add company").click();
  await create(page, companyB, false);
  await nav(page,"Journal entries");
  await visible(page.getByText("There are no matching journals in this list."));
  await selectLabel(page.getByLabel("Select company"), new RegExp(companyA));
  await nav(page,"Journal entries");
  await visible(page.getByRole("button", { name: /^TR-EXP ·/ }));

  const separate = await context();
  const other = await separate.newPage();
  await other.setViewportSize({width:390,height:920});
  await other.goto(origin + "/trial");
  await visible(button(other, "ابدأ تجربة سريعة"));
  assert.equal(await other.getByText(companyA, { exact: true }).count(), 0);
  await button(other,"إعداد شركة جديدة").click();
  await other.getByLabel("اسم الشركة التجريبية").fill("شركة تدريب هاتف");
  await button(other,"متابعة").click();
  await snap(other,"15-mobile-onboarding");
  await button(other,"إغلاق").click();
  await button(other, "ابدأ تجربة سريعة").click();
  await visible(other.getByRole("heading", { name: "شركة النور التجريبية" }));
  await visible(other.getByText("10950.00", { exact: true }).first());
  await button(other,"القائمة").click();
  await other.locator("#workspace-nav").getByRole("button",{name:"العمليات المالية",exact:true}).click();
  await button(other,"بيع نقدي").click();
  await other.getByLabel("المبلغ (ج.م.)").fill("١٥٫٥٠");
  await button(other,"مساعدة").click();
  await visible(other.getByText("مساعدك المحاسبي",{exact:true}));
  await fit(other,390);
  await snap(other,"16-mobile-transaction");
  await other.keyboard.press("Escape");
  await other.getByLabel("مرجع العملية").fill("MOBILE-CHECK");
  await other.getByLabel("وصف العملية").fill("مثال مبيعات هاتف");
  await button(other,"معاينة القيد").click();
  await button(other,"أكد واحفظ المسودة").click();
  await button(other,"إرسال للمراجعة").click();
  await button(other,"محاكاة الاعتماد").click();
  await button(other,"ترحيل القيد").click();
  await button(other,"أكد الترحيل").click();
  await visible(other.getByRole("heading",{name:"MOBILE-CHECK · مرحّل"}));

  page.once("dialog", dialog => dialog.accept());
  await button(page, "Reset trial").click();
  await visible(button(page, "ابدأ تجربة سريعة"));
  await page.reload();
  await visible(button(page, "إعداد شركة جديدة"));
  await other.reload();
  await visible(other.getByRole("heading", { name: "شركة النور التجريبية" }));
  results.push("Refresh persistence, two companies, separate browser profiles, reset and five RTL viewport widths");
  const migratedContext=await context();
  const migrated=await migratedContext.newPage();
  await migrated.goto(origin+"/trial");
  await visible(button(migrated,"ابدأ تجربة سريعة"));
  const baseline={...legacyTrial(),guided:{mode:"guided",visits:{"v1-company":["accounts","ledger"]},dismissed:["v1-company"],
    wizard:{step:2,name:"Saved V2 draft",activity:"services",year:"2026",date:"2026-01-01",plan:"recommended",next:"opening"}}};
  await databaseState(migrated,baseline);
  await migrated.reload();
  await visible(migrated.getByRole("heading",{name:"V1 Example",exact:true}));
  await visible(migrated.getByText("987.65",{exact:true}).first());
  await button(migrated,"Professional mode").click();
  await saved(migrated);
  await migrated.reload();
  await visible(migrated.getByRole("heading",{name:"V1 Example",exact:true}));
  assert.equal(await button(migrated,"Professional mode").getAttribute("aria-pressed"),"true");
  const retained=await databaseState(migrated);
  for(const [key,data] of Object.entries(baseline)) {
    if(key==="guided")assert.deepEqual(retained[key],{...data,mode:"professional"},"V2 workflow preferences changed");
    else if(key!=="revision")assert.deepEqual(retained[key],data,"Previous accounting field changed: "+key);
  }
  await migratedContext.close();
  results.push("V2 IndexedDB records and wizard/tour progress preserved after mode selection and reload");
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(undesired, []);
  const reconciliation = {
    currency: "EGP", beforeReversal: { debit: "1150.37", credit: "1150.37", assets: "1110.25", liabilities: "0.00", equity: "1110.25", netProfit: "110.25" },
    afterReversal: { debit: "1150.37", credit: "1150.37", assets: "1150.37", liabilities: "0.00", equity: "1150.37", netProfit: "150.37" },
  };
  const audit = { results, reconciliation, widths, clarity:clarityCheck, network: { requestCount, paths: [...paths].sort(), outsideOriginOrUserData: undesired }, pageErrors };
  await writeFile(join(evidence, "browser-results.json"), JSON.stringify(audit, null, 2) + "\n");
  console.log(JSON.stringify(audit, null, 2));
} catch (error) {
  console.error("Passed before failure:", results, "\nBrowser errors:", pageErrors, "\nUnexpected requests:", undesired);
  throw error;
} finally {
  await browser?.close();
  await protocol.close();
}
