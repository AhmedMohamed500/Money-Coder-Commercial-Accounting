import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { defaultOutput, serveTrial } from "./public-trial-host.mjs";

const output = process.argv[2] ? resolve(process.argv[2]) : defaultOutput;
const evidence = resolve("test-artifacts/public-trial");
const browserPath = [process.env.PUBLIC_TRIAL_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path => path && existsSync(path));
const cash = /^100 ·/;
const capital = /^300 ·/;
const sales = /^400 ·/;
const expense = /^500 ·/;
const companyA = "Example Island N4D7";
const companyB = "Example Orchard T3R2";
const protocol = await serveTrial(output);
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
async function selectLabel(element, match) {
  const options = await element.locator("option").evaluateAll(nodes => nodes.map(node => ({ label: node.label, value: node.value })));
  const option = options.find(item => match.test(item.label));
  assert.ok(option, "Missing option " + match + " in " + options.map(item => item.label).join(", "));
  await element.selectOption(option.value);
}
async function template(page, kind, reference, description, amount, debit, credit) {
  await button(page, "Quick transaction").click();
  await page.getByLabel("Transaction type").selectOption(kind);
  await page.getByLabel("Transaction reference").fill(reference);
  await page.getByLabel("Transaction description").fill(description);
  await page.getByLabel("Amount (EGP)").fill(amount);
  await selectLabel(page.locator("select[name=debitAccount]"), debit);
  await selectLabel(page.locator("select[name=creditAccount]"), credit);
  await button(page, "Create transaction draft").click();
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
  await visible(page.locator("[data-entry=detail]").getByRole("heading", { name: reference ? reference + " · Posted" : /REV-.* · Posted/ }));
}
async function create(page, name, preset) {
  await page.getByLabel("Example company name").fill(name);
  await page.getByLabel("Activity", { exact: true }).fill("Fictional services");
  if (preset) await page.getByLabel("Include a sample chart of accounts").check();
  await button(page, "Create company").click();
  await visible(page.getByRole("heading", { name, exact: true }));
}
async function context() {
  const isolated = await browser.newContext({ viewport: { width: 1440, height: 920 }, acceptDownloads: true, serviceWorkers: "block" });
  isolated.on("page", page => {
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

try {
  await mkdir(evidence, { recursive: true });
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

  browser = await chromium.launch({ executablePath: browserPath, headless: true });
  const first = await context();
  const page = await first.newPage();
  const cta = page.getByRole("link", { name: "ابدأ تجربتك المحاسبية مجانًا" });
  await page.goto(origin);
  await cta.waitFor();
  for (const width of [390, 768, 1440, 1920]) {
    await fit(page, width);
    if (width === 390 || width === 1440) {
      await page.screenshot({ path: join(evidence, "landing-" + width + ".png"), fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 920 });
  await cta.click();
  await visible(button(page, "ابدأ تجربة سريعة"));
  await button(page, "English").click();
  await button(page, "Set up a new company").click();
  await create(page, companyA, true);
  results.push("Empty visitor, Arabic landing, English trial and first local company");

  await button(page, "Chart of accounts").click();
  await page.getByLabel("Account code").fill("160");
  await page.getByLabel("Account name").fill("Example asset group");
  await page.getByLabel("Non-posting group").check();
  await button(page, "Add account").click();
  await visible(page.locator(".trial-list").getByText("160 · Example asset group"));
  await page.getByLabel("Account code").fill("161");
  await page.getByLabel("Account name").fill("Example contra asset");
  await page.getByLabel("Normal side").selectOption("CREDIT");
  await selectLabel(page.getByLabel("Parent group"), /^160 ·/);
  await page.getByLabel("Non-posting group").uncheck();
  await button(page, "Add account").click();
  await visible(page.locator(".trial-list").getByText("161 · Example contra asset"));
  await page.getByLabel("Search by code or name").fill("161");
  assert.equal(await page.locator(".trial-list li").count(), 1);
  await button(page, "Edit").click();
  await page.getByRole("checkbox", { name: "Active", exact: true }).uncheck();
  await button(page, "Save account").click();
  await visible(page.getByText("Assets · Inactive · Posting"));
  results.push("Hierarchical chart, contra account, search, edit and deactivate");

  await button(page, "Sample documents").click();
  await button(page, "Add Sample invoice").click();
  await visible(page.getByRole("link", { name: "Sample invoice" }));
  assert.equal(await page.locator('input[type="file"]').count(), 0);
  await button(page, "Entries and transactions").click();
  await button(page, "Opening entry").click();
  await journal(page, { reference: "TR-OPEN", description: "Fictional opening", debit: cash, credit: capital, debitValue: "1000.00", creditValue: "1000.00" });
  await post(page, "TR-OPEN");

  await template(page, "sale", "TR-SALE", "SYNTHETIC-LEDGER-N4D7", "150.37", cash, sales);
  await selectLabel(page.getByLabel("Sample attachment"), /^Sample invoice/);
  await button(page, "Save draft").click();
  await saved(page);
  await approval(page);

  const duplicate = await first.newPage();
  await duplicate.addInitScript(() => { window.BroadcastChannel = undefined; });
  await duplicate.goto(origin + "/trial");
  await button(duplicate, "Entries and transactions").click();
  await duplicate.getByRole("button", { name: /^TR-SALE ·/ }).click();
  await visible(button(duplicate, "Post entry"));
  await button(page, "Post entry").click();
  await visible(page.getByRole("heading", { name: "TR-SALE · Posted" }));
  await button(duplicate, "Post entry").click();
  await visible(duplicate.getByRole("alert").filter({ hasText: "Another tab changed" }));
  await visible(duplicate.getByRole("heading", { name: "TR-SALE · Posted" }));
  await duplicate.close();
  await visible(button(page, "Show sample attachment"));
  await button(page, "Show sample attachment").click();
  await button(page, "Remove attachment").click();
  await visible(page.getByRole("alert").filter({ hasText: "linked to an entry" }));
  await button(page, "Entries and transactions").click();
  await template(page, "expense", "TR-EXP", "Fictional expenses", "40.12", expense, cash);
  await post(page, "TR-EXP");
  results.push("Balanced opening, mapped sale and expense, simulated approvals, sample attachment and two-tab duplicate rejection");

  await button(page, "New entry").click();
  await journal(page, { reference: "TR-CHECK", description: "Fictional validation", debit: cash, credit: sales, debitValue: "10.00", creditValue: "9.00", date: "2026-02-03" });
  await button(page, "Submit for review").click();
  await visible(page.getByRole("alert").filter({ hasText: "unbalanced" }));
  await button(page, "Accounting checks").click();
  await visible(page.getByText("TR-CHECK", { exact: true }));
  await button(page, "Acknowledge finding").click();
  await visible(button(page, "Acknowledged · issue remains"));
  await button(page, "Open entry").click();
  await page.locator(".trial-line").nth(1).getByLabel("Credit", { exact: true }).fill("10.00");
  await button(page, "Save draft").click();
  await saved(page);
  await button(page, "Accounting checks").click();
  await visible(page.getByText("No findings from the current checks."));
  results.push("Unbalanced posting gate and Guardian acknowledgement and correction");

  await button(page, "Reports").click();
  assert.equal(await page.locator(".trial-report h2").textContent(), "KPIs");
  for (const name of ["Journal", "General ledger", "Trial balance", "Income statement", "Financial position"]) {
    await button(page, name).click();
    assert.equal(await page.locator(".trial-report h2").textContent(), name);
    assert.equal(await page.locator(".trial-reconcile").getAttribute("data-valid"), "true");
    assert.ok(await page.locator(".trial-report tbody tr").count());
  }
  await metric(page, "Revenue", "150.37");
  await metric(page, "Expenses", "40.12");
  await metric(page, "Net profit", "110.25");
  await metric(page, "Assets", "1110.25");
  await metric(page, "Liabilities", "0.00");
  await metric(page, "Equity", "1110.25");
  assert.match(await page.locator(".trial-reconcile").innerText(), /1150\.37 = 1150\.37/);
  await selectLabel(page.getByLabel("Report period"), /^2026-02$/);
  await metric(page, "Revenue", "0.00");
  await metric(page, "Assets", "1110.25");
  await page.getByLabel("Report period").selectOption("");
  await button(page, "General ledger").click();
  await selectLabel(page.getByLabel("Report account"), cash);
  await page.locator("tr").filter({ hasText: "TR-EXP" }).getByRole("button", { name: "Entry", exact: true }).click();
  await visible(page.getByRole("heading", { name: "TR-EXP · Posted" }));
  await page.getByLabel("Reversal reason").fill("Reverse fictional expense");
  await button(page, "Draft reversal").click();
  await visible(page.getByRole("heading", { name: /REV-.* · Draft/ }));
  await post(page);
  await button(page, "Original entry").click();
  await visible(page.getByRole("heading", { name: "TR-EXP · Reversed" }));
  await selectLabel(page.getByLabel("Period to close"), /^2026-02$/);
  page.once("dialog", dialog => dialog.accept());
  await button(page, "Close period").click();
  await visible(page.getByText("Closed periods: 2026-02", { exact: true }));
  await page.getByRole("button", { name: /^TR-CHECK ·/ }).click();
  await button(page, "Submit for review").click();
  await visible(page.getByRole("alert").filter({ hasText: "period is closed" }));

  await button(page, "Reports").click();
  await button(page, "Financial position").click();
  await metric(page, "Expenses", "0.00");
  await metric(page, "Net profit", "150.37");
  await metric(page, "Assets", "1150.37");
  await metric(page, "Equity", "1150.37");
  assert.match(await page.locator(".trial-reconcile").innerText(), /1150\.37 = 1150\.37/);
  const pendingDownload = page.waitForEvent("download");
  await button(page, "Download CSV").click();
  const download = await pendingDownload;
  assert.equal(download.suggestedFilename(), "money-coder-position.csv");
  assert.match(await readFile(await download.path(), "utf8"), /"Assets","1150\.37"/);
  await page.evaluate(() => { window.print = () => { window.moneyCoderPrintCalled = true; }; });
  await button(page, "Print / PDF").click();
  assert.equal(await page.evaluate(() => window.moneyCoderPrintCalled), true);
  await page.screenshot({ path: join(evidence, "report-1440.png"), fullPage: true });
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator(".trial-nav").isVisible(), false);
  assert.equal(await page.locator(".trial-report").isVisible(), true);
  const pdf = await page.pdf({ path: join(evidence, "financial-position.pdf"), format: "A4", printBackground: true });
  assert.match(pdf.subarray(0, 8).toString(), /^%PDF-/);
  await page.emulateMedia({ media: "screen" });
  results.push("All six reports, period/account filters, entry drill-down, reversal, closed period, CSV and PDF");

  await button(page, "العربية").click();
  await visible(button(page, "التقارير"));
  for (const width of [390, 768, 1440, 1920]) {
    await fit(page, width);
    if (width === 390) await page.screenshot({ path: join(evidence, "report-390.png"), fullPage: true });
  }
  await button(page, "English").click();
  await visible(button(page, "Add company"));
  await page.reload();
  await visible(page.getByRole("heading", { name: companyA, exact: true }));
  await button(page, "Add company").click();
  await create(page, companyB, false);
  await button(page, "Entries and transactions").click();
  await visible(page.getByText("No entries yet."));
  await selectLabel(page.getByLabel("Select company"), new RegExp(companyA));
  await button(page, "Entries and transactions").click();
  await visible(page.getByRole("button", { name: /^TR-EXP ·/ }));

  const separate = await context();
  const other = await separate.newPage();
  await other.goto(origin + "/trial");
  await visible(button(other, "ابدأ تجربة سريعة"));
  assert.equal(await other.getByText(companyA, { exact: true }).count(), 0);
  await button(other, "ابدأ تجربة سريعة").click();
  await visible(other.getByRole("heading", { name: "شركة النور التجريبية" }));
  await visible(other.getByText("10950.00", { exact: true }).first());

  page.once("dialog", dialog => dialog.accept());
  await button(page, "Reset trial").click();
  await visible(button(page, "ابدأ تجربة سريعة"));
  await page.reload();
  await visible(button(page, "إعداد شركة جديدة"));
  await other.reload();
  await visible(other.getByRole("heading", { name: "شركة النور التجريبية" }));
  results.push("Refresh persistence, two companies, separate browser profiles, reset and four RTL viewport widths");
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(undesired, []);
  const reconciliation = {
    currency: "EGP", beforeReversal: { debit: "1150.37", credit: "1150.37", assets: "1110.25", liabilities: "0.00", equity: "1110.25", netProfit: "110.25" },
    afterReversal: { debit: "1150.37", credit: "1150.37", assets: "1150.37", liabilities: "0.00", equity: "1150.37", netProfit: "150.37" },
  };
  const audit = { results, reconciliation, widths: [390, 768, 1440, 1920], network: { requestCount, paths: [...paths].sort(), outsideOriginOrUserData: undesired }, pageErrors };
  await writeFile(join(evidence, "browser-results.json"), JSON.stringify(audit, null, 2) + "\n");
  console.log(JSON.stringify(audit, null, 2));
} catch (error) {
  console.error("Passed before failure:", results, "\nBrowser errors:", pageErrors, "\nUnexpected requests:", undesired);
  throw error;
} finally {
  await browser?.close();
  await protocol.close();
}
