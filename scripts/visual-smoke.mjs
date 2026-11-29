import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const candidates = [process.env.EDGE_PATH, "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"].filter(Boolean);
const executablePath = candidates.find(existsSync);
if (!executablePath) throw new Error("Microsoft Edge not found. Set EDGE_PATH to a Chromium executable.");

const base = new URL(process.env.VISUAL_BASE_URL ?? "http://localhost:3000");
const output = process.env.VISUAL_OUTPUT ?? path.join(process.cwd(), "artifacts", "premium-landing-v2");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });

const reports = [
  ["statements", "1,281,000"], ["trial", "2,583,000"], ["ledger", "الرصيد الختامي"], ["journal", "JV-015"],
  ["indicators", "31.1%"], ["analysis", "تحليل المصروفات"], ["trends", "اتجاه صافي الربح"], ["management", "48,000"],
];

async function checkTabs(page, id, cases, viewport) {
  const panel = page.locator("#" + id + "-panel");
  for (const [key, expected] of cases) {
    const tab = page.locator("#" + id + "-" + key);
    await tab.click();
    assert.equal(await tab.getAttribute("aria-selected"), "true", key);
    assert.equal(await panel.getAttribute("aria-labelledby"), id + "-" + key);
    await panel.getByText(expected, { exact: true }).first().waitFor({ state: "visible" });
    if (viewport) {
      const dimensions = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      assert.ok(dimensions[0] <= dimensions[1], viewport + " horizontal overflow on " + key + " " + dimensions.join("/"));
    }
  }
  await page.keyboard.press("Home");
  assert.equal(await page.locator("#" + id + "-" + cases[0][0]).getAttribute("aria-selected"), "true");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.locator("#" + id + "-" + cases[1][0]).getAttribute("aria-selected"), "true");
  await page.keyboard.press("Home");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), id + "-panel");
}

async function revealPage(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight * 0.65) {
      window.scrollTo({ top: y, behavior: "instant" });
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    await document.fonts.ready;
    const loaded = image => image.complete ? Promise.resolve() : new Promise(resolve => {
      image.addEventListener("load", resolve, { once: true });
      image.addEventListener("error", resolve, { once: true });
    });
    await Promise.race([Promise.all([...document.images].map(loaded)), new Promise(resolve => setTimeout(resolve, 5000))]);
    window.scrollTo({ top: 0, behavior: "instant" });
  });
}

const measurements = [];
try {
  for (const [name, width, height] of [["mobile", 390, 844], ["tablet", 768, 900], ["laptop", 1280, 900], ["desktop", 1440, 1000], ["wide", 1920, 1080]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: name === "mobile", hasTouch: name === "mobile" });
    const errors = [];
    const external = new Set();
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    page.on("request", request => {
      const url = new URL(request.url());
      if (["http:", "https:"].includes(url.protocol) && url.origin !== base.origin) external.add(url.origin);
    });
    page.on("response", response => { if (response.status() >= 400) errors.push(response.status() + " " + response.url()); });

    const response = await page.goto(base.href, { waitUntil: "load" });
    assert.equal(response?.status(), 200);
    await page.locator(".mc2-hero h1").waitFor();
    assert.equal(await page.locator(".mc2").getAttribute("dir"), "rtl");
    assert.equal(await page.locator("h1").count(), 1);
    for (const label of ["ضمن مساحة العمل", "عرض تجريبي", "بانتظار اعتماد التخزين"]) {
      await page.locator("#product").getByRole("heading", { name: label, exact: true }).waitFor();
    }
    assert.equal(await page.locator(".mc2 blockquote").count(), 0);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(output, name + "-hero.png"), animations: "disabled" });
    await revealPage(page);
    if (name === "desktop" || name === "mobile") {
      await page.screenshot({ path: path.join(output, name + "-full.png"), fullPage: true, animations: "disabled", style: ".mc2-header { position: static !important; }" });
      await page.locator("#reports").screenshot({ path: path.join(output, name + "-reports.png"), animations: "disabled", style: ".mc2-header { position: static !important; }" });
    }

    await checkTabs(page, "mc2-report", reports, name);
    await checkTabs(page, "mc2-workflow", [
      ["intake", "بانتظار اعتماد التخزين"], ["validate", "المرجع والتاريخ والمبلغ"], ["draft", "مسودة قيد مزدوج"],
      ["post", "اعتماد بشري قبل الترحيل"], ["balance", "رصيد الحساب وإجمالي الطرفين"], ["report", "قائمة الدخل والمركز المالي"],
    ]);
    await checkTabs(page, "mc2-guardian-steps", [
      ["finding", "قيد المراجعة"], ["evidence", "الأدلة قيد الفحص"], ["assign", "أُسندت إلى المراجع"],
      ["approve", "اعتماد بشري للتصحيح"], ["revalidate", "تم التحقق من التصحيح"],
    ]);
    await checkTabs(page, "mc2-office", [["single", "فريق الشركة المفوّض"], ["multi", "شركة العرض للخدمات"]]);
    await page.locator("#mc2-office-multi").click();
    for (const button of await page.locator(".mc2-industry-grid button").all()) {
      await button.click();
      assert.equal(await button.getAttribute("aria-pressed"), "true");
      assert.equal(await page.locator("#mc2-industry-detail h3").innerText(), await button.innerText());
    }
    await page.locator(".mc2-industry-grid button").first().click();

    for (const question of await page.locator(".mc2-faq details").all()) {
      await question.locator("summary").click();
      assert.equal(await question.locator("p").isVisible(), true);
      await question.locator("summary").click();
    }

    const mobileMenu = page.locator(".mc2-header details");
    if (await mobileMenu.isVisible()) {
      await mobileMenu.locator("summary").click();
      assert.equal(await mobileMenu.getAttribute("open"), "");
      await page.keyboard.press("Escape");
      assert.equal(await mobileMenu.getAttribute("open"), null);
      await mobileMenu.locator("summary").click();
      await mobileMenu.getByRole("link", { name: "التقارير", exact: true }).click();
      assert.equal(await mobileMenu.getAttribute("open"), null);
    } else {
      await page.getByRole("navigation", { name: "التنقل الرئيسي" }).getByRole("link", { name: "التقارير", exact: true }).click();
      await page.locator(".mc2-nav [href='#reports'][aria-current]").waitFor();
    }
    await page.locator(".mc2-hero [href='#request-demo']").click();
    assert.equal(new URL(page.url()).hash, "#request-demo");
    await page.locator("#request-demo").getByText("العروض المجدولة تحتاج قناة تواصل معتمدة. العرض التفاعلي متاح الآن.").waitFor();
    assert.equal(await page.locator("#request-demo form").count(), 0);

    const internal = await page.locator(".mc2 a[href]").evaluateAll(links => [...new Set(links.map(link => link.getAttribute("href")))]);
    if (name === "desktop") {
      for (const href of internal) {
        if (href.startsWith("#")) {
          assert.equal(await page.locator(href).count(), 1, href);
        } else {
          assert.ok(href.startsWith("/"), href);
          assert.equal((await page.request.get(new URL(href, base).href)).status(), 200, href);
        }
      }
      assert.equal((await page.request.get(new URL("/missing-premium-landing-route", base).href)).status(), 404);
    }

    const performanceData = await page.evaluate(() => {
      const navigation = performance.getEntriesByType("navigation")[0];
      const resources = performance.getEntriesByType("resource");
      return {
        domReadyMs: Math.round(navigation.domContentLoadedEventEnd),
        loadMs: Math.round(navigation.loadEventEnd),
        localTransferBytes: resources.reduce((bytes, resource) => bytes + resource.transferSize, navigation.transferSize),
        jsTransferBytes: resources.filter(resource => new URL(resource.name).pathname.endsWith(".js")).reduce((bytes, resource) => bytes + resource.transferSize, 0),
        brokenImages: [...document.images].filter(image => !image.complete || !image.naturalWidth).map(image => image.currentSrc),
      };
    });
    assert.deepEqual(performanceData.brokenImages, []);
    assert.deepEqual([...external], [], name + " external requests");
    assert.deepEqual(errors, [], name + " browser errors");
    measurements.push({ viewport: width, ...performanceData, externalRequests: [...external], browserErrors: errors });

    console.log(name + " " + width + "px passed");
    await page.close();
  }

  const reduced = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  await reduced.goto(base.href);
  await reduced.locator("#mc2-report-analysis").click();
  assert.equal(await reduced.locator(".mc2-report-body").evaluate(node => getComputedStyle(node).animationName), "none");
  await reduced.close();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const canonical = "https://money-coder-commercial-accounting.vercel.app/";
  await mobile.goto(base.href, { waitUntil: "load" });
  assert.equal(new URL(await mobile.locator('link[rel="canonical"]').getAttribute("href")).href, canonical);
  assert.equal(new URL(await mobile.locator('meta[property="og:url"]').getAttribute("content")).href, canonical);
  assert.equal(await mobile.locator('meta[property="og:image"]').getAttribute("content"), canonical + "landing/financial-twin-hero-devices-v1.png");
  await mobile.keyboard.press("Tab");
  assert.equal(await mobile.evaluate(() => document.activeElement.className), "mc2-skip");
  await mobile.keyboard.press("Enter");
  assert.equal(await mobile.evaluate(() => document.activeElement.id), "main-content");
  for (const route of ["/auth/forgot-password", "/auth/resend-verification", "/auth/reset-password", "/auth/verified", "/auth/register", "/auth/login"]) {
    assert.equal((await mobile.goto(new URL(route, base).href))?.status(), 200, route);
    await mobile.getByRole("heading", { level: 1 }).waitFor();
    assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route);
    if (route === "/auth/register") {
      const accountType = mobile.getByLabel("نوع الحساب");
      await accountType.selectOption("ACCOUNTING_OFFICE");
      assert.equal(await accountType.inputValue(), "ACCOUNTING_OFFICE");
      assert.notEqual(await mobile.getByLabel("الاسم القانوني للكيان").getAttribute("required"), null);
    }
  }
  let showLoginError;
  const allowResponse = new Promise(resolve => { showLoginError = resolve; });
  await mobile.route("**/api/auth/login", async route => {
    await allowResponse;
    await route.fulfill({ status: 401, json: { error: "بيانات الدخول غير صحيحة" } });
  });
  await mobile.getByLabel("البريد الإلكتروني").fill("client-test@example.invalid");
  await mobile.getByLabel("كلمة المرور").fill("TestOnly1234");
  try {
    await mobile.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
    assert.ok(await mobile.getByRole("button", { name: "جارٍ التنفيذ…" }).isDisabled());
  } finally {
    showLoginError();
  }
  await mobile.getByRole("alert").filter({ hasText: "بيانات الدخول غير صحيحة" }).waitFor();
  const robots = await mobile.request.get(new URL("/robots.txt", base).href);
  assert.ok(robots.ok() && (await robots.text()).includes("Disallow: /demo"));
  const sitemap = await mobile.request.get(new URL("/sitemap.xml", base).href);
  assert.ok(sitemap.ok() && (await sitemap.text()).includes("<loc>" + canonical + "</loc>"));
  assert.equal((await mobile.goto(new URL("/missing-premium-landing-route", base).href))?.status(), 404);
  await mobile.getByRole("heading", { name: "الصفحة غير موجودة" }).waitFor();
  await mobile.close();

  await writeFile(path.join(output, "verification.json"), JSON.stringify({ browser: browser.version(), reducedMotion: "passed", viewports: measurements }, null, 2) + "\n");
} finally {
  await browser.close();
}
