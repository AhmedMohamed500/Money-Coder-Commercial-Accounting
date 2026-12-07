import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { strFromU8, unzipSync } from "fflate";
import { trialTarget } from "./public-trial-host.mjs";

const evidence = resolve(process.env.V71_EVIDENCE ?? "test-artifacts/annual-v71");
await mkdir(evidence, { recursive: true });
const site = await trialTarget(process.env.PUBLIC_TRIAL_URL);
const executablePath = [process.env.PUBLIC_TRIAL_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path => path && existsSync(path));
const summary = { origin: site.origin, widths: [360, 390, 768, 1024, 1280, 1440, 1920], errors: [], external: [], years: [] };
let browser;

function readBook(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open("money-coder-public-trial-v1", 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction("trial").objectStore("trial").get("state");
      read.onsuccess = () => { db.close(); resolve(read.result); };
      read.onerror = () => { db.close(); reject(read.error); };
    };
  }));
}

try {
  browser = await chromium.launch({ executablePath, headless: true, downloadsPath: evidence });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", error => summary.errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") summary.errors.push(message.text()); });
  page.on("request", request => {
    if (!request.url().startsWith(site.origin + "/") && !request.url().startsWith("blob:")) summary.external.push(request.url());
  });
  const button = (name, root = page) => root.getByRole("button", { name, exact: true });
  const workspace = page.locator(".v2-main");
  const capture = name => page.screenshot({ path: join(evidence, name + ".png"), fullPage: true, animations: "disabled" });
  const current = await page.goto(site.origin + "/trial#year-comparison");
  assert.equal(current.status(), 200);
  assert.match(current.headers()["content-security-policy"], /connect-src 'none'/);
  await button("افتح عينة V7.1 لثلاث سنوات").click();
  const report = page.getByRole("heading", { name: "المقارنة المالية بين السنوات", exact: true });
  await report.waitFor();
  const table = workspace.locator(".intelligence-report");
  const profit = table.getByRole("row").filter({ hasText: "نتيجة النشاط" });
  assert.deepEqual(await profit.getByRole("cell").allTextContents(), ["نتيجة النشاط", "1500.00", "-3400.00", "4800.00"]);
  summary.years = [2024, 2025, 2026];
  for (const width of summary.widths) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `Page overflow at ${width}`);
    if (width === 390 || width === 1440) await capture(`comparison-${width}`);
  }
  for (const format of ["CSV", "XLSX"]) {
    const [download] = await Promise.all([page.waitForEvent("download"), button(format, table).click()]);
    assert.equal(download.suggestedFilename(), `annual-financial-comparison.${format.toLowerCase()}`);
    const target = join(evidence, download.suggestedFilename());
    await download.saveAs(target);
    const file = await readFile(target);
    const content = format === "CSV" ? file.toString("utf8") : strFromU8(unzipSync(file)["xl/worksheets/sheet1.xml"]);
    assert.match(content, /1500\.00/);
    assert.match(content, /-3400\.00/);
    assert.match(content, /4800\.00/);
  }
  await page.evaluate(() => { window.print = () => document.documentElement.setAttribute("data-test-print", "yes"); });
  await button("طباعة / PDF", table).click();
  assert.equal(await page.locator("html").getAttribute("data-test-print"), "yes");
  await page.emulateMedia({ media: "print" });
  await page.pdf({ path: join(evidence, "annual-financial-comparison.pdf"), preferCSSPageSize: true });
  await page.emulateMedia({ media: "screen" });
  await button("الإقفال السنوي", workspace).click();
  await page.getByRole("heading", { name: "Guardian · رقابة الترحيل السنوي" }).waitFor();
  assert.equal(await workspace.getByRole("cell", { name: "مطابق", exact: true }).count(), 8);
  await capture("annual-close-1920");
  let book = await readBook(page);
  const companyId = book.companyId;
  assert.equal(book.intelligence[companyId].annual.length, 2);
  assert.equal(book.journals.filter(row => row.lifecycle === "opening-carry" && row.status === "POSTED").length, 2);
  assert.equal(book.journals.filter(row => row.lifecycle === "scheduled-reversal" && row.status === "POSTED").length, 1);
  await page.reload();
  await page.getByLabel("اختيار الشركة").waitFor();
  assert.equal((await readBook(page)).companyId, companyId);
  assert.equal((await readBook(page)).journals.length, book.journals.length);

  const forms = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const fresh = await forms.newPage();
  const get = (name, scope = fresh) => scope.getByRole("button", { name, exact: true });
  await fresh.goto(site.origin + "/trial");
  await get("English").click();
  await get("Start quick trial").click();
  await fresh.getByLabel("Select company").waitFor();
  const company = (await readBook(fresh)).companyId;
  const navigation = fresh.locator("#workspace-nav");
  const modules = navigation.getByRole("searchbox", { name: "Search modules" });
  await modules.fill("Planning");
  await navigation.getByRole("button", { name: "Planning, close and statements", exact: true }).click();
  await get("Annual close", fresh.locator(".v2-main")).click();
  await fresh.getByText("Annual closing checklist", { exact: true }).click();
  const checklist = fresh.locator("details").filter({ has: fresh.getByText("Annual closing checklist", { exact: true }) });
  for (const option of await checklist.getByRole("checkbox").all()) await option.check();
  await checklist.getByLabel("Retained earnings account").selectOption({ label: "300 · رأس المال / Capital" });
  await checklist.getByLabel("Prepared by").fill("Fictional preparer");
  await checklist.getByLabel("Evidence or reason").fill("Documented year-end checklist");
  await get("Draft annual close", checklist).click();
  const cycleCard = fresh.locator("section.trial-card").filter({ has: fresh.getByRole("heading", { name: "2026 → 2027", exact: true }) });
  await get("Submit for review", cycleCard).click();
  await cycleCard.getByLabel("Independent reviewer").fill("Fictional reviewer");
  await get("Approve step", cycleCard).click();
  await get("Confirm step posting", cycleCard).click();
  await get("Draft opening carry", cycleCard).waitFor();
  book = await readBook(fresh);
  assert.ok(book.intelligence[company].annual[0].closing.postedAt);
  assert.equal(book.intelligence[company].annual[0].opening, undefined);
  assert.equal(book.financialPeriods.filter(row => row.status === "CLOSED").length, 24);
  const openingForm = cycleCard.locator("form").filter({ has: get("Draft opening carry") });
  await openingForm.getByLabel("Prepared by").fill("Fictional preparer");
  await openingForm.getByLabel("Evidence or reason").fill("All balances reconciled to the ledger");
  await get("Draft opening carry", cycleCard).click();
  await get("Submit for review", cycleCard).click();
  await cycleCard.getByLabel("Independent reviewer").fill("Fictional reviewer");
  await get("Approve step", cycleCard).click();
  await get("Confirm step posting", cycleCard).click();
  await fresh.getByRole("heading", { name: "Annual accounting close · 2027" }).waitFor();
  book = await readBook(fresh);
  assert.ok(book.intelligence[company].annual[0].opening.postedAt);
  assert.equal(book.financialPeriods.filter(row => row.status === "OPEN").length, 12);
  await forms.close();
  await context.close();

  for (const route of ["/", "/trial", "/demo", "/api/health", "/auth/login", "/office/sample", "/.env"]) {
    const response = await fetch(site.origin + route);
    assert.equal(response.status, route === "/" || route === "/trial" ? 200 : 404, route);
    await response.body?.cancel();
  }
  assert.deepEqual(summary.errors, []);
  assert.deepEqual(summary.external, []);
  await writeFile(join(evidence, "browser-results.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify(summary));
} finally {
  await browser?.close();
  await site.close();
}
