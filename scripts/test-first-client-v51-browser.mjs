import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { chromium } from "playwright-core";
import { serveTrial } from "./public-trial-host.mjs";

const url = process.env.PUBLIC_TRIAL_URL ?? process.env.V51_PUBLIC_URL;
const server = url ? null : await serveTrial();
const origin = url ? new URL(url).origin : server.origin;
const evidence = resolve(process.env.V51_EVIDENCE ?? "test-artifacts/first-client-v51");
await mkdir(evidence, { recursive: true });
const chrome = [process.env.PUBLIC_TRIAL_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path => path && existsSync(path));
const rejects = ["/api/health", "/dashboard", "/auth/login", "/company/test", "/office/test", "/demo"];
const blocked = {}, unexpected = [], pageErrors = [];
let browser;
const button = (page, name) => page.getByRole("button", { name, exact: true });
const saved = page => page.getByText("Saved on this device.", { exact: true }).waitFor();
const snap = (page, name) => page.screenshot({ path: join(evidence, name), fullPage: true, animations: "disabled" });

try {
  for (const path of rejects) {
    const response = await fetch(origin + path, { redirect: "manual" });
    assert.equal(response.status, 404, path);
    blocked[path] = response.status;
  }
  const response = await fetch(origin + "/trial");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-security-policy") ?? "", /connect-src 'none'/);
  browser = await chromium.launch({ ...(chrome ? { executablePath: chrome } : {}), headless: true, downloadsPath: evidence });
  async function pageFor(width, height) {
    const context = await browser.newContext({ viewport: { width, height }, acceptDownloads: true });
    const page = await context.newPage();
    page.on("request", request => { if (!request.url().startsWith(origin + "/")) unexpected.push(request.url()); });
    page.on("pageerror", error => pageErrors.push(error.message));
    return page;
  }
  const desktop = await pageFor(1440, 1000);
  await desktop.goto(origin + "/trial#inventory");
  await button(desktop, "ابدأ تجربة سريعة").click();
  await button(desktop, "English").click();
  await saved(desktop);
  await button(desktop, "Operations and review").click();
  const editor = desktop.locator(".inventory-group-editor");
  await editor.getByLabel("Group reference", { exact: true }).fill("V51-BROWSER");
  await editor.getByLabel("Group date", { exact: true }).fill("2026-01-04");
  await editor.locator("select[name=party]").selectOption({ index: 1 });
  await button(desktop, "Add line").click();
  for (const [index, warehouse] of [[1, 1], [2, 2]]) {
    const line = editor.locator('[data-group-line="' + index + '"]');
    await line.locator("select[name=itemId]").selectOption({ index: 1 });
    await line.locator("select[name=warehouseId]").selectOption({ index: warehouse });
    await line.locator("input[name=unitPrice]").fill(index === 1 ? "80" : "60");
  }
  await button(desktop, "Preview all lines").click();
  await editor.getByRole("heading", { name: "Impact before posting" }).waitFor();
  assert.match(await editor.locator(".inventory-detail").innerText(), /140\.00/);
  await snap(desktop, "desktop-multiline-preview.png");
  await button(desktop, "Save for review").click();
  await saved(desktop);
  for (const action of ["Submit for review", "Simulate approval", "Post movement"]) {
    await button(desktop, action).click();
    await saved(desktop);
  }
  await button(desktop, "Reports and controls").click();
  await desktop.locator("select[name=report]").selectOption("reconciliation");
  await desktop.getByText("4940.00", { exact: true }).first().waitFor();
  assert.equal(await desktop.getByText("4940.00", { exact: true }).count(), 2);

  await desktop.goto(origin + "/trial#bridge");
  await desktop.reload();
  await desktop.getByRole("heading", { name: "Excel Bridge", exact: true }).last().waitFor();
  const [download] = await Promise.all([desktop.waitForEvent("download"), button(desktop, "Download Excel template").click()]);
  const template = join(evidence, "money-coder-accounts.xlsx");
  await download.saveAs(template);
  const zip = unzipSync(new Uint8Array(await readFile(template)));
  const worksheet = "xl/worksheets/sheet1.xml";
  zip[worksheet] = strToU8(strFromU8(zip[worksheet]).replace("</sheetData>",
    '<row r="2"><c r="A2" t="inlineStr"><is><t>811</t></is></c><c r="B2" t="inlineStr"><is><t>Demo import account</t></is></c><c r="C2" t="inlineStr"><is><t>REVENUE</t></is></c></row></sheetData>'));
  const file = { name: "fictional-accounts.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(zipSync(zip)) };
  const picker = desktop.locator("input[name=bridgeFile]");
  await picker.setInputFiles(file);
  await button(desktop, "Validate without saving").click();
  await desktop.getByText("Validation passed. Approve to save the entire batch to the selected company.", { exact: true }).waitFor();
  await snap(desktop, "desktop-excel-bridge.png");
  await desktop.getByLabel("I reviewed the fictional batch and approve saving it", { exact: true }).check();
  await button(desktop, "Save import batch").click();
  await saved(desktop);
  await picker.setInputFiles(file);
  await button(desktop, "Validate without saving").click();
  await desktop.getByText("This batch or opening balance is already recorded.", { exact: true }).waitFor();
  await picker.setInputFiles({ name: "wrong.csv", mimeType: "text/csv", buffer: Buffer.from("code,name,class\n812,Valid expense,EXPENSE\n813,Invalid,DOESNOTEXIST\n") });
  await button(desktop, "Validate without saving").click();
  await desktop.getByText(/Row 3/).waitFor();
  assert.equal(await button(desktop, "Save import batch").count(), 0);

  const mobile = await pageFor(390, 844);
  await mobile.goto(origin + "/trial#inventory");
  await button(mobile, "ابدأ تجربة سريعة").click();
  await button(mobile, "العمليات والمراجعة").click();
  await mobile.locator("select[name=groupKind]").selectOption("count");
  const countEditor = mobile.locator(".inventory-group-editor");
  await countEditor.locator("select[name=countWarehouse]").selectOption({ index: 1 });
  await button(mobile, "التقاط الكميات المتوقعة").click();
  await countEditor.getByText(/لم يتم العد/).waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await snap(mobile, "mobile-stock-count-rtl.png");

  assert.deepEqual(unexpected, []);
  assert.deepEqual(pageErrors, []);
  const summary = { origin, widths: [390, 1440], groups: "two lines and warehouses posted atomically", inventoryReconciliationEGP: "4940.00",
    xlsx: "template saved, re-read and executed", csv: "invalid row rejected without a write", duplicate: "rejected", blocked, unexpected, pageErrors };
  await writeFile(join(evidence, "browser-summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify(summary, null, 2));
} finally {
  await browser?.close();
  await server?.close();
}
