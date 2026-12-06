import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { trialTarget } from "./public-trial-host.mjs";

const evidence = resolve(process.env.UNIFIED_V6_EVIDENCE ?? "test-artifacts/unified-public-release");
await mkdir(evidence, { recursive: true });
const { origin, close } = await trialTarget(process.env.PUBLIC_TRIAL_URL);
const executablePath = [process.env.PUBLIC_TRIAL_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path => path && existsSync(path));
const errors = [], outside = [], widths = [390, 768, 1280, 1440, 1920];
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath, downloadsPath: evidence });
  for (const width of widths) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    page.on("request", request => {
      if (!request.url().startsWith(origin + "/") && !request.url().startsWith("blob:")) outside.push(request.url());
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const heading = (name) => page.getByRole("heading", { name, exact: true });
    const capture = (name) => page.screenshot({ path: join(evidence, `${name}-${width}.png`), fullPage: true, animations: "disabled" });
    const trial = async (section) => {
      const response = await page.goto(`${origin}/trial${section ? "#" + section : ""}`);
      if (!response) await page.reload();
      else assert.equal(response.status(), 200);
    };
    await trial("");
    await button("افتح شركة V6 المتكاملة").click();
    await heading("شركة المدار الافتراضية · V6").waitFor();
    assert.equal(await page.locator("main").getAttribute("dir"), "rtl");
    await button("English").click();
    await heading("Your company at a glance").waitFor();
    assert.equal(await page.locator("main").getAttribute("dir"), "ltr");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (width === 390 || width === 1440) await capture("dashboard");
    if (!(await page.getByRole("searchbox", { name: "Search modules" }).isVisible())) await button("Menu").click();
    const search = page.getByRole("searchbox", { name: "Search modules" });
    await search.fill("Guardian Advanced");
    await button("Guardian Advanced").waitFor();
    assert.equal(await button("Excel Bridge").count(), 0);
    await button("Guardian Advanced").click();
    await heading("Guardian Advanced").first().waitFor();
    await trial("office");
    await heading("Fictional company review").waitFor();
    assert.equal(await button("Open review queue").count(), 2);
    if (width === 1440) await capture("accounting-office-simulation");
    await trial("inventory");
    await heading("Inventory and cost management").waitFor();
    if (width === 1440) await capture("inventory");
    await trial("bridge");
    await heading("Excel Bridge").first().waitFor();
    if (width === 1440) await capture("excel-bridge");
    await trial("report-trial");
    await button("Download CSV").waitFor();
    if (width === 1440) {
      const [download] = await Promise.all([page.waitForEvent("download"), button("Download CSV").click()]);
      assert.match(download.suggestedFilename(), /\.csv$/);
      await download.saveAs(join(evidence, "trial-balance.csv"));
      await capture("financial-reporting");
      await page.pdf({ path: join(evidence, "trial-balance.pdf"), format: "A4", landscape: true, printBackground: true });
    }
    await page.reload();
    await button("Download CSV").waitFor();
    assert.equal(await page.getByLabel("Select company").locator("option").count(), 2);
    if (width === 390) await capture("financial-reporting-mobile");
    await context.close();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(outside, []);
  const result = { widths, inputs: "none; two bundled fictional company books", errors, outside };
  await writeFile(join(evidence, "results.json"), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result));
} finally {
  await browser?.close();
  await close();
}
