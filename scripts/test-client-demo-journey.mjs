import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const executablePath = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, process.env.EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"].filter(Boolean).find(existsSync);
if (!executablePath) throw new Error("Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to a Chromium executable.");

const origin = new URL(process.env.CLIENT_DEMO_BASE_URL ?? "http://127.0.0.1:3185");
const isolated = process.env.CLIENT_DEMO_STATIC_PREVIEW === "1";
const output = process.env.CLIENT_DEMO_OUTPUT ?? path.join(process.cwd(), "artifacts", "premium-client-demo");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath });
const reached = ["income", "position", "trial", "ledger", "journal", "kpi"];
const steps = ["overview", "journal", "ledger", "trial", "statements", "guardian"];
const views = { journal: "journal", ledger: "ledger", trial: "trial", statements: "income" };
const errors = new Set();
const external = new Set();
const api = new Set();

async function contextAt(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, timezoneId: "Africa/Cairo", acceptDownloads: true });
  context.on("request", request => {
    const url = new URL(request.url());
    if (["http:", "https:"].includes(url.protocol) && url.origin !== origin.origin) external.add(url.origin);
    if (url.pathname.startsWith("/api/")) api.add(url.pathname);
  });
  context.on("page", page => {
    page.setDefaultTimeout(15_000);
    page.on("pageerror", error => errors.add(error.message));
    page.on("console", message => { if (message.type() === "error") errors.add(message.text()); });
  });
  return context;
}

async function waitForStep(page, id, width) {
  const guide = page.locator(".client-journey[data-step='" + id + "']");
  await guide.waitFor();
  assert.equal(new URL(page.url()).hash, "#tour-" + id);
  assert.equal(await guide.locator("[aria-current='step']").count(), 1);
  if (views[id]) await page.locator(".frc[data-report='" + views[id] + "']").waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + "px overflow in " + id);
  return guide;
}

async function capture(page, name, element) {
  await page.evaluate(() => document.fonts.ready);
  const captureOptions = { path: path.join(output, name + ".png"), animations: "disabled" };
  if (element) await element.screenshot({ ...captureOptions, style: ".demo-topbar, .demo-skip { visibility: hidden !important; }" });
  else if (name.endsWith("-landing")) await page.screenshot({
    ...captureOptions, fullPage: true, style: ".mc3 [data-reveal-pending] { opacity: 1 !important; transform: none !important; }",
  });
  else await page.screenshot(captureOptions);
}

try {
  for (const width of [1440, 768, 390, 1280, 1920]) {
    const desktop = width >= 1440;
    const evidenceDesktop = width === 1440;
    const mobile = width === 390;
    const context = await contextAt(width, desktop ? 1000 : 900);
    const page = await context.newPage();
    if (width === 768) await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal((await page.goto(origin.href))?.status(), 200);
    await page.locator(".mc3-hero h1").waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.match(await page.locator(".mc3-hero h1").textContent(), /منصة متكاملة لإدارة.*الأعمال المالية والمحاسبية/);
    assert.deepEqual(await page.locator(".mc3-content > *").evaluateAll(items => items.map(item => item.className)),
      ["mc3-highlights", "mc3-solutions", "mc3-reports", "mc3-workflow", "mc3-audiences", "mc3-cta"]);
    assert.deepEqual(await page.evaluate(() => [
      document.documentElement.lang, document.documentElement.dir,
      getComputedStyle(document.querySelector(".mc3-header")).position,
      document.querySelector(".mc3").scrollWidth <= innerWidth,
    ]), ["ar", "rtl", "sticky", true]);
    assert.ok(await page.locator(".mc3-hero-title-tail").evaluate(node => {
      const text = node.getBoundingClientRect();
      const heading = node.parentElement.getBoundingClientRect();
      return text.left >= heading.left - 1 && text.right <= heading.right + 1;
    }), width + "px heading overflows its column");
    const heroAnimation = await page.locator(".mc3-hero-device").evaluate(node => getComputedStyle(node).animationName);
    assert.equal(heroAnimation, width === 768 ? "none" : "mc3-enter");
    if (desktop || mobile) await capture(page, width + "-landing");
    if (mobile) {
      const menu = page.getByRole("button", { name: "فتح القائمة" });
      await menu.click();
      assert.equal(await menu.count(), 0);
      const close = page.getByRole("button", { name: "إغلاق القائمة" });
      assert.equal(await close.getAttribute("aria-expanded"), "true");
      await close.press("Escape");
      assert.equal(await menu.getAttribute("aria-expanded"), "false");
      await menu.click();
      await page.locator("#mc3-mobile-menu a[href='#reports']").click();
      assert.equal(new URL(page.url()).hash, "#reports");
      assert.equal(await menu.getAttribute("aria-expanded"), "false");
    }
    if (isolated) {
      assert.equal(await page.locator('a[href^="/auth/"], a[href^="/dashboard"]').count(), 0);
      assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
      const images = await page.locator(".mc3 img").all();
      assert.equal(images.length, 1);
      for (const image of images) {
        await image.scrollIntoViewIfNeeded();
        assert.ok(await image.evaluate(async element => {
          await element.decode();
          return element.naturalWidth > 0 && new URL(element.currentSrc).pathname.startsWith("/landing/");
        }));
      }
    }
    await page.locator("#mc3-report-trial").click();
    await page.locator("#mc3-report-panel a[href='/demo#report-trial']").waitFor();
    if (width === 768) assert.equal(await page.locator(".mc3-report-paper").evaluate(node => getComputedStyle(node).animationName), "none");
    const launch = page.locator(".mc3-hero a[href='/demo#tour-overview']");
    await launch.click();
    let guide = await waitForStep(page, "overview", width);
    let journalRows = 0;
    await page.waitForFunction(() => document.activeElement?.id === "client-journey-title");
    if (width === 768) assert.equal(await guide.locator(".client-journey-content").evaluate(node => getComputedStyle(node).animationName), "none");

    if (desktop) {
      const language = page.getByTestId("demo-language-desktop");
      for (const [mode, direction, title] of [["AR", "rtl", "تجربة المنتج"], ["BILINGUAL", "rtl", "تجربة المنتج — Product demo"], ["EN", "ltr", "Product demo"]]) {
        await language.selectOption(mode);
        await guide.getByRole("heading", { name: title, exact: true }).waitFor();
        assert.equal(await page.locator(".demo-app").getAttribute("dir"), direction);
      }
      if (evidenceDesktop) await capture(page, width + "-01-overview");
    }

    for (const [index, step] of steps.slice(1).entries()) {
      await guide.locator("[data-tour-next]").click();
      guide = await waitForStep(page, step, width);
      if (step === "journal") {
        if (mobile) {
          await page.reload();
          guide = await waitForStep(page, "journal", width);
        }
        if (!desktop) {
          const bilingualTab = page.getByRole("tab", { name: "دفتر اليومية", exact: true });
          assert.equal(await bilingualTab.locator("[lang='en']").innerText(), "Journal");
        }
        await page.getByTestId("report-period").selectOption("org-nile-period-current");
        await page.locator("#frc-panel").getByRole("button", { name: "JV-0041", exact: true }).click();
        const entry = page.locator(".frc-entry");
        await entry.getByRole("heading", { name: /JV-0041/ }).waitFor();
        assert.equal(await entry.locator("tbody tr").count(), 2);
        journalRows = await page.locator(".frc-body > .frc-table-scroll tbody tr").count();
        if (desktop) assert.match(await entry.innerText(), /EGP\s120,000/);
      }
      if (step === "ledger") {
        assert.equal(await page.getByTestId("report-period").inputValue(), "org-nile-period-current");
        assert.equal(await page.getByTestId("report-account").inputValue(), "org-nile-1120");
        await page.locator("#frc-panel").getByRole("button", { name: "JV-0041", exact: true }).waitFor();
        if (desktop) {
          await page.goBack();
          await waitForStep(page, "journal", width);
          await page.goForward();
          guide = await waitForStep(page, "ledger", width);
        }
      }
      if (step === "trial" && desktop) {
        await page.getByText("The trial balance balances", { exact: true }).waitFor();
        await guide.locator("[data-tour-back]").click();
        guide = await waitForStep(page, "ledger", width);
        await guide.locator("[data-tour-next]").click();
        guide = await waitForStep(page, "trial", width);
        assert.equal(await page.getByTestId("report-period").inputValue(), "org-nile-period-current");
      }
      if (step === "statements") {
        if (evidenceDesktop) await capture(page, width + "-05-income", page.locator(".frc"));
        await page.locator("#frc-tab-position").click();
        await page.locator(".frc[data-report='position']").waitFor();
        assert.equal(new URL(page.url()).hash, "#tour-statements");
        if (desktop) {
          await page.getByText("The equation balances", { exact: true }).waitFor();
          await page.locator(".frc-export summary").click();
          const [download] = await Promise.all([
            page.waitForEvent("download"), page.getByRole("button", { name: "Current report", exact: true }).click(),
          ]);
          assert.equal(download.suggestedFilename(), "money-coder-demo-position.csv");
          assert.match(await readFile(await download.path(), "utf8"), /"460000\.00"/);
          await page.evaluate(() => { window.print = () => { document.body.dataset.testPrinted = "true"; }; });
          await page.getByRole("button", { name: "Print / Save as PDF", exact: true }).click();
          assert.equal(await page.locator("body").getAttribute("data-test-printed"), "true");
          await page.emulateMedia({ media: "print" });
          assert.equal(await guide.isVisible(), false);
          assert.equal(await page.locator(".frc-cover").isVisible(), true);
          await page.emulateMedia({ media: "screen" });
        }
      }
      if (step === "guardian") {
        await guide.locator(".client-journey-sample").click();
        await page.locator(".guardian-detail .evidence-grid article").first().waitFor();
        assert.equal(await guide.locator(".client-journey-sample").count(), 0);
        if (desktop) {
          await guide.locator("[data-tour-back]").click();
          guide = await waitForStep(page, "statements", width);
          assert.equal(await page.getByTestId("report-period").inputValue(), "org-nile-period-current");
          await page.locator(".frc-metrics").getByText("EGP 30,000", { exact: true }).waitFor();
          await page.locator("#frc-tab-journal").click();
          assert.equal(await page.locator(".frc-body > .frc-table-scroll tbody tr").count(), journalRows);
          await guide.locator("[data-tour-next]").click();
          guide = await waitForStep(page, "guardian", width);
          await page.locator(".guardian-detail .evidence-grid article").first().waitFor();
        }
      }
      if (evidenceDesktop || (mobile && ["journal", "guardian"].includes(step)) || (width === 768 && step === "trial")) {
        const content = step === "guardian" ? page.locator(".guardian-detail") : page.locator(".frc");
        await capture(page, width + "-0" + (index + 2) + "-" + step, content);
        if (step === "guardian" && evidenceDesktop) await capture(page, width + "-06-guardian-guide", guide);
      }
    }
    await guide.locator("[data-tour-next]").click();
    await page.locator("#reports .mc3-report-tabs").waitFor();
    assert.equal(new URL(page.url()).hash, "#reports");

    if (evidenceDesktop) {
      const entries = [];
      for (const id of reached) {
        await page.locator("#mc3-report-" + id).click();
        const href = await page.locator("#mc3-report-panel a").getAttribute("href");
        assert.equal(href, "/demo#report-" + id);
        entries.push([id, href]);
      }
      const reportPage = await context.newPage();
      for (const [view, href] of entries) {
        await reportPage.goto(new URL(href, origin).href);
        await reportPage.locator(".frc[data-report='" + view + "']").waitFor();
      }
      await reportPage.reload();
      await reportPage.locator(".frc[data-report='kpi']").waitFor();
      if (isolated) {
        await reportPage.locator(".demo-sidebar").getByRole("button", { name: /مركز المستندات|Document Center/ }).click();
        assert.equal(await reportPage.locator('input[type="file"]').count(), 0);
      }
      await reportPage.close();
      await page.locator("#mc3-report-journal").click();
      await page.locator("#mc3-report-panel a").click();
      await page.locator(".frc[data-report='journal']").waitFor();
      await page.goBack();
      await page.locator("#reports .mc3-report-tabs").waitFor();
      await page.locator("#mc3-report-income").click();
      await capture(page, width + "-landing-report-links", page.locator("#reports"));
    }
    await context.close();
    console.log(width + "px: complete landing-to-Guardian tour passed");
  }
  assert.deepEqual([...errors], []);
  assert.deepEqual([...external], []);
  assert.deepEqual([...api], []);
  console.log("All six direct links, browser history, three language modes, CSV and print passed without external or application API requests.");
} finally {
  await browser.close();
}
