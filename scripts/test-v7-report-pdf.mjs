import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { emptyTrial, saveDraft, transition } from "../src/application/public-trial/ledger.ts";
import { sandboxReports } from "../src/application/public-trial/reports.ts";
import { loadIntelligenceExample } from "../src/application/public-trial/v7-example.ts";
import { trialTarget } from "./public-trial-host.mjs";

const origin = await trialTarget(process.env.PUBLIC_TRIAL_URL);
const evidence = resolve(process.env.V7_PDF_EVIDENCE ?? "test-artifacts/v7-final/pdf");
await mkdir(evidence, { recursive: true });
const executablePath = [process.env.PUBLIC_TRIAL_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path => path && existsSync(path));
const state = emptyTrial();
state.locale = "ar";
loadIntelligenceExample(state);
const account = code => state.accounts.find(row => row.organizationId === state.companyId && row.code === code).id;
const bank = account("110"), cash = account("100"), revenue = account("400");
const totals = sandboxReports(state, "", "", "trial", false).checks;
assert.equal(totals.trial && totals.position, true);
const position = sandboxReports(state, "", "", "position", false);
const metric = label => (position.metrics.find(row => row[0] === label)[1] / 100).toFixed(2);
const checks = [];
let browser;

async function seed(page, fixture) {
  await page.goto(origin.origin + "/");
  await page.evaluate(data => new Promise((resolve, reject) => {
    const open = indexedDB.open("money-coder-public-trial-v1", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("trial");
    open.onerror = reject;
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction("trial", "readwrite");
      tx.objectStore("trial").put(data, "state");
      tx.onerror = reject;
      tx.oncomplete = () => { db.close(); resolve(); };
    };
  }), fixture);
}

async function go(page, hash) {
  const response = await page.goto(origin.origin + "/trial#" + hash);
  if (!response) await page.reload();
  else assert.equal(response.status(), 200);
}

async function capture(page, { name, title, selector, value, control, direction = "rtl", extra = [] }) {
  const panel = page.locator(selector).filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  await panel.waitFor();
  assert.equal(await panel.evaluate(element => getComputedStyle(element).direction), direction);
  assert.ok((await panel.innerText()).includes(value), `${name} should show ${value}`);
  await page.evaluate(() => {
    delete document.documentElement.dataset.qaPrint;
    window.print = () => { document.documentElement.dataset.qaPrint = "requested"; };
  });
  await (control ?? panel.getByRole("button", { name: direction === "rtl" ? "طباعة / PDF" : "Print / PDF", exact: true })).click();
  assert.equal(await page.locator("html").getAttribute("data-qa-print"), "requested");
  if (selector !== ".trial-report") assert.equal(await panel.getAttribute("data-finance-print-target"), "");
  await page.emulateMedia({ media: "print" });
  assert.equal(await panel.isVisible(), true, `${name} is hidden by print styles`);
  assert.equal(await panel.getByRole("button").first().isVisible(), false);
  await page.pdf({ path: join(evidence, `${name}.pdf`), preferCSSPageSize: true, landscape: true, format: "A4", printBackground: true });
  await page.emulateMedia({ media: "screen" });
  checks.push({ name, title, direction, value, extra });
}

try {
  browser = await chromium.launch({ headless: true, executablePath, downloadsPath: evidence });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await seed(page, state);
  for (const [hash, name, title, value] of [
    ["report-journal", "01-journal", "اليومية", "49000.00"],
    ["report-ledger", "02-general-ledger", "الأستاذ العام", "49000.00"],
    ["report-trial", "03-trial-balance", "ميزان المراجعة", (totals.debit / 100).toFixed(2)],
    ["report-income", "05-income-statement", "قائمة الدخل", metric("صافي الربح")],
    ["report-position", "06-financial-position", "المركز المالي", metric("الأصول")],
  ]) {
    await go(page, hash);
    if (hash === "report-ledger") await page.locator(".trial-report-controls select").last().selectOption(bank);
    await capture(page, { name, title, selector: ".trial-report", value,
      control: page.locator(".trial-report-controls").getByRole("button", { name: "طباعة / PDF", exact: true }) });
  }
  await go(page, "financial-close");
  await page.getByRole("navigation", { name: "التخطيط والقوائم المالية", exact: true }).getByRole("button", { name: "ميزان المراجعة المعدّل", exact: true }).click();
  await capture(page, { name: "04-adjusted-trial-balance", title: "ميزان المراجعة المعدّل", selector: ".intelligence-report", value: (totals.debit / 100).toFixed(2) });
  await go(page, "cash-flow");
  await capture(page, { name: "07-cash-flow", title: "قائمة التدفقات النقدية · الطريقة المباشرة", selector: ".intelligence-report", value: "144000.00" });
  await page.getByRole("navigation", { name: "التخطيط والقوائم المالية", exact: true }).getByRole("button", { name: "التغيرات في حقوق الملكية", exact: true }).click();
  await capture(page, { name: "08-changes-in-equity", title: "قائمة التغيرات في حقوق الملكية", selector: ".intelligence-report", value: metric("حقوق الملكية") });
  await go(page, "banking");
  await capture(page, { name: "09-bank-reconciliation", title: "بيان التسوية البنكية", selector: ".finance-v6 .trial-card", value: "49000.00" });
  await go(page, "assets");
  await capture(page, { name: "10-fixed-asset-register", title: "سجل الأصول", selector: ".finance-v6 .trial-card", value: "120000.00" });
  await go(page, "budgets");
  await capture(page, { name: "11-budget-variance", title: "موازنة المدار الافتراضية 2026", selector: ".intelligence-report", value: "4500.00" });

  const long = structuredClone(state);
  long.locale = "en";
  for (let index = 1; index <= 45; index++) {
    const draft = saveDraft(long, { source: "MANUAL", date: "2026-06-01", reference: `PRINT-${String(index).padStart(3, "0")}`, memo: "Fictional pagination evidence",
      lines: [{ accountId: cash, debit: "43.21", credit: "" }, { accountId: revenue, debit: "", credit: "43.21" }] });
    for (const action of ["submit", "approve", "post"]) transition(long, draft.id, action);
  }
  await seed(page, long);
  await go(page, "report-journal");
  await capture(page, { name: "12-journal-multipage-en", title: "Journal", selector: ".trial-report", value: "43.21", direction: "ltr", extra: ["PRINT-001", "PRINT-045"],
    control: page.locator(".trial-report-controls").getByRole("button", { name: "Print / PDF", exact: true }) });
  await writeFile(join(evidence, "print-manifest.json"), JSON.stringify({ origin: origin.origin, checks }, null, 2) + "\n");
  console.log(JSON.stringify({ origin: origin.origin, generated: checks.length }));
} finally {
  await browser?.close();
  await origin.close();
}
