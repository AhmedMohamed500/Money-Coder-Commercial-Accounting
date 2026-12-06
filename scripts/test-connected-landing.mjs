import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { trialTarget } from "./public-trial-host.mjs";

const evidence = resolve(process.env.CONNECTED_LANDING_EVIDENCE ?? "test-artifacts/connected-landing-v6");
await mkdir(evidence, { recursive: true });
const chrome = [process.env.PUBLIC_TRIAL_CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(path => path && existsSync(path));
const server = await trialTarget(process.env.PUBLIC_TRIAL_URL);
let browser;
const errors = [], unexpected = [], invalidResponses = [], measurements = [];
const snap = (page, filename) => page.screenshot({ path: join(evidence, filename), fullPage: true, animations: "disabled" });
const button = (page, title) => page.getByRole("button", { name: title, exact: true });
const snapshotSection = async (page, selector, filename) => {
  const section = page.locator(selector);
  await section.scrollIntoViewIfNeeded();
  await section.screenshot({ path: join(evidence, filename), animations: "disabled",
    style: ".v6-header { visibility: hidden !important; }" });
};

try {
  browser = await chromium.launch({ ...(chrome ? { executablePath: chrome } : {}), headless: true, downloadsPath: evidence });
  for (const width of [390, 768, 1280, 1440, 1920]) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 1000 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(18_000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    page.on("request", request => { if (!request.url().startsWith(server.origin + "/")) unexpected.push(request.url()); });
    page.on("response", response => { if (response.status() >= 400) invalidResponses.push([response.status(), response.url()]); });
    await page.addInitScript(() => {
      window.latestPaint = null;
      new PerformanceObserver(list => { window.latestPaint = list.getEntries().at(-1)?.startTime ?? null; })
        .observe({ type: "largest-contentful-paint", buffered: true });
    });
    const start = performance.now();
    const response = await page.goto(server.origin + "/", { waitUntil: "load" });
    assert.equal(response.status(), 200);
    await page.locator(".v6-dash-heading").getByText("المركز المالي بعد المطابقة", { exact: true }).waitFor();
    const loadMs = Math.round(performance.now() - start);
    const widths = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: innerWidth }));
    assert.ok(widths.document <= widths.viewport, JSON.stringify(widths));
    const device = await page.locator(".v6-hero .v6-laptop").boundingBox();
    assert.ok(device.width >= (width < 800 ? width * .78 : Math.min(width, 1440) * .41), "Device is too small at " + width);
    assert.ok(Math.abs(device.x + device.width / 2 - width / 2) < 12, "Laptop is off center at " + width);
    const workflow = page.locator(".v6-workflow");
    const ecosystem = page.locator(".v6-ecosystem");
    assert.equal(await workflow.getByRole("button").count(), 6);
    assert.equal(await ecosystem.locator(".v6-rail-card").count(), 4);
    const workflowBox = await workflow.boundingBox();
    assert.ok(device.y - workflowBox.y - workflowBox.height >= 19, "The workflow needs space above the laptop at " + width);
    const connected = await page.locator(".v6-connections").isVisible();
    assert.equal(connected, width > 945);
    await page.waitForFunction(() => window.latestPaint !== null, null, { timeout: 5000 });
    const perf = await page.evaluate(() => {
      const navigation = performance.getEntriesByType("navigation")[0];
      return { domMs: Math.round(navigation.domContentLoadedEventEnd), lcpMs: window.latestPaint == null ? null : Math.round(window.latestPaint) };
    });
    measurements.push({ width, loadMs, ...perf, deviceWidth: Math.round(device.width), overflow: widths.document - widths.viewport });

    if ([390, 768, 1440, 1920].includes(width)) {
      const decoded = await page.evaluate(async () => {
        await document.fonts.ready;
        const images = [...document.querySelectorAll("main img")];
        for (const image of images) image.loading = "eager";
        return Promise.all(images.map(image => image.decode().then(() => Boolean(image.naturalWidth)).catch(() => false)));
      });
      assert.ok(decoded.length >= 8 && decoded.every(Boolean), "A product or sector image did not decode");
      await snap(page, "after-" + width + ".png");
    }

    if (width === 390) {
      await button(page, "افتح القائمة").click();
      await page.getByRole("navigation", { name: "التنقل الرئيسي" }).getByRole("link", { name: "الوحدات" }).click();
      assert.equal(await button(page, "افتح القائمة").getAttribute("aria-expanded"), "false");
      await workflow.getByRole("button", { name: /استلام البضاعة/ }).click();
      await ecosystem.locator(".v6-guardian-numbers").getByText("1,200", { exact: true }).waitFor();
      await snapshotSection(page, ".v6-ecosystem", "mobile-connected-panels.png");
      await page.locator(".v6-hero .v6-primary").click();
      await button(page, "ابدأ تجربة سريعة").click();
      await page.getByRole("heading", { name: "الشراء والبيع بالتسليم المنفصل", exact: true }).waitFor();
    }
    if (width === 1440) {
      const stages = page.locator(".v6-workflow button");
      const cards = page.locator(".v6-ecosystem");
      await stages.nth(0).focus();
      await page.keyboard.press("Enter");
      await cards.locator(".v6-dash-heading").getByText("أمر شراء معتمد", { exact: true }).waitFor();
      await stages.nth(1).click();
      await cards.locator(".v6-guardian-numbers").getByText("1,200", { exact: true }).waitFor();
      await snapshotSection(page, ".v6-hero", "hero-receipt.png");
      await stages.nth(2).click();
      await page.getByText("قيد مقترح", { exact: false }).first().waitFor();
      await stages.nth(3).click();
      await cards.locator(".v6-guardian-numbers").getByText("0", { exact: true }).last().waitFor();
      await stages.nth(4).click();
      await cards.locator(".v6-warehouse-chart").getByText("600", { exact: true }).waitFor();
      await stages.nth(5).click();

      for (const name of ["المبيعات", "المشتريات", "المخزون", "Excel Bridge", "التقارير", "Guardian", "المحاسبة العامة"]) {
        const choice = page.getByRole("group", { name: "اختر شاشة لعرضها" }).getByRole("button", { name, exact: true });
        await choice.click();
        assert.equal(await choice.getAttribute("aria-pressed"), "true");
        const image = page.locator("#v6-selected-preview img");
        const pixels = await image.evaluate(async element => {
          await element.decode();
          return { width: element.naturalWidth, height: element.naturalHeight,
            declaredWidth: element.width, asset: new URL(element.currentSrc).pathname };
        });
        assert.ok(pixels.width >= pixels.declaredWidth * 1.75, name + " needs a high-density preview");
        assert.equal(Number(await image.getAttribute("width")), pixels.width);
        assert.equal(Number(await image.getAttribute("height")), pixels.height);
        assert.equal(await page.locator("#v6-selected-preview").getByRole("link", { name: "عرض الصورة بالحجم الكامل" }).getAttribute("href"), pixels.asset);
      }
      await snapshotSection(page, "#tour", "showcase.png");
      const costing = page.locator("#impact");
      await costing.getByText("7,200", { exact: true }).first().waitFor();
      await costing.getByRole("button", { name: "FIFO · الوارد أولًا يصرف أولًا" }).click();
      const metrics = costing.locator(".v6-cost-metrics");
      await metrics.getByText(/^6,400\s*EGP$/).waitFor();
      assert.equal(await metrics.getByText(/^5,600\s*EGP$/).count(), 2);
      await metrics.getByText("80", { exact: true }).waitFor();
      await snapshotSection(page, "#impact", "costing-fifo.png");

      const reports = page.getByRole("group", { name: "اختر التقرير المالي" });
      for (const report of ["المركز المالي", "ميزان المراجعة", "دفتر الأستاذ", "دفتر اليومية", "المؤشرات المالية", "تقارير المخزون", "أعمار الديون", "قائمة الدخل"]) {
        await reports.getByRole("button", { name: report, exact: true }).click();
        await page.getByRole("table", { name: report, exact: true }).waitFor();
      }
      await page.getByRole("searchbox", { name: "ابحث داخل التقرير" }).fill("unmatched synthetic reference");
      await page.getByText("لا توجد صفوف تطابق البحث.").waitFor();
      await page.getByRole("searchbox", { name: "ابحث داخل التقرير" }).clear();
      await snapshotSection(page, "#reports", "reports.png");
      await snapshotSection(page, ".v6-module-strip", "module-navigation.png");
      await snapshotSection(page, "#advantages", "audiences.png");
      for (const id of ["purchasing", "sales", "inventory", "accounting"]) {
        await snapshotSection(page, "#" + id, "module-" + id + ".png");
      }
      await snapshotSection(page, "#excel", "excel.png");
      await snapshotSection(page, "#office", "office.png");
      await snapshotSection(page, "#guardian", "guardian.png");
      await snapshotSection(page, "#sectors", "sectors.png");
      await snapshotSection(page, ".v6-reliability", "technical-evidence.png");
      await snapshotSection(page, ".v6-cta", "final-cta.png");
      await snapshotSection(page, ".v6-footer", "footer.png");
      await page.getByText("أين يتم حفظ بيانات التجربة؟", { exact: true }).click();
      assert.equal(await page.locator("#questions details[open]").count(), 1);
      await snapshotSection(page, "#questions", "faq.png");
      const links = await page.locator(".v6-landing a").evaluateAll(anchors => [...new Set(anchors.map(link => link.getAttribute("href")))]);
      for (const href of links) {
        assert.ok(href.startsWith("#") || href.startsWith("/trial") || /^\/connected\/[a-z-]+\.webp$/.test(href), href);
        if (href.startsWith("#")) assert.equal(await page.locator(href).count(), 1, href);
      }
      await page.locator(".v6-hero .v6-primary").click();
      await button(page, "ابدأ تجربة سريعة").click();
      await page.getByRole("heading", { name: "الشراء والبيع بالتسليم المنفصل", exact: true }).waitFor();
    }
    await context.close();
  }

  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  assert.deepEqual(invalidResponses, []);
  const inventory = JSON.parse(await readFile(resolve("test-artifacts/public-trial/inventory.json"), "utf8"));
  assert.equal(inventory.serverFunctions, 0);
  const result = { measurements, errors, unexpected, invalidResponses, files: inventory.files.length,
    bytes: inventory.files.reduce((sum, file) => sum + file.bytes, 0), serverFunctions: inventory.serverFunctions };
  await writeFile(join(evidence, "browser-results.json"), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
