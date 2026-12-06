import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { trialTarget } from "./public-trial-host.mjs";

const evidence = resolve(process.env.V7_CLIENT_EVIDENCE ?? "test-artifacts/v7-client-review");
await mkdir(evidence, { recursive: true });
const site = await trialTarget(process.env.PUBLIC_TRIAL_URL);
const executablePath = [process.env.PUBLIC_TRIAL_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path => path && existsSync(path));
const widths = [390, 768, 1440];
const results = { origin: site.origin, views: [], links: [], anchors: [], errors: [], external: [] };
let browser;

function readBook(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const connect = indexedDB.open("money-coder-public-trial-v1", 1);
    connect.onerror = () => reject(connect.error);
    connect.onsuccess = () => {
      const db = connect.result;
      const read = db.transaction("trial").objectStore("trial").get("state");
      read.onsuccess = () => { db.close(); resolve(read.result); };
      read.onerror = () => { db.close(); reject(read.error); };
    };
  }));
}

try {
  browser = await chromium.launch({ headless: true, executablePath, downloadsPath: evidence });
  for (const width of widths) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.on("pageerror", error => results.errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") results.errors.push(message.text()); });
    page.on("request", request => {
      if (!request.url().startsWith(site.origin + "/") && !request.url().startsWith("blob:")) results.external.push(request.url());
    });
    const button = name => page.getByRole("button", { name, exact: true });
    const content = page.locator(".v2-main");
    const nav = page.getByRole("navigation", { name: "Workspace navigation", exact: true });
    const search = page.getByRole("searchbox", { name: "Search modules" });
    const snapshot = name => page.screenshot({path:join(evidence, `${name}-${width}.png`), fullPage:true, animations:"disabled"});
    const openMenu = async () => { if (!(await search.isVisible())) await button("Menu").click(); };
    const visit = async name => {
      await openMenu();
      await nav.getByRole("button", { name, exact: true }).click();
      assert.equal(await page.locator(".v2-side [aria-current=page]").getAttribute("aria-label"), name);
      await content.locator("h1").waitFor();
      assert.ok((await content.innerText()).trim().length > 50, name);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name);
      assert.doesNotMatch(await content.innerText(), /\b(?:NaN|Infinity)\b/);
    };

    const start = performance.now();
    assert.equal((await page.goto(site.origin + "/")).status(), 200);
    const anchor = page.getByRole("link", { name: "جرّب النظام الآن مجانًا", exact: true });
    await anchor.waitFor();
    const landingMs = Math.round(performance.now() - start);
    if (width === 1440) {
      const hrefs = new Set(await page.locator("a[href]").evaluateAll(links => links.map(link => link.getAttribute("href"))));
      const reportOptions = page.getByRole("group", { name: "اختر التقرير المالي" }).getByRole("button");
      for (const option of await reportOptions.all()) {
        await option.click();
        const activeLinks = await page.locator('#reports a[href^="/trial"]').evaluateAll(links => links.map(link => link.getAttribute("href")));
        for (const link of activeLinks) hrefs.add(link);
      }
      results.anchors = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="#"]')].map(link => link.hash))].map(hash => ({
        hash, matches: [...document.querySelectorAll("[id]")].filter(element => element.id === hash.slice(1)).length,
      })));
      assert.ok(results.anchors.length > 0 && results.anchors.every(({ matches }) => matches === 1), JSON.stringify(results.anchors));
      results.links = [...hrefs].filter(href => href.startsWith("/trial"));
    }
    await anchor.click();
    const sample = button("افتح شركة V7 المالية");
    await sample.waitFor();
    assert.ok(await sample.evaluate(button => button.parentElement.firstElementChild === button && !button.classList.contains("trial-secondary")));
    const seedStart = performance.now();
    await sample.click();
    await page.getByLabel("اختيار الشركة").waitFor();
    const openExampleMs = Math.round(performance.now() - seedStart);
    assert.equal(await page.getByLabel("اختيار الشركة").locator("option").count(), 1);
    assert.match(await page.getByLabel("اختيار الشركة").locator("option").innerText(), /V7/);
    if (width === 390 || width === 1440) await snapshot("welcome-trade");

    const state = await readBook(page);
    const id = state.companyId;
    const docs = state.documents.filter(doc => doc.organizationId === id);
    assert.deepEqual(docs.map(doc => doc.kind).sort(), ["invoice", "receipt"]);
    const sampleEntry = state.journals.find(entry => entry.sourceDocumentId === docs.find(doc => doc.kind === "receipt").id);
    assert.equal(sampleEntry.status, "APPROVED");
    assert.equal(sampleEntry.lines.reduce((sum, line) => sum + line.debitMinor, 0), 4000);
    assert.equal(sampleEntry.lines.reduce((sum, line) => sum + line.creditMinor, 0), 4000);
    assert.ok(state.journals.some(entry => entry.organizationId === id && entry.status === "PENDING_APPROVAL"));
    assert.ok(state.commercial[id].documents.length >= 7 && state.inventory[id]);
    assert.ok(state.finance[id].assets.length >= 1 && state.finance[id].branches.length >= 2 && state.finance[id].centers.length >= 3);
    assert.ok(state.finance[id].statements.length && state.intelligence[id].adjustments.length >= 3 && state.intelligence[id].budgets[0].approvedAt);

    await button("English").click();
    await page.getByRole("main").waitFor();
    await page.waitForFunction(() => document.querySelector("main").dir === "ltr");
    await openMenu();
    const groups = await nav.locator("h2 button").allTextContents();
    assert.deepEqual(groups, ["Overview", "Commercial operations", "Ledger and finance", "Planning and reports", "Controls and office", "Company setup and tools"]);
    await nav.getByRole("button", { name: "Planning and reports", exact: true }).click();
    assert.equal(await nav.getByRole("button", { name: "Excel Bridge", exact: true }).count(), 1);
    assert.equal(await nav.getByRole("button", { name: "Trial balance", exact: true }).count(), 0);
    await nav.getByRole("button", { name: "Planning and reports", exact: true }).click();
    const labels = await nav.locator("li button").evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-label")));
    assert.equal(labels.length, 30);
    await search.fill("Guardian Advanced");
    assert.equal(await nav.locator("li button").count(), 1);
    await visit("Guardian Advanced");
    await openMenu();
    assert.equal(await search.inputValue(), "");
    assert.equal(await nav.locator("li button").count(), 30);
    if (width <= 768) {
      await page.keyboard.press("Escape");
      assert.equal(await button("Menu").getAttribute("aria-expanded"), "false");
      await button("Help").click();
      assert.equal(await button("Help").getAttribute("aria-expanded"), "true");
      await page.keyboard.press("Escape");
      assert.equal(await button("Help").getAttribute("aria-expanded"), "false");
    }
    const times = [];
    for (const label of labels) {
      const before = performance.now();
      await visit(label);
      times.push(Math.round(performance.now() - before));
    }

    await visit("Sample documents");
    const samples = await content.locator('a[href^="/sample-"]').evaluateAll(nodes => nodes.map(node => node.getAttribute("href")));
    assert.equal(samples.length, 2);
    for (const href of samples) {
      const response = await page.request.get(site.origin + href);
      assert.equal(response.status(), 200);
      assert.match(await response.text(), /Money Coder fictional/);
    }
    await visit("Posting and reversals");
    await content.getByRole("button", { name: /مستلزمات مكتبية · إيصال تدريبي/ }).click();
    await button("Show sample attachment").click();
    assert.equal(await page.locator(".v2-side [aria-current=page]").getAttribute("aria-label"), "Sample documents");
    await visit("Posting and reversals");
    await content.getByRole("button", { name: /مستلزمات مكتبية · إيصال تدريبي/ }).click();
    await button("Post entry").click();
    await button("Confirm posting").click();
    await button("View general ledger").waitFor();
    assert.equal((await readBook(page)).journals.find(entry => entry.id === sampleEntry.id).status, "POSTED");
    await visit("Review queue");
    await content.getByRole("button", { name: /مصروف بانتظار المراجعة/ }).waitFor();
    await visit("Planning, close and statements");
    if (width === 390 || width === 1440) await snapshot("financial-close");
    await visit("Accounting office · simulation");
    await button("Open review queue").click();
    assert.equal(await page.locator(".v2-side [aria-current=page]").getAttribute("aria-label"), "Review queue");

    if (width === 1440) {
      for (const href of results.links) {
        await page.goto(site.origin + "/");
        const response = await page.goto(site.origin + href);
        assert.equal(response.status(), 200, href);
        await content.locator("h1").waitFor();
        if (href.includes("#") && !/#(?:guided|professional)$/.test(href)) {
          assert.doesNotMatch(await content.locator("h1").innerText(), /V7$/, href);
        }
      }
      await page.goto(site.origin + "/trial#report-trial");
      await page.reload();
      await content.getByRole("button", { name: "Download CSV", exact: true }).waitFor();
    }
    results.views.push({width, labels, landingMs, openExampleMs, navigationMedianMs:times.sort((a,b)=>a-b)[Math.floor(times.length/2)]});
    await context.close();
  }
  assert.deepEqual(results.errors, []);
  assert.deepEqual(results.external, []);
  console.log(JSON.stringify(results));
} finally {
  await writeFile(join(evidence, "client-acceptance.json"), JSON.stringify(results, null, 2) + "\n");
  await browser?.close();
  await site.close();
}
