import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const candidates = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  process.env.EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);
const executablePath = candidates.find(existsSync);
if (!executablePath) throw new Error("No Chromium browser found. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE.");

const baseUrl = process.env.DEMO_E2E_BASE_URL ?? "http://127.0.0.1:3108";
const output = process.env.DEMO_E2E_OUTPUT ?? path.join(process.cwd(), "artifacts", "demo-final-acceptance");
const timezoneId = process.env.DEMO_E2E_TIMEZONE ?? "UTC";
const browserOptions = { locale: "ar-EG", timezoneId };
await mkdir(output, { recursive: true });

const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];
const externalRequests = [];

function observe(page) {
  page.on("pageerror", error => errors.push(`page: ${error.message}`));
  page.on("console", message => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("request", request => {
    const url = new URL(request.url());
    const base = new URL(baseUrl);
    if (url.origin !== base.origin && !["data:", "blob:"].includes(url.protocol)) externalRequests.push(request.url());
  });
}

async function navigate(page, label) {
  await page.locator(".demo-sidebar nav").getByRole("button", { name: new RegExp(label) }).click();
  await page.waitForTimeout(80);
}

async function readNotificationTimestamps(page) {
  return page.locator(".demo-notifications time[datetime]").evaluateAll(elements => elements.map(element => ({
    value: element.getAttribute("datetime"),
    text: element.textContent,
  })));
}

async function verifyLocalizedModuleLayout(viewport, device) {
  const mobile = viewport.width < 820;
  const serverContext = await browser.newContext({ ...browserOptions, viewport, javaScriptEnabled: false });
  let serverTimestamps;
  try {
    const serverPage = await serverContext.newPage();
    await serverPage.goto(`${baseUrl}/demo`);
    serverTimestamps = await readNotificationTimestamps(serverPage);
    assert.ok(serverTimestamps.some(({ value }) => value === "2026-11-20T10:00:00.000Z"), "SSR must render the fixed ISO notification fixture");
  } finally {
    await serverContext.close();
  }

  const context = await browser.newContext({ ...browserOptions, viewport, reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    observe(page);
    await page.goto(`${baseUrl}/demo`, { waitUntil: "networkidle" });
    assert.deepEqual(await readNotificationTimestamps(page), serverTimestamps, `${device} / ${timezoneId}: hydrated timestamps must match SSR`);
    const app = page.locator(".demo-app");
    const sidebar = page.locator(".demo-sidebar");
    const toggle = page.locator(".demo-menu-button");
    const menu = sidebar.locator("nav button");
    let reviewed = 0;
    for (const [mode, lang, dir] of [["AR", "ar", "rtl"], ["EN", "en", "ltr"], ["BILINGUAL", "ar", "rtl"]]) {
      if (mobile) await toggle.click();
      await page.getByTestId(mobile ? "demo-language-mobile" : "demo-language-desktop").selectOption(mode);
      if (mobile) await toggle.click();
      await app.waitFor();
      assert.equal(await app.getAttribute("lang"), lang);
      assert.equal(await app.getAttribute("dir"), dir);
      const formatter = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "ar-EG", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      });
      assert.deepEqual(await readNotificationTimestamps(page), serverTimestamps.map(({ value }) => ({
        value,
        text: formatter.format(new Date(value)),
      })), `${device} / ${timezoneId} / ${mode}: display UTC without changing the ISO value`);
      const count = await menu.count();
      assert.equal(count, 18, "All demo modules must be in the localized menu");
      for (let index = 0; index < count; index++) {
        if (mobile) await toggle.click();
        const button = menu.nth(index);
        const label = (await button.innerText()).trim();
        await button.click();
        await page.waitForFunction(() => !!document.querySelector(".demo-sidebar nav button[aria-current=page]"));
        assert.equal(await button.getAttribute("aria-current"), "page");
        if (mobile) await sidebar.waitFor({ state: "hidden" });
        const main = page.locator("#demo-main");
        await main.locator("h1").waitFor();
        if (mode === "EN") {
          assert.doesNotMatch(await main.innerText(), /[\u0600-\u06ff]/u, `Unlocalized fixture text in ${device} / ${label}`);
        }
        const { width, scroll, offenders } = await page.evaluate(() => ({
          width: document.documentElement.clientWidth,
          scroll: document.documentElement.scrollWidth,
          offenders: [...document.querySelectorAll("body *")].filter(element => !element.closest(".demo-sidebar")).map(element => {
            const rect = element.getBoundingClientRect();
            return { tag: element.tagName.toLowerCase(), className: element.className, left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width) };
          }).filter(item => item.left < -1 || item.right > document.documentElement.clientWidth + 1).slice(0, 8),
        }));
        assert.ok(scroll <= width, `${device} / ${mode} / ${label} overflows horizontally (${scroll} > ${width}): ${JSON.stringify(offenders)}`);
        reviewed++;
        if (index === 0) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: path.join(output, `${device}-overview-${mode.toLowerCase()}.png`), fullPage: true });
        }
      }
    }
    console.log(`${device} / ${timezoneId}: SSR timestamps and ${reviewed} localized module visits passed.`);
  } finally {
    await context.close();
  }
}

try {
  const context = await browser.newContext({ ...browserOptions, viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  observe(page);
  const response = await page.goto(`${baseUrl}/demo`, { waitUntil: "networkidle", timeout: 60_000 });
  assert.equal(response?.status(), 200, "/demo must return HTTP 200");
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.getByText("وضع تجريبي — بيانات افتراضية", { exact: false }).first().waitFor();
  assert.equal(await page.locator("html").getAttribute("dir"), "rtl", "demo must render RTL");

  for (const journey of ["مالك الشركة", "مكتب المحاسبة", "المحاسب", "مدير المالية", "عميل رقابة ERP"]) {
    const tab = page.getByRole("tab", { name: journey, exact: true });
    await tab.click();
    assert.equal(await tab.getAttribute("aria-selected"), "true", `${journey} journey must activate`);
  }
  await page.getByRole("tab", { name: "مالك الشركة", exact: true }).press("ArrowLeft");
  const nextJourney = page.getByRole("tab", { name: "المحاسب", exact: true });
  assert.equal(await nextJourney.getAttribute("aria-selected"), "true", "RTL Left Arrow should advance to the next visual journey");
  assert.equal(await nextJourney.getAttribute("tabindex"), "0");

  const screens = [
    "نظرة عامة", "إعداد الشركة", "مركز مكتب المحاسبة", "مركز المستندات", "المراجعة والاعتماد",
    "المحاسبة التجريبية", "التسوية البنكية", "التقارير المالية", "مركز الإقفال المالي", "التوأم المالي",
    "جودة البيانات", "المراقب المالي الذكي", "وكلاء الذكاء الاصطناعي", "التخطيط والتوقعات المالية",
    "مركز التكاملات", "القيمة المالية", "الخطط والفوترة", "الإعدادات والمساعدة",
  ];
  for (const screen of screens) await navigate(page, screen);
  await navigate(page, "نظرة عامة");
  await page.screenshot({ path: path.join(output, "desktop-overview.png"), fullPage: true });

  await navigate(page, "التوأم المالي");
  await page.getByRole("button", { name: "تحميل بيانات اصطناعية", exact: true }).click();
  await page.getByRole("button", { name: "اقتراح آمن", exact: true }).click();
  await page.getByRole("button", { name: "تحقق من الدفعة", exact: true }).click();
  await page.getByRole("button", { name: "تأكيد وإنشاء Snapshot", exact: true }).click();
  await page.getByRole("button", { name: "تشغيل الضوابط", exact: true }).click();
  await page.screenshot({ path: path.join(output, "desktop-financial-twin.png"), fullPage: true });

  await navigate(page, "المراقب المالي الذكي");
  await page.getByRole("button", { name: /BNK-001/ }).first().click();
  await page.getByRole("button", { name: "تحليل Agent محاكى", exact: true }).click();
  await page.getByRole("button", { name: "إنشاء اقتراح تصحيح", exact: true }).click();
  const roleSelect = page.locator(".demo-top-actions label").filter({ hasText: "الدور التجريبي" }).locator("select");
  await roleSelect.selectOption("COMPANY_ACCOUNTANT");
  await page.getByRole("button", { name: "1. إرسال", exact: true }).click();
  await roleSelect.selectOption("FINANCE_MANAGER");
  await page.getByRole("button", { name: "2. اعتماد بشري", exact: true }).click();
  await roleSelect.selectOption("SENIOR_ACCOUNTANT");
  await page.getByRole("button", { name: "3. ترحيل", exact: true }).click();
  await page.getByRole("button", { name: /4. إعادة تحقق/ }).click();
  await page.getByText(/محلولة/).first().waitFor();
  await page.screenshot({ path: path.join(output, "desktop-guardian-resolved.png"), fullPage: true });
  await navigate(page, "التوأم المالي");
  await page.getByLabel("المصدر التجريبي").selectOption("ODOO");
  await page.getByRole("button", { name: "تحميل بيانات اصطناعية", exact: true }).click();
  await page.getByRole("button", { name: "اقتراح آمن", exact: true }).click();
  await page.getByRole("button", { name: "تحقق من الدفعة", exact: true }).click();
  await page.getByRole("button", { name: "تأكيد وإنشاء Snapshot", exact: true }).click();
  await page.getByRole("button", { name: "تشغيل الضوابط", exact: true }).click();
  await navigate(page, "المراقب المالي الذكي");
  await page.getByRole("button", { name: /BNK-001/ }).first().click();
  await page.getByRole("button", { name: "تحميل عينة تصحيح ERP", exact: true }).click();
  await page.getByRole("button", { name: "اقتراح آمن", exact: true }).click();
  await page.getByRole("button", { name: "تحقق من الدفعة", exact: true }).click();
  await page.getByRole("button", { name: "تأكيد وإنشاء Snapshot", exact: true }).click();
  await navigate(page, "المراقب المالي الذكي");
  await page.getByRole("button", { name: "إعادة تحقق ERP", exact: true }).click();
  await page.getByText(/أكد تشغيل القاعدة أن المخالفة اختفت/).waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(output, "desktop-erp-verified.png"), fullPage: true });

  await navigate(page, "وكلاء الذكاء الاصطناعي");
  await page.getByRole("button", { name: "تشغيل مع فشل محاكى", exact: true }).click();
  const failedRun = page.locator('[data-run-status="FAILED"]').first();
  await failedRun.getByRole("alert").waitFor();
  await failedRun.getByRole("button", { name: "إعادة تشغيل الوكيل", exact: true }).click();
  await page.locator('[data-run-status="RUNNING"]').first().getByRole("button", { name: "إلغاء تشغيل الوكيل" }).click();
  const cancelledRun = page.locator('[data-run-status="CANCELLED"]').first();
  await cancelledRun.waitFor();
  await cancelledRun.getByRole("button", { name: "إعادة تشغيل الوكيل", exact: true }).click();
  await page.waitForFunction(() => document.querySelector(".agent-run")?.getAttribute("data-run-status") === "COMPLETED");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(output, "desktop-agent-history.png"), fullPage: true });
  await roleSelect.selectOption("OFFICE_OWNER");

  await navigate(page, "مركز المستندات");
  await page.getByRole("button", { name: "إضافة عينة", exact: true }).click();
  await page.getByLabel("عنوان العينة").fill("فاتورة قبول نهائي — عينة");
  await page.getByRole("button", { name: "إنشاء سجل العينة", exact: true }).click();
  const documentRow = page.getByRole("row").filter({ hasText: "فاتورة قبول نهائي — عينة" });
  await documentRow.getByRole("button", { name: "فتح المراجعة", exact: true }).click();
  await page.getByRole("heading", { name: "فاتورة قبول نهائي — عينة", exact: true }).waitFor();
  await page.getByLabel("إسناد المراجع").selectOption({ label: "كريم نبيل — مراجع افتراضي" });
  await page.getByRole("button", { name: "بدء المراجعة", exact: true }).click();
  await page.getByLabel("تعليق أو سبب").fill("يرجى استكمال بيان الضريبة في العينة.");
  await page.getByRole("button", { name: "طلب تصحيح", exact: true }).click();
  await page.getByRole("button", { name: "إعادة تقديم", exact: true }).click();
  await page.getByRole("button", { name: "بدء المراجعة", exact: true }).click();
  await page.getByRole("button", { name: "اعتماد", exact: true }).click();
  await page.getByText("معتمد", { exact: true }).first().waitFor();
  await page.screenshot({ path: path.join(output, "desktop-review-approved.png"), fullPage: true });

  await navigate(page, "المحاسبة التجريبية");
  await page.getByRole("tab", { name: "دليل الحسابات", exact: true }).click();
  await page.getByRole("heading", { name: "دليل الحسابات", exact: true }).waitFor();
  await page.getByRole("tab", { name: "قيد يومية", exact: true }).click();
  assert.equal(await page.locator('input[type="date"][name="date"]').inputValue(), "2026-11-20", "journal date must remain the same calendar date");
  const debitInputs = page.getByLabel(/مدين السطر/);
  const creditInputs = page.getByLabel(/دائن السطر/);
  await debitInputs.nth(0).fill("250.55");
  await creditInputs.nth(1).fill("250.55");
  await page.getByRole("button", { name: "ترحيل إلى الأستاذ التجريبي", exact: true }).click();
  await page.getByText("تم ترحيل القيد التجريبي وتحديث الأستاذ والتقارير.", { exact: true }).waitFor();
  await page.getByRole("tab", { name: "الأستاذ العام", exact: true }).click();
  await page.getByRole("heading", { name: "الأستاذ العام", exact: true }).waitFor();
  await page.getByRole("tab", { name: "ميزان المراجعة", exact: true }).click();
  await page.getByText("ميزان المراجعة متساوٍ", { exact: true }).waitFor();
  await page.screenshot({ path: path.join(output, "desktop-accounting-trial.png"), fullPage: true });

  const companySelect = page.locator(".demo-top-actions label").filter({ hasText: "الشركة" }).locator("select");
  await companySelect.selectOption("org-horizon");
  await page.getByRole("heading", { name: "أفق للخدمات — تجريبي", exact: true }).waitFor();
  await navigate(page, "التقارير المالية");
  await page.getByRole("tab", { name: "المركز المالي", exact: true }).click();
  await page.getByText("المعادلة متوازنة", { exact: true }).waitFor();
  await page.screenshot({ path: path.join(output, "desktop-reports-position.png"), fullPage: true });
  await companySelect.selectOption("org-nile");
  await page.getByRole("heading", { name: "النيل التجارية — تجريبي", exact: true }).waitFor();

  for (const route of ["/api/health", "/api/auth/login", "/dashboard", "/auth/login", "/company/demo", "/office/demo"]) {
    const blocked = await context.request.get(`${baseUrl}${route}`, { maxRedirects: 0 });
    assert.equal(blocked.status(), 404, `${route} must return 404 in demo-only mode`);
  }

  const languageSelect = page.getByTestId("demo-language-desktop");
  const notificationToggle = page.locator(".demo-notifications summary");
  for (const [mode, direction, overview] of [["EN", "ltr", "Overview"], ["AR", "rtl", "نظرة عامة"], ["BILINGUAL", "rtl", "نظرة عامة — Overview"]]) {
    await languageSelect.selectOption(mode);
    assert.equal(await page.locator(".demo-app").getAttribute("dir"), direction);
    await page.locator(".demo-sidebar nav").getByRole("button", { name: overview, exact: true }).waitFor();
    if (mode === "EN") {
      await page.getByRole("heading", { name: "Nile Trading — Demo", exact: true }).waitFor();
      await page.getByRole("tab", { name: "ERP Guardian Customer", exact: true }).waitFor();
      assert.equal(await notificationToggle.getAttribute("aria-label"), "Notifications");
      await notificationToggle.click();
      const notifications = page.getByRole("region", { name: "Notifications", exact: true });
      await notifications.getByText("Bank statement ready for review", { exact: true }).waitFor();
      assert.equal(await notifications.getByText("Document needs correction", { exact: true }).count(), 0);
      await notifications.getByText(/Approved/).first().waitFor();
      await page.screenshot({ path: path.join(output, "desktop-notifications-en.png"), fullPage: true });
      await notificationToggle.click();
      await page.locator(".demo-sidebar nav").getByRole("button", { name: "Company Setup", exact: true }).click();
      assert.doesNotMatch(await page.locator(".demo-people").innerText(), /[\u0600-\u06ff]/u, "English team cards must display localized names and initials");
      await page.locator(".demo-sidebar nav").getByRole("button", { name: "Financial Forecasting", exact: true }).click();
      const forecast = page.getByTestId("forecast-results");
      await forecast.waitFor();
      const before = await forecast.innerText();
      await page.getByLabel("Expected revenue", { exact: true }).fill("500000.25");
      assert.notEqual(await forecast.innerText(), before);
      await page.getByLabel("Supplier payment days", { exact: true }).fill("366");
      await page.getByRole("alert").filter({ hasText: "days from 0 to 365" }).waitFor();
      await page.getByRole("tab", { name: "Base case", exact: true }).press("Home");
      assert.equal(await page.getByRole("tab", { name: "Best case", exact: true }).getAttribute("aria-selected"), "true");
      await forecast.waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(output, "desktop-forecast-en.png"), fullPage: true });
      await page.locator(".demo-sidebar nav").getByRole("button", { name: "Guardian Control Center", exact: true }).click();
      await page.getByRole("heading", { name: "Control findings", exact: true }).waitFor();
      assert.doesNotMatch(await page.locator(".guardian-list").innerText(), /[\u0600-\u06ff]/u, "English control list must use translated rule names");
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(output, "desktop-guardian-en.png"), fullPage: true });
    }
    if (mode === "AR") {
      assert.equal(await notificationToggle.getAttribute("aria-label"), "الإشعارات");
      await notificationToggle.click();
      await page.getByRole("region", { name: "الإشعارات" }).getByText("كشف حساب جاهز للمراجعة", { exact: true }).waitFor();
      await notificationToggle.click();
      await page.locator(".demo-sidebar nav").getByRole("button", { name: "التخطيط والتوقعات المالية", exact: true }).click();
      await page.getByLabel("أيام التحصيل", { exact: true }).fill("٣٠");
      await page.getByTestId("forecast-results").waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(output, "desktop-forecast-ar.png"), fullPage: true });
    }
  }

  const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  assert.ok(dimensions.scroll <= dimensions.viewport, `desktop horizontal overflow: ${dimensions.scroll} > ${dimensions.viewport}`);
  await context.close();

  const mobileContext = await browser.newContext({ ...browserOptions, viewport: { width: 390, height: 844 } });
  const mobile = await mobileContext.newPage();
  observe(mobile);
  await mobile.goto(`${baseUrl}/demo`, { waitUntil: "networkidle", timeout: 60_000 });
  await mobile.getByRole("button", { name: "فتح قائمة العرض", exact: true }).click();
  await mobile.locator(".demo-mobile-context").waitFor({ state: "visible" });
  await mobile.locator(".demo-mobile-context select").nth(0).selectOption("OFFICE_OWNER");
  await mobile.locator(".demo-sidebar nav").getByRole("button", { name: /مركز مكتب المحاسبة/ }).click();
  await mobile.waitForFunction(() => !document.querySelector(".demo-sidebar")?.classList.contains("is-open"));
  await mobile.waitForTimeout(250);
  await mobile.getByText("مكتب القاهرة للمراجعة — تجريبي", { exact: true }).waitFor();
  const mobileDimensions = await mobile.evaluate(() => ({ viewport: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  assert.ok(mobileDimensions.scroll <= mobileDimensions.viewport, `mobile horizontal overflow: ${mobileDimensions.scroll} > ${mobileDimensions.viewport}`);
  await mobile.screenshot({ path: path.join(output, "mobile-office.png"), fullPage: true });
  await mobile.getByRole("button", { name: "فتح قائمة العرض", exact: true }).click();
  await mobile.getByTestId("demo-language-mobile").selectOption("EN");
  await mobile.locator(".demo-sidebar nav").getByRole("button", { name: "Financial Forecasting", exact: true }).click();
  await mobile.getByTestId("forecast-results").waitFor();
  await mobile.locator(".demo-sidebar").waitFor({ state: "hidden" });
  assert.equal(await mobile.locator(".demo-app").getAttribute("dir"), "ltr");
  const englishMobile = await mobile.evaluate(() => ({ viewport: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  assert.ok(englishMobile.scroll <= englishMobile.viewport, "English mobile layout overflows");
  await mobile.evaluate(() => window.scrollTo(0, 0));
  await mobile.screenshot({ path: path.join(output, "mobile-forecast-en.png"), fullPage: true });
  await mobileContext.close();

  await verifyLocalizedModuleLayout({ width: 1440, height: 1000 }, "desktop");
  await verifyLocalizedModuleLayout({ width: 390, height: 844 }, "mobile");
  assert.deepEqual(externalRequests, [], `demo contacted external origins: ${externalRequests.join(", ")}`);
  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(`Demo E2E passed. Screenshots: ${output}`);
} finally {
  await browser.close();
}
