import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { serveTrial } from "./public-trial-host.mjs";

const target = process.env.PUBLIC_TRIAL_URL ?? process.env.INVENTORY_PUBLIC_URL;
const local = target ? null : await serveTrial();
const origin = target ? new URL(target).origin : local.origin;
const folder = resolve(process.env.INVENTORY_EVIDENCE ?? "test-artifacts/inventory-v5");
await mkdir(folder, { recursive: true });
const chrome = [process.env.PUBLIC_TRIAL_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path => path && existsSync(path));
const remote = [], errors = [], blocked = {};
let requests = 0, browser;

const button = (page, name) => page.getByRole("button", { name, exact: true });
const within = page => page.locator(".v5-inventory");
const saved = (page, ar = false) => page.getByText(ar ? "تم الحفظ على هذا الجهاز." : "Saved on this device.", { exact: true }).waitFor();
const screenshot = (page, filename) => page.screenshot({ path: join(folder, filename), fullPage: true, animations: "disabled" });
const metric = async (page, label, amount) => {
  const result = within(page).locator(".inventory-metrics article").filter({ hasText: label });
  await result.waitFor();
  assert.match(await result.innerText(), amount);
};
const checkWidth = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

try {
  await Promise.all(["/api/health", "/dashboard", "/company/test", "/auth/login", "/office/test", "/demo"].map(async path => {
    const response = await fetch(origin + path, { redirect: "manual" });
    assert.equal(response.status, 404, path);
    blocked[path] = response.status;
  }));
  const response = await fetch(origin + "/trial");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-security-policy") ?? "", /connect-src 'none'/);
  browser = await chromium.launch({ ...(chrome ? { executablePath: chrome } : {}), headless: true, downloadsPath: folder });
  async function context(width, height) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", acceptDownloads: true });
    ctx.on("request", request => { requests++; if (!request.url().startsWith(origin + "/")) remote.push(new URL(request.url()).origin); });
    const page = await ctx.newPage();
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", entry => { if (entry.type() === "error") errors.push(entry.text()); });
    return page;
  }

  const desktop = await context(1440, 1000);
  await desktop.goto(origin + "/trial#inventory");
  await button(desktop, "ابدأ تجربة سريعة").click();
  await saved(desktop, true);
  await metric(desktop, "قيمة المخزون", /4800\.00/);
  await button(desktop, "English").click();
  await saved(desktop);
  assert.equal(await within(desktop).evaluate(element => getComputedStyle(element).direction), "ltr");
  await metric(desktop, "Gross profit", /4800\.00/);
  await metric(desktop, "Cost of goods sold", /7200\.00/);
  assert.ok(await checkWidth(desktop));
  await screenshot(desktop, "desktop-weighted-average.png");
  await screenshot(desktop, "desktop-inventory-dashboard.png");
  await button(desktop, "FIFO example").click();
  await saved(desktop);
  await metric(desktop, "Inventory value", /5600\.00/);
  await metric(desktop, "Cost of goods sold", /6400\.00/);
  await desktop.reload();
  await metric(desktop, "Gross profit", /5600\.00/);
  await screenshot(desktop, "desktop-fifo.png");
  await button(desktop, "Items and warehouses").click();
  await desktop.getByRole("heading", { name: "Product catalog", exact: true }).waitFor();
  await screenshot(desktop, "desktop-product-catalog.png");

  await button(desktop, "Operations and review").click();
  const form = within(desktop).locator("form").filter({ has: desktop.locator("select[name=operation]") });
  await form.locator("select[name=operation]").selectOption("transfer");
  await form.locator("select[name=itemId]").selectOption({ index: 1 });
  await form.locator("select[name=warehouseId]").selectOption({ index: 1 });
  await form.locator("select[name=destinationId]").selectOption({ index: 1 });
  await form.getByLabel("Movement reference").fill("E2E-TRANSFER");
  await form.getByLabel("Date", { exact: true }).fill("2026-01-04");
  await form.getByLabel("Quantity", { exact: true }).fill("10");
  await button(desktop, "Preview movement and journal").click();
  await within(desktop).getByText("No general ledger impact.", { exact: true }).waitFor();
  await button(desktop, "Save stock draft").click();
  await saved(desktop);
  await button(desktop, "E2E-TRANSFER").click();
  for (const step of ["Submit for review", "Simulate approval", "Post movement"]) {
    await button(desktop, step).click();
    await saved(desktop);
  }
  await button(desktop, "Reports and controls").click();
  await within(desktop).locator("select[name=report]").selectOption("reconciliation");
  const report = within(desktop).getByRole("table", { name: "Inventory-to-ledger reconciliation", exact: true });
  await report.waitFor();
  assert.match(await report.innerText(), /5600\.00\s+5600\.00\s+0\.00/);
  const [download] = await Promise.all([desktop.waitForEvent("download"), button(desktop, "Export CSV").click()]);
  await download.saveAs(join(folder, "inventory-reconciliation.csv"));
  assert.match(await readFile(join(folder, "inventory-reconciliation.csv"), "utf8"), /"5600\.00","5600\.00","0\.00"/);
  await desktop.emulateMedia({ media: "print" });
  assert.ok(await report.isVisible(), "The reconciliation table must remain visible in print mode");
  assert.ok(await button(desktop, "Export CSV").isHidden(), "Export controls must stay out of the printed report");
  const printed = await desktop.pdf({ path: join(folder, "inventory-reconciliation.pdf"), format: "A4", printBackground: true });
  assert.match(printed.subarray(0, 5).toString(), /%PDF/);
  assert.ok(printed.length > 4000, "PDF must contain the printed report, not a blank page");
  await desktop.emulateMedia({ media: "screen" });
  await screenshot(desktop, "desktop-inventory-reconciliation.png");

  const mobile = await context(390, 844);
  await mobile.goto(origin + "/trial#inventory");
  await button(mobile, "ابدأ تجربة سريعة").click();
  await saved(mobile, true);
  await metric(mobile, "قيمة المخزون", /4800\.00/);
  assert.equal(await within(mobile).evaluate(element => getComputedStyle(element).direction), "rtl");
  assert.ok(await checkWidth(mobile), "No horizontal viewport overflow");
  await button(mobile, "التقارير والرقابة").click();
  await within(mobile).locator("select[name=report]").selectOption("sales");
  await within(mobile).getByRole("table", { name: "المبيعات والربحية حسب الصنف", exact: true }).waitFor();
  await screenshot(mobile, "mobile-rtl-item-profitability.png");
  const tablet = await context(768, 1024);
  await tablet.goto(origin + "/trial#inventory");
  await button(tablet, "ابدأ تجربة سريعة").click();
  await metric(tablet, "قيمة المخزون", /4800\.00/);
  assert.ok(await checkWidth(tablet));
  assert.deepEqual(remote, []);
  assert.deepEqual(errors, []);
  const evidence = { origin, sizes: [390, 768, 1440], weightedAverage: { stock: "4800.00", cogs: "7200.00" },
    fifo: { stock: "5600.00", cogs: "6400.00" }, transferAndReconciliation: "passed", persistence: "passed", csv: "passed",
    pdf: "passed", requests, remote, errors, blocked };
  await writeFile(join(folder, "browser-summary.json"), JSON.stringify(evidence, null, 2) + "\n");
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  await browser?.close();
  await local?.close();
}
