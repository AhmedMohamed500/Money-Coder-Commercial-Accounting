import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { chromium } from "playwright-core";
import { trialTarget } from "./public-trial-host.mjs";

const evidence = resolve(process.env.V52_EVIDENCE ?? "test-artifacts/enterprise-v52");
await mkdir(evidence, { recursive: true });
const server = await trialTarget(process.env.PUBLIC_TRIAL_URL);
const origin = server.origin;
const chrome = [process.env.PUBLIC_TRIAL_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path => path && existsSync(path));
const outside = [], errors = [];
const button = (page, name) => page.getByRole("button", { name, exact: true });
const saved = page => page.getByText("Saved on this device.", { exact: true }).waitFor();
let browser;
try {
  browser = await chromium.launch({ ...(chrome ? { executablePath: chrome } : {}), headless: true, downloadsPath: evidence });
  const open = async (width, height) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on("request", request => { if (!request.url().startsWith(origin + "/")) outside.push(request.url()); });
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/");
    await page.getByRole("link", { name: "جرّب أوامر الشراء والبيع", exact: true }).click();
    await button(page, "ابدأ تجربة سريعة").click();
    return page;
  };
  const desktop = await open(1440, 1000);
  await button(desktop, "English").click();
  await desktop.getByRole("heading", { name: "Purchasing and sales fulfillment", exact: true }).waitFor();
  await button(desktop, "Enable trade orders").click();
  await saved(desktop);
  await desktop.locator("form").filter({ has: desktop.locator("select[name=tradeItem]") }).locator("select[name=party]").selectOption({ index: 1 });
  await desktop.getByLabel("Order reference", { exact: true }).fill("BROWSER-PO");
  await desktop.getByLabel("Order date", { exact: true }).fill("2026-01-04");
  const products = desktop.locator("select[name=tradeItem]");
  await products.selectOption({ index: 1 });
  await desktop.getByLabel("Trade warehouse").selectOption({ index: 1 });
  await desktop.getByLabel("Order quantity", { exact: true }).fill("5");
  await desktop.getByLabel("Unit price before tax", { exact: true }).fill("50");
  await button(desktop, "Save request or quote").click();
  await saved(desktop);
  const option = desktop.locator("select[name=tradeOrder] option").filter({ hasText: "BROWSER-PO" });
  await desktop.locator("select[name=tradeOrder]").selectOption(await option.getAttribute("value"));
  await button(desktop, "Confirm trade order").click();
  await saved(desktop);
  const fillDocument = async (date, reference, quantityLabel, screenshot) => {
    await desktop.getByLabel("Trade document date", { exact: true }).fill(date);
    await desktop.getByLabel("Trade document reference", { exact: true }).fill(reference);
    await desktop.getByLabel(quantityLabel, { exact: true }).fill("2");
    await button(desktop, "Save trade draft").click();
    await saved(desktop);
    if (screenshot) await desktop.screenshot({ path: join(evidence, screenshot), fullPage: true, animations: "disabled" });
    for (const label of ["Submit trade review", "Approve trade document", "Post trade document"]) {
      await button(desktop, label).click();
      await saved(desktop);
    }
  };
  await desktop.screenshot({ path: join(evidence, "desktop-purchase-order.png"), fullPage: true, animations: "disabled" });
  await fillDocument("2026-01-05", "BROWSER-GRN", "Order line quantity 1", "desktop-goods-receipt.png");
  await desktop.getByText(/Goods received not invoiced 100\.00 EGP/).waitFor();
  await desktop.locator("select[name=tradeStep]").selectOption("match");
  await fillDocument("2026-01-06", "BROWSER-BILL", "Matched quantity BROWSER-GRN 1");
  await desktop.getByText(/Clearing account differences 0\.00 \/ 0\.00 EGP/).waitFor();
  assert.equal(await button(desktop, "Cancel order").count(), 0);
  await desktop.screenshot({ path: join(evidence, "desktop-purchase-matching.png"), fullPage: true, animations: "disabled" });
  const saleForm = desktop.locator("form").filter({ has: products });
  await saleForm.locator("select[name=side]").selectOption("sale");
  await saleForm.locator("select[name=party]").selectOption({ index: 1 });
  await desktop.getByLabel("Order reference", { exact: true }).fill("BROWSER-SO");
  await desktop.getByLabel("Order date", { exact: true }).fill("2026-01-07");
  await products.selectOption({ index: 1 });
  await desktop.getByLabel("Trade warehouse").selectOption({ index: 1 });
  await desktop.getByLabel("Order quantity", { exact: true }).fill("2");
  await desktop.getByLabel("Unit price before tax", { exact: true }).fill("95");
  await button(desktop, "Save request or quote").click();
  await saved(desktop);
  const saleOption = desktop.locator("select[name=tradeOrder] option").filter({ hasText: "BROWSER-SO" });
  await desktop.locator("select[name=tradeOrder]").selectOption(await saleOption.getAttribute("value"));
  await button(desktop, "Confirm trade order").click();
  await saved(desktop);
  await desktop.screenshot({ path: join(evidence, "desktop-sales-order.png"), fullPage: true, animations: "disabled" });
  await fillDocument("2026-01-08", "BROWSER-DEL", "Order line quantity 1", "desktop-delivery-note.png");
  await desktop.getByText("All ordered quantities fulfilled", { exact: true }).waitFor();
  await desktop.locator("select[name=tradeStep]").selectOption("match");
  await desktop.getByLabel("Revenue recognition evidence", { exact: true }).fill("Accepted by the fictional buyer");
  await fillDocument("2026-01-09", "BROWSER-SINV", "Matched quantity BROWSER-DEL 1");
  await desktop.getByText(/Delivered cost pending invoicing 0\.00 EGP/).waitFor();
  await desktop.screenshot({ path: join(evidence, "desktop-delivery-matching.png"), fullPage: true, animations: "disabled" });
  await button(desktop, "Operations and review").click();
  const count = desktop.locator(".inventory-group-editor");
  await count.locator("select[name=groupKind]").selectOption("count");
  await count.locator("select[name=countWarehouse]").selectOption({ index: 1 });
  await button(desktop, "Capture expected stock").click();
  const [download] = await Promise.all([
    desktop.waitForEvent("download"),
    button(desktop, "Download count results template").click(),
  ]);
  const countTemplate = await download.path();
  assert.ok(countTemplate);
  const excel = unzipSync(new Uint8Array(await readFile(countTemplate)));
  const worksheet = "xl/worksheets/sheet1.xml";
  excel[worksheet] = strToU8(strFromU8(excel[worksheet]).replace("</sheetData>",
    '<row r="2"><c r="A2" t="inlineStr"><is><t>SAMPLE-01</t></is></c><c r="B2"><v>9</v></c><c r="C2" t="inlineStr"><is><t>Synthetic cycle count</t></is></c></row></sheetData>'));
  await count.locator('input[type="file"]').setInputFiles({
    name: "synthetic-count.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(zipSync(excel)),
  });
  await count.getByText("Count fields populated. Review them before saving.", { exact: true }).waitFor();
  assert.equal(await count.getByLabel("Actual quantity", { exact: true }).first().inputValue(), "9");
  assert.equal(await count.getByLabel("Reason or confirmation", { exact: true }).first().inputValue(), "Synthetic cycle count");
  await desktop.screenshot({ path: join(evidence, "desktop-excel-count.png"), fullPage: true, animations: "disabled" });
  for (const [width, height, label] of [[390, 844, "mobile"], [820, 1100, "tablet"]]) {
    const page = await open(width, height);
    await page.getByRole("heading", { name: "الشراء والبيع بالتسليم المنفصل", exact: true }).waitFor();
    await button(page, "تفعيل أوامر التجارة").click();
    await page.getByRole("heading", { name: "طلب شراء أو عرض بيع" }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.locator("[dir=rtl]").count() > 0, true);
    await page.screenshot({ path: join(evidence, label + "-trade-rtl.png"), fullPage: true, animations: "disabled" });
  }
  const blocked = Object.fromEntries(await Promise.all(["/api/health", "/auth/login", "/dashboard", "/office/example", "/company/example", "/demo"]
    .map(async path => [path, (await fetch(origin + path, { redirect: "manual" })).status])));
  assert.ok(Object.values(blocked).every(status => status === 404));
  const response = await fetch(origin + "/trial");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-security-policy") ?? "", /connect-src 'none'/);
  assert.deepEqual(outside, []);
  assert.deepEqual(errors, []);
  const result = { widths: [390, 820, 1440], workflows: ["purchase request, confirmed order, partial receipt and supplier matching", "sales quote, confirmed order, delivery and customer matching with recognition evidence"], countXlsx: "template imported and actual quantity verified", blocked, outside, errors };
  await writeFile(join(evidence, "browser.json"), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
