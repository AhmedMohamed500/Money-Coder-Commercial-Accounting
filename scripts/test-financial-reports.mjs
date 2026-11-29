import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const candidates = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, process.env.EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"].filter(Boolean);
const executablePath = candidates.find(existsSync);
if (!executablePath) throw new Error("Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to a Chromium executable.");

const origin = new URL(process.env.DEMO_E2E_BASE_URL ?? "http://127.0.0.1:3108");
const output = process.env.FINANCIAL_REPORTS_OUTPUT ?? path.join(process.cwd(), "artifacts", "financial-reports-center");
const pdfOutput = process.env.FINANCIAL_REPORTS_PDF_OUTPUT ?? output;
await Promise.all([mkdir(output, { recursive: true }), mkdir(pdfOutput, { recursive: true })]);
const browser = await chromium.launch({ executablePath, headless: true });
const errors = new Set();
const external = new Set();
const views = ["income", "position", "trial", "ledger", "journal", "kpi"];
const capture = (reports, name) => reports.screenshot({
  path: path.join(output, name + ".png"), animations: "disabled",
  style: ".demo-topbar { visibility: hidden !important; }",
});

async function pageAt(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, locale: "ar-EG", timezoneId: "Africa/Cairo", acceptDownloads: true });
  const page = await context.newPage();
  page.on("pageerror", error => errors.add(error.message));
  page.on("console", message => { if (message.type() === "error") errors.add(message.text()); });
  page.on("request", request => { const url = new URL(request.url()); if (["https:", "http:"].includes(url.protocol) && url.origin !== origin.origin) external.add(url.origin); });
  assert.equal((await page.goto(new URL("/demo", origin).href))?.status(), 200);
  return { page, context };
}

async function tab(page, id) {
  const selected = page.locator("#frc-tab-" + id);
  await selected.click();
  assert.equal(await selected.getAttribute("aria-selected"), "true");
  const panel = page.locator("#frc-panel");
  assert.equal(await panel.getAttribute("aria-labelledby"), "frc-tab-" + id);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id + ": page overflow");
  return panel;
}

async function download(page, option) {
  await page.locator(".frc-export summary").click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: option, exact: true }).click()]);
  const content = await readFile(await file.path(), "utf8");
  assert.equal(content.charCodeAt(0), 0xfeff, "CSV should keep its UTF-8 BOM");
  return { filename: file.suggestedFilename(), content };
}

try {
  const desktop = await pageAt(1440, 1000);
  const { page } = desktop;
  await page.getByTestId("demo-language-desktop").selectOption("EN");
  await page.getByRole("button", { name: "Financial Reports", exact: true }).click();
  await page.getByTestId("report-period").selectOption("org-nile-period-current");
  const reports = page.locator(".frc");
  for (const view of views) {
    const panel = await tab(page, view);
    await panel.getByText("DEMO · SYNTHETIC DATA", { exact: true }).waitFor();
    await panel.getByText("Q4 2026", { exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await capture(reports, view + "-desktop");
  }
  await page.locator("#frc-tab-kpi").press("Home");
  assert.equal(await page.locator("#frc-tab-income").getAttribute("aria-selected"), "true");
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("#frc-tab-position").getAttribute("aria-selected"), "true");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "frc-panel");

  await tab(page, "kpi");
  await page.locator(".frc-chart").getByRole("button", { name: /Revenue/i }).click();
  await page.waitForFunction(() => document.activeElement.dataset.group === "revenue");
  await page.locator("#frc-panel tbody button").first().click();
  await page.locator("#frc-panel h2").getByText("General Ledger", { exact: true }).waitFor();
  await page.locator("#frc-panel").getByRole("button", { name: "JV-0041", exact: true }).click();
  await page.getByRole("heading", { name: "Journal entry details JV-0041" }).waitFor();
  assert.equal(await page.locator(".frc-entry tbody tr").count(), 2);
  await capture(reports, "journal-drilldown-desktop");

  const journal = await download(page, "Current report");
  assert.equal(journal.filename, "money-coder-demo-journal.csv");
  assert.ok(journal.content.includes('"JV-0041"') && journal.content.includes('"120000.00"'));
  assert.ok(!journal.content.includes('OPEN-2026'));
  const summary = await download(page, "Financial summary");
  assert.equal(summary.filename, "money-coder-demo-report.csv");
  assert.ok(summary.content.includes('"Profit","30000.00"'));
  await page.evaluate(() => {
    const original = URL.createObjectURL;
    URL.createObjectURL = (...args) => {
      URL.createObjectURL = original;
      if (args[0] instanceof Blob && args[0].type.startsWith("text/csv")) throw new Error("Test CSV export failure");
      return original.apply(URL, args);
    };
  });
  await page.locator(".frc-export summary").click();
  await page.getByRole("button", { name: "Current report", exact: true }).click();
  await reports.getByRole("alert").getByText("The report could not be exported. Try again.").waitFor();

  await tab(page, "trial");
  await page.getByText("The trial balance balances", { exact: true }).waitFor();
  await page.evaluate(() => {
    document.body.dataset.printClicks = "0";
    window.print = () => { document.body.dataset.printClicks = String(Number(document.body.dataset.printClicks) + 1); };
  });
  await page.getByRole("button", { name: "Print / Save as PDF", exact: true }).click();
  assert.equal(await page.locator("body").getAttribute("data-print-clicks"), "1");
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator(".demo-topbar").isVisible(), false);
  assert.equal(await page.locator(".frc-controls").isVisible(), false);
  assert.equal(await page.locator(".frc-cover").isVisible(), true);
  await page.pdf({ path: path.join(pdfOutput, "financial-report-trial-balance-landscape.pdf"), preferCSSPageSize: true, printBackground: true });
  await page.emulateMedia({ media: "screen" });

  await tab(page, "position");
  await page.locator("#frc-panel tbody button").first().click();
  await page.getByText(/All movements through period end/).waitFor();
  await page.locator("#frc-panel").getByRole("button", { name: "OPEN-2026", exact: true }).click();
  await page.getByText(/This entry predates the selected period/).waitFor();
  await page.getByTestId("report-company").selectOption("org-horizon");
  await page.locator(".frc-meta dd").getByText("USD", { exact: true }).waitFor();
  assert.equal(await page.getByTestId("report-period").inputValue(), "");
  assert.equal(await page.locator(".frc-entry").count(), 0);
  await page.getByTestId("report-company").selectOption("org-delta");
  await page.locator(".frc-meta dd").getByText("EGP", { exact: true }).waitFor();
  await tab(page, "income");
  const delta = await download(page, "Financial summary");
  assert.ok(delta.content.includes('"Revenue","240000.00"'));
  await page.getByTestId("report-period").selectOption("org-delta-period-opening");
  const opening = await download(page, "Financial summary");
  assert.ok(opening.content.includes('"Revenue","0.00"'));
  await tab(page, "ledger");
  await page.getByTestId("report-account").selectOption("org-delta-3110");
  await page.getByTestId("report-period").selectOption("org-delta-period-current");
  await page.getByText("This account has no movements in the displayed scope.", { exact: true }).waitFor();
  await desktop.context.close();

  for (const width of [768, 390]) {
    const { page: small, context } = await pageAt(width, 900);
    if (width === 390) await small.locator(".demo-menu-button").click();
    const language = small.getByTestId(width === 390 ? "demo-language-mobile" : "demo-language-desktop");
    if (!await language.isVisible()) await small.locator(".demo-menu-button").click();
    await small.getByTestId(width === 390 || !await language.isVisible() ? "demo-language-mobile" : "demo-language-desktop").selectOption("AR");
    await small.getByRole("button", { name: "التقارير المالية", exact: true }).click();
    for (const view of views) await tab(small, view);
    await tab(small, "position");
    await small.getByText("المعادلة متوازنة", { exact: true }).waitFor();
    await capture(small.locator(".frc"), width === 390 ? "position-mobile-ar" : "position-tablet-ar");
    if (width === 390) {
      await small.pdf({ path: path.join(pdfOutput, "financial-report-position-a4-ar.pdf"), preferCSSPageSize: true, printBackground: true });
      await tab(small, "trial");
      assert.ok(await small.locator(".frc-table-scroll").evaluate(node => node.scrollWidth > node.clientWidth));
      await capture(small.locator(".frc"), "trial-mobile-ar");
    }
    await context.close();
  }
  assert.deepEqual([...errors], []);
  assert.deepEqual([...external], []);
  console.log("Financial Reports Center: six views, filters, reconciliations, drill-down, CSV, print/PDF, RTL and three widths passed.");
} finally {
  await browser.close();
}
