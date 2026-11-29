import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const candidates = [process.env.EDGE_PATH, "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"].filter(Boolean);
const executablePath = candidates.find(existsSync);
if (!executablePath) throw new Error("Microsoft Edge not found. Set EDGE_PATH to a Chromium executable.");

const baseUrl = process.env.VISUAL_BASE_URL ?? "http://localhost:3000";
const output = process.env.VISUAL_OUTPUT ?? path.join(process.cwd(), "artifacts", "final-landing-visual-qa");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });

try {
  for (const viewport of [
    { name: "mobile", width: 390, height: 844 },
    { name: "tablet", width: 768, height: 900 },
    { name: "laptop", width: 1280, height: 900 },
    { name: "desktop", width: 1440, height: 1000 },
    { name: "wide", width: 1920, height: 1080 },
  ]) {
    const page = await browser.newPage({ viewport });
    const browserErrors = [];
    page.on("pageerror", error => browserErrors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error") {
        const location = message.location();
        browserErrors.push(`${message.text()}${location.url ? ` — ${location.url}` : ""}`);
      }
    });
    await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.locator(".mcf-hero").waitFor({ state: "visible" });
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight * .75) {
        window.scrollTo({ top: y, behavior: "instant" });
        await new Promise(resolve => setTimeout(resolve, 60));
      }
      await Promise.race([
        Promise.all([...document.images].map(image => image.complete ? Promise.resolve() : new Promise(resolve => {
          image.addEventListener("load", resolve, { once: true });
          image.addEventListener("error", resolve, { once: true });
        }))),
        new Promise(resolve => setTimeout(resolve, 3000)),
      ]);
      window.scrollTo({ top: 0, behavior: "instant" });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(output, `${viewport.name}-hero.png`), fullPage: false });
    await page.addStyleTag({ content: ".mcf-header{position:absolute!important;width:100%!important}" });
    await page.screenshot({ path: path.join(output, `${viewport.name}-full.png`), fullPage: true });
    const metrics = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      dir: document.documentElement.dir,
      ctas: [...document.querySelectorAll("a.mcf-button")].map(element => ({ text: element.textContent?.trim(), href: element.getAttribute("href") })),
      deadAnchors: [...document.querySelectorAll('a[href^="#"]')].map(link => link.hash).filter(hash => !hash || !document.getElementById(hash.slice(1))),
      readinessLabels: [...document.querySelectorAll(".mcf-feature-rail small, .mce-step-copy em")].map(element => element.textContent?.trim()),
      approvedBlocks: {
        financialTwin: Boolean(document.querySelector("#financial-twin .mce-dashboard-frame")),
        documentJourney: Boolean(document.querySelector("#workflow .mce-journey-panel")),
        mobileReporting: Boolean(document.querySelector("#mobile-reporting .mce-phone")),
        security: Boolean(document.querySelector("#security .mce-security-grid")),
        startPaths: Boolean(document.querySelector("#plans .mce-plan-grid")),
        faq: Boolean(document.querySelector("#faq .mce-faq-list")),
        sectorExamples: Boolean(document.querySelector(".mcf-sector-examples")),
        officeScenario: Boolean(document.querySelector(".mcf-scenario")),
        restaurants: [...document.querySelectorAll(".mcf-industry-grid strong")].some(element => element.textContent?.includes("المطاعم والكافيهات")),
        help: Boolean(document.querySelector('.mcf-footer a[href="/auth/forgot-password"]')),
      },
    }));
    if (metrics.scrollWidth > metrics.viewport) throw new Error(`${viewport.name} has horizontal overflow: ${metrics.scrollWidth}px > ${metrics.viewport}px`);
    if (metrics.dir !== "rtl") throw new Error(`${viewport.name} is not rendered in RTL mode`);
    if (metrics.ctas.some(cta => !cta.text || !cta.href)) throw new Error(`${viewport.name} has a blank or unlinked CTA`);
    if (metrics.deadAnchors.length) throw new Error(`${viewport.name} has unresolved anchor links: ${metrics.deadAnchors.join(", ")}`);
    if (!["ضمن مساحة العمل", "عرض تجريبي", "بانتظار اعتماد التخزين"].every(label => metrics.readinessLabels.includes(label))) throw new Error(`${viewport.name} does not distinguish workspaces, synthetic demos and the storage gate`);
    if (Object.values(metrics.approvedBlocks).some(value => !value)) throw new Error(`${viewport.name} is missing an approved design block`);
    if (browserErrors.length) throw new Error(`${viewport.name} browser errors: ${browserErrors.join(" | ")}`);
    console.log(`${viewport.name}: ${metrics.viewport}px, no horizontal overflow, RTL confirmed.`);
    await page.close();
  }

  const reviewPage = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await reviewPage.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await reviewPage.locator(".mcf-hero").waitFor({ state: "visible" });
  for (const section of ["financial-twin", "offices", "workflow", "mobile-reporting", "industries", "roles", "security", "plans", "faq"]) {
    await reviewPage.locator(`#${section}`).screenshot({ path: path.join(output, `review-${section}.png`) });
  }
  await reviewPage.locator(".mcf-final").screenshot({ path: path.join(output, "review-final-cta.png") });
  await reviewPage.locator(".mcf-benefits").screenshot({ path: path.join(output, "review-benefits-and-use-cases.png") });
  await reviewPage.close();

  const interactionPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await interactionPage.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await interactionPage.locator(".mcf-hero").waitFor({ state: "visible" });
  const destinationPaths = await interactionPage.locator('a[href^="/"]').evaluateAll(links => [...new Set(links.map(link => link.pathname))].sort());
  for (const destination of destinationPaths) {
    const response = await interactionPage.request.get(new URL(destination, baseUrl).href, { maxRedirects: 0 });
    if (response.status() !== 200) throw new Error(`Landing link ${destination} returned ${response.status()}`);
  }
  for (const destination of ["/auth/forgot-password", "/auth/resend-verification", "/auth/reset-password", "/auth/verified"]) {
    const response = await interactionPage.goto(`${baseUrl}${destination}`, { waitUntil: "domcontentloaded" });
    if (response?.status() !== 200) throw new Error(`${destination} returned ${response?.status()}`);
    if (!await interactionPage.getByRole("heading", { level: 1 }).isVisible()) throw new Error(`${destination} has no visible page heading`);
    const overflow = await interactionPage.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (overflow) throw new Error(`${destination} overflows at the mobile viewport`);
  }
  await interactionPage.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
  await interactionPage.locator(".mcf-hero").waitFor({ state: "visible" });
  const canonical = "https://money-coder-commercial-accounting.vercel.app/";
  if (new URL(await interactionPage.locator('link[rel="canonical"]').getAttribute("href")).href !== canonical) throw new Error("Canonical URL is incorrect");
  if (new URL(await interactionPage.locator('meta[property="og:url"]').getAttribute("content")).href !== canonical) throw new Error("Open Graph URL is incorrect");
  if (await interactionPage.locator('meta[property="og:image"]').getAttribute("content") !== `${canonical}landing/financial-twin-hero-devices-v1.png`) throw new Error("Open Graph image is not absolute");
  if (await interactionPage.locator('.mcf-hero-actions a[href="/auth/register"]').count() !== 1 ||
      await interactionPage.locator('.mcf-hero-actions a[href="/demo"]').count() !== 1) throw new Error("Workspace and demo routes must have distinct CTAs");
  if (await interactionPage.locator(".mcf-hero-actions .mcf-button-gold").evaluate(element => getComputedStyle(element).color) !== "rgb(16, 40, 58)") throw new Error("The gold CTA must keep its dark text");
  if (await interactionPage.locator(".mcf-benefits blockquote").count()) throw new Error("Use cases must not be presented as customer quotes");
  await interactionPage.keyboard.press("Tab");
  if (!await interactionPage.locator(".mcf-skip-link").evaluate(element => document.activeElement === element)) throw new Error("Skip link is not the first keyboard stop");
  await interactionPage.keyboard.press("Enter");
  if (!await interactionPage.locator("#main-content").evaluate(element => document.activeElement === element)) throw new Error("Skip link did not focus the main content");
  await interactionPage.locator(".mcf-menu summary").click();
  if (!await interactionPage.locator('.mcf-menu a[href="#offices"]').isVisible()) throw new Error("Mobile navigation did not open accessibly");
  await interactionPage.keyboard.press("Escape");
  if (await interactionPage.locator(".mcf-menu").getAttribute("open") !== null) throw new Error("Escape did not close the mobile navigation");
  await interactionPage.locator(".mcf-menu summary").click();
  await interactionPage.locator('.mcf-menu a[href="#offices"]').click();
  await interactionPage.waitForFunction(() => window.location.hash === "#offices");
  if (await interactionPage.locator(".mcf-menu").getAttribute("open") !== null) throw new Error("Mobile navigation stayed open after selecting a section");
  await interactionPage.getByRole("tab", { name: "عدة شركات" }).press("Home");
  const singleCompanyTab = interactionPage.getByRole("tab", { name: "شركة واحدة" });
  if (await singleCompanyTab.getAttribute("aria-selected") !== "true") throw new Error("Accounting-office workflow tabs did not update");
  if (!await interactionPage.getByRole("tabpanel", { name: "شركة واحدة" }).getByText("عرض مستندات الشركة", { exact: true }).isVisible()) throw new Error("Office panel is not labelled by its active tab");
  for (const section of ["financial-twin", "offices", "mobile-reporting"]) {
    for (const tab of await interactionPage.locator(`#${section}`).getByRole("tab").all()) {
      await tab.click();
      if (await tab.getAttribute("aria-selected") !== "true") throw new Error(`${section} tab did not update`);
    }
  }
  for (const selector of ["[data-journey-step]", "button[data-industry]"]) {
    for (const button of await interactionPage.locator(selector).all()) {
      await button.click();
      await interactionPage.locator(`${selector}[aria-pressed="true"]`).and(button).waitFor();
      if (selector === "[data-journey-step]") {
        const title = await button.locator("strong").textContent();
        await interactionPage.locator(".mce-journey-panel").getByRole("heading", { name: title, exact: true }).waitFor();
      }
    }
  }
  for (const answer of await interactionPage.locator("#faq details").all()) {
    const wasOpen = await answer.getAttribute("open") !== null;
    await answer.locator("summary").click();
    if ((await answer.getAttribute("open") !== null) === wasOpen) throw new Error("FAQ did not toggle");
  }
  const registerResponse = await interactionPage.goto(`${baseUrl}/auth/register`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  if (registerResponse?.status() !== 200) throw new Error(`Registration CTA route returned ${registerResponse?.status()}`);
  const registrationRole = interactionPage.getByLabel("نوع الحساب");
  await registrationRole.selectOption("ACCOUNTING_OFFICE");
  if (await registrationRole.inputValue() !== "ACCOUNTING_OFFICE" ||
      (await interactionPage.getByLabel("الاسم القانوني للكيان").getAttribute("required")) === null) throw new Error("Office signup does not validate the required entity name");
  const loginResponse = await interactionPage.goto(`${baseUrl}/auth/login`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  if (loginResponse?.status() !== 200) throw new Error(`Login route returned ${loginResponse?.status()}`);
  let showLoginError;
  const allowResponse = new Promise(resolve => { showLoginError = resolve; });
  await interactionPage.route("**/api/auth/login", async route => {
    await allowResponse;
    await route.fulfill({ status: 401, json: { error: "بيانات الدخول غير صحيحة" } });
  });
  await interactionPage.getByLabel("البريد الإلكتروني").fill("client-test@example.invalid");
  await interactionPage.getByLabel("كلمة المرور").fill("TestOnly1234");
  await interactionPage.getByRole("button", { name: "تسجيل الدخول" }).click();
  try {
    if (!await interactionPage.getByRole("button", { name: "جارٍ التنفيذ…" }).isDisabled()) throw new Error("Login form must prevent double submission");
  } finally {
    showLoginError();
  }
  await interactionPage.getByRole("alert").filter({ hasText: "بيانات الدخول غير صحيحة" }).waitFor();
  const robots = await interactionPage.request.get(`${baseUrl}/robots.txt`);
  if (!robots.ok() || !(await robots.text()).includes("Disallow: /demo")) throw new Error("Crawler policy does not exclude the demo");
  const sitemap = await interactionPage.request.get(`${baseUrl}/sitemap.xml`);
  if (!sitemap.ok() || !(await sitemap.text()).includes(`<loc>${canonical}</loc>`)) throw new Error("Sitemap does not list the public canonical page");
  const missingPage = await interactionPage.goto(`${baseUrl}/client-acceptance-missing-page`, { waitUntil: "domcontentloaded" });
  if (missingPage?.status() !== 404 || !await interactionPage.getByRole("heading", { name: "الصفحة غير موجودة" }).isVisible()) throw new Error("Branded not-found page did not return 404");
  console.log("Keyboard navigation, product panels, account routes, metadata, crawl policy and branded 404 confirmed.");
  await interactionPage.close();
} finally {
  await browser.close();
}
