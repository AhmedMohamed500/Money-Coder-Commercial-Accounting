import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { chromium } from "playwright-core";
import { defaultOutput, trialTarget } from "./public-trial-host.mjs";

const evidence = resolve(process.env.COMMERCIAL_TEST_ARTIFACTS ?? "test-artifacts/commercial-v4");
const executablePath = [process.env.PUBLIC_TRIAL_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path => path && existsSync(path));
const site = await trialTarget(process.env.PUBLIC_TRIAL_URL, defaultOutput);
const requests = [], faults = [];
const button = (page, name) => page.getByRole("button", { name, exact: true });
const text = (page, name) => page.getByText(name, { exact: true });
const money = (page, title, amount) => page.locator(".v4-kpis > div").filter({ has: text(page, title) }).getByText(`${amount} EGP`, { exact: true });
let browser;

function observe(page) {
  page.on("request", request => requests.push({ url: request.url(), method: request.method() }));
  page.on("pageerror", error => faults.push(error.message));
  page.on("console", message => { if (message.type() === "error") faults.push(`${message.text()} ${message.location().url}`.trim()); });
}

async function nav(page, title, mobile = false, english = true) {
  if (mobile) await button(page, english ? "Menu" : "القائمة").click();
  await button(page.locator("#workspace-nav"), title).click();
}

async function saved(page) { await text(page, "Saved on this device.").waitFor(); }

async function snapshot(page) {
  return page.evaluate(() => new Promise((res, reject) => {
    const request = indexedDB.open("money-coder-public-trial-v1", 1);
    request.onerror = () => reject(new Error("Failed to read trial fixture"));
    request.onsuccess = () => {
      const db = request.result;
      const data = db.transaction("trial").objectStore("trial").get("state");
      data.onsuccess = () => { db.close(); res(data.result); };
      data.onerror = () => { db.close(); reject(new Error("Failed to read saved ledger")); };
    };
  }));
}

async function addParty(page, type, name) {
  await page.getByLabel("Party type").selectOption(type);
  await page.getByLabel("Fictional name").fill(name);
  await button(page, "Add party").click();
  await saved(page);
  return page.getByLabel("Party statement").inputValue();
}

async function draft(page, { kind, reference, date, due, party, amount, target, account = "bank", treatment = "exclusive" }) {
  await page.getByLabel("Document type").selectOption(kind);
  await page.getByLabel("Commercial reference").fill(reference);
  await page.getByLabel("Document date").fill(date);
  if (party) {
    await page.getByRole("combobox", { name: kind === "sale" ? "Customer" : "Supplier", exact: true }).selectOption(party);
    await page.getByLabel("Due date").fill(due);
    await page.getByLabel("Tax treatment").selectOption(treatment);
    await page.getByLabel("Line description").fill("Synthetic service");
    await page.getByLabel("Unit price in EGP").fill(amount);
  } else {
    if (target) await page.getByLabel("Original invoice").selectOption({ label: target });
    const amountLabel = ["sales-credit", "purchase-return"].includes(kind) ? "Return amount before tax" : "Amount in EGP";
    await page.getByLabel(amountLabel).fill(amount);
    await page.getByLabel(kind === "transfer" ? "Transfer from" : "Cash or bank").selectOption(account);
  }
  await button(page, "Save document draft").click();
  const detail = page.locator(`[data-commercial-detail="${reference}"]`);
  await detail.getByText("Draft", { exact: true }).waitFor();
  return detail;
}

async function post(detail) {
  await button(detail, "Submit for review").click();
  await button(detail, "Simulate approval").click();
  await button(detail, "Post document").click();
  await button(detail, "Confirm posting").click();
  await detail.getByText("Posted", { exact: true }).waitFor();
}

async function noOverflow(page) {
  const size = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(size[0] <= size[1] + 1, `Horizontal page overflow ${size[0]} > ${size[1]}`);
}

try {
  await mkdir(evidence, { recursive: true });
  browser = await chromium.launch({ executablePath, headless: true, downloadsPath: evidence });
  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  const desktop = await desktopContext.newPage();
  observe(desktop);
  const response = await desktop.goto(site.origin + "/trial#commercial", { waitUntil: "load" });
  assert.equal(response.status(), 200);
  assert.match(response.headers()["content-security-policy"], /connect-src 'none'/);
  await button(desktop, "English").click();
  await button(desktop, "Start quick trial").click();
  await button(desktop, "Enable commercial workspace").waitFor();
  const legacy = await snapshot(desktop);
  assert.equal(legacy.commercial, undefined);
  assert.equal(legacy.journals.length, 3);
  await button(desktop, "Enable commercial workspace").click();
  await button(desktop, "Parties & statements").click();
  const customer = await addParty(desktop, "customer", "Synthetic Coral Customer");
  await desktop.screenshot({ path: join(evidence, "desktop-customers.png"), fullPage: true });
  const supplier = await addParty(desktop, "supplier", "Synthetic Cedar Supplier");
  await desktop.screenshot({ path: join(evidence, "desktop-suppliers.png"), fullPage: true });

  await button(desktop, "Tax & controls").click();
  await desktop.getByLabel("Tax rate (%)").fill("10.00");
  await button(desktop, "Save tax rate").click();
  await saved(desktop);
  await button(desktop, "Documents").click();
  const sale = await draft(desktop, { kind: "sale", reference: "S-100", date: "2026-01-05", due: "2026-01-15", party: customer, amount: "100" });
  await money(desktop, "Receivables", "0.00").waitFor();
  await sale.getByRole("heading", { name: "Generated journal preview" }).waitFor();
  await desktop.screenshot({ path: join(evidence, "desktop-sales-invoice.png"), fullPage: true });
  await nav(desktop, "Guardian");
  await text(desktop, "Overdue invoice still in draft").waitFor();
  await button(desktop, "Open document").click();
  await post(sale);
  const purchase = await draft(desktop, { kind: "purchase", reference: "P-100", date: "2026-01-05", due: "2026-03-01", party: supplier, amount: "88", treatment: "inclusive" });
  await desktop.screenshot({ path: join(evidence, "desktop-purchase-invoice.png"), fullPage: true });
  await post(purchase);
  for (const scenario of [
    { kind: "receipt", reference: "R-100", date: "2026-01-06", amount: "40", target: "S-100" },
    { kind: "payment", reference: "V-100", date: "2026-01-06", amount: "30", target: "P-100" },
    { kind: "sales-credit", reference: "C-100", date: "2026-01-07", amount: "20", target: "S-100" },
    { kind: "purchase-return", reference: "PR-100", date: "2026-01-07", amount: "10", target: "P-100" },
    { kind: "transfer", reference: "T-100", date: "2026-01-08", amount: "5" },
  ]) await post(await draft(desktop, scenario));

  await button(desktop, "Aging & reconciliation").focus();
  await desktop.keyboard.press("Enter");
  await text(desktop, "Subledger balances match the general ledger.").waitFor();
  await desktop.getByLabel("Report date").fill("2026-04-15");
  for (const [title, amount] of [["Receivables", "48.00"], ["Payables", "47.00"], ["Cash", "5.00"], ["Bank", "5.00"]]) await money(desktop, title, amount).waitFor();
  assert.equal(await desktop.getByRole("region", { name: "Reconciliation results" }).locator("th[scope='col']").count(), 4);
  await noOverflow(desktop);
  await desktop.screenshot({ path: join(evidence, "desktop-reconciliation.png"), fullPage: true });

  await button(desktop, "Parties & statements").click();
  await desktop.getByLabel("Party statement").selectOption(customer);
  const statement = desktop.getByRole("region", { name: "Account statement" });
  await statement.getByText("48.00 EGP", { exact: true }).waitFor();
  await desktop.getByLabel("Party statement").selectOption(supplier);
  await statement.getByText("47.00 EGP", { exact: true }).waitFor();
  await button(desktop, "Cash & bank").click();
  await desktop.getByRole("region", { name: "Treasury movements" }).getByRole("button", { name: "T-100", exact: true }).first().waitFor();
  await nav(desktop, "Guardian");
  await text(desktop, "No commercial findings for the selected date.").waitFor();
  await nav(desktop, "Income statement");
  await desktop.getByRole("heading", { name: "Income statement", exact: true }).first().waitFor();
  await desktop.getByText("960.00", { exact: true }).first().waitFor();
  const migrated = await snapshot(desktop);
  assert.deepEqual(migrated.journals.slice(0, legacy.journals.length), legacy.journals);
  assert.deepEqual(migrated.accounts.slice(0, legacy.accounts.length), legacy.accounts);
  assert.equal(migrated.commercial[legacy.companyId].documents.length, 7);
  await desktop.reload({ waitUntil: "load" });
  await money(desktop, "Receivables", "48.00").waitFor();

  const stored = await desktopContext.storageState({ indexedDB: true });
  const mobileContext = await browser.newContext({ storageState: stored, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const mobile = await mobileContext.newPage();
  observe(mobile);
  await mobile.goto(site.origin + "/trial#commercial", { waitUntil: "load" });
  await button(mobile, "العربية").click();
  await button(mobile, "الأعمار والمطابقة").click();
  await text(mobile, "أرصدة الدفتر التجاري تطابق الأستاذ العام.").waitFor();
  await mobile.getByLabel("تاريخ التقرير").fill("2026-04-15");
  assert.equal(await mobile.locator(".trial-shell").getAttribute("dir"), "rtl");
  assert.equal(await mobile.locator(".v4-aging-buckets dt bdi[dir='ltr']").count(), 8);
  await noOverflow(mobile);
  await mobile.screenshot({ path: join(evidence, "mobile-aging-rtl.png"), fullPage: true });
  await nav(mobile, "Guardian", true, false);
  await text(mobile, "لم تظهر ملاحظات تجارية في التاريخ المحدد.").waitFor();
  await noOverflow(mobile);
  await mobile.screenshot({ path: join(evidence, "mobile-guardian-rtl.png"), fullPage: true });

  await post(await draft(desktop, { kind: "sale", reference: "S-200", date: "2026-04-02", due: "2026-05-01", party: customer, amount: "20" }));
  await desktop.getByLabel("Document type").selectOption("receipt");
  await desktop.getByLabel("Commercial reference").fill("MULTI-V41");
  await desktop.getByLabel("Document date").fill("2026-04-03");
  await desktop.getByLabel("Allocate across invoices").check();
  for (const [index, reference] of ["S-100", "S-200"].entries()) {
    await desktop.locator(`[name="invoice-${index}"]`).selectOption({ label: reference });
    await desktop.locator(`[name="applied-${index}"]`).fill("10");
  }
  await button(desktop, "Save document draft").click();
  const multi = desktop.locator('[data-commercial-detail="MULTI-V41"]');
  await multi.getByRole("table", { name: "Allocations" }).waitFor();
  await post(multi);
  await money(desktop, "Receivables", "50.00").waitFor();
  await desktop.getByLabel("Document type").selectOption("reversal");
  await desktop.getByLabel("Commercial reference").fill("REVERSE-V41");
  await desktop.getByLabel("Document date").fill("2026-04-04");
  await desktop.getByLabel("Document to reverse").selectOption({ label: "MULTI-V41" });
  await button(desktop, "Save document draft").click();
  const reversal = desktop.locator('[data-commercial-detail="REVERSE-V41"]');
  await post(reversal);
  await money(desktop, "Receivables", "70.00").waitFor();
  await desktop.screenshot({ path: join(evidence, "sandbox-desktop-v41-reversal.png"), fullPage: true });
  await desktop.emulateMedia({ media: "print" });
  assert.ok(await reversal.isVisible());
  const printed = await desktop.pdf({ path: join(evidence, "sandbox-synthetic-reversal.pdf"), format: "A4", printBackground: true });
  assert.ok(printed.length > 4000, "Commercial reversal PDF must contain rendered content");
  await desktop.emulateMedia({ media: "screen" });

  const coldLoadMs = [];
  for (let run = 0; run < 3; run++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    observe(page);
    await page.goto(site.origin + "/trial", { waitUntil: "load" });
    coldLoadMs.push(await page.evaluate(() => Math.round(performance.getEntriesByType("navigation")[0].loadEventEnd)));
    await context.close();
  }
  assert.ok(coldLoadMs.every(ms => ms > 0));
  assert.deepEqual(faults, []);
  assert.deepEqual(requests.filter(({ url, method }) => new URL(url).origin !== site.origin || method !== "GET"), []);
  for (const path of ["/api/health", "/auth/login", "/company/sample", "/office/sample", "/demo", "/.env"]) assert.equal((await fetch(site.origin + path)).status, 404, path);
  const inventory = JSON.parse(await readFile(resolve("test-artifacts/public-trial/inventory.json"), "utf8"));
  const bytes = inventory.files.reduce((total, item) => total + item.bytes, 0);
  const pdfAssets = [];
  for (const item of inventory.files.filter(item => item.path.endsWith(".js") && item.bytes > 300_000)) {
    const code = await readFile(resolve("test-artifacts/public-trial/deployment/.vercel/output", item.path), "utf8");
    if (code.includes("The API version") && code.includes("InvalidPDFException")) pdfAssets.push(item);
  }
  const pdfBytes = pdfAssets.reduce((sum, item) => sum + item.bytes, 0);
  assert.equal(pdfAssets.length, 2, "Expected isolated PDF engine and worker chunks");
  assert.ok(bytes - pdfBytes < 2_750_000, `Core static artifact exceeded 2.75 MB: ${bytes - pdfBytes}`);
  assert.ok(pdfBytes < 1_800_000, `Lazy PDF assets exceeded 1.8 MB: ${pdfBytes}`);
  assert.ok(!requests.some(({url}) => pdfAssets.some(item => new URL(url).pathname === "/" + item.path.slice(7))),
    "Commercial workflows must not download the optional PDF parser");
  const summary = { receivablesEGP: "48.00", payablesEGP: "47.00", commercialCashEGP: "5.00", commercialBankEGP: "5.00",
    controlDifferenceEGP: "0.00", browserRequests: requests.length, externalRequests: 0, browserErrors: faults.length,
    protectedPathsReturning404: 6, staticFiles: inventory.files.length, bytes, lazyPdfBytes: pdfBytes, coldLoadMs, multiAllocationAndReversalEGP: "70.00" };
  await writeFile(join(evidence, "browser-summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify(summary));
  console.log("V4 desktop and mobile workflow, legacy IndexedDB migration, keyboard navigation and route isolation passed.");
} finally {
  await browser?.close();
  await site.close();
}
