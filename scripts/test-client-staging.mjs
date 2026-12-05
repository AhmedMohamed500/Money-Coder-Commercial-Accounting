import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { resolvePostgresBinaries } from "local-postgres/core";
import { start } from "local-postgres/tmp";
import { chromium } from "playwright-core";
import { runPilotBrowser } from "./test-pilot-browser.mjs";
import { runCommercialPilotBrowser } from "./test-commercial-pilot-browser.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const working = path.join(root, ".cache");
const syntheticDomain = "client-acceptance.test";
const smtpUser = "local-acceptance";
const smtpPassword = randomBytes(24).toString("base64url");
const readinessToken = randomBytes(32).toString("base64url");
const originalPassword = "OnlySynthetic123";
const pilotTest = process.env.CLIENT_STAGING_TEST_PILOT === "1";
const developmentUploadTest = process.env.CLIENT_STAGING_USE_DEV_UPLOAD === "1";
const newPassword = "RecoveredSynthetic321";
const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
const postgres = { version: "17", strategy: "prefer-download", cacheDir: process.env.CLIENT_STAGING_PG_CACHE ?? path.join(working, "local-postgres") };
const postgresOptions = process.platform === "win32" ? "-c unix_socket_directories=" : undefined;
const hostEnvironment = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(?:PATH|PATHEXT|SYSTEMROOT|WINDIR|SYSTEMDRIVE|COMSPEC|USERPROFILE|HOME|TEMP|TMP|TMPDIR)$/i.test(name)));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const mail = [];

async function exists(file) {
  return stat(file).then(() => true, error => { if (error.code === "ENOENT") return false; throw error; });
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server.address().port;
}

async function close(server) {
  await new Promise(resolve => server.close(resolve));
}

function smtpFixture(socket) {
  let remaining = "";
  let body = null;
  let recipient = "";
  let authenticated = false;
  const reply = line => socket.write(line + "\r\n");
  socket.setEncoding("utf8");
  socket.setTimeout(12_000, () => socket.destroy());
  socket.on("error", () => socket.destroy());
  reply("220 localhost synthetic SMTP fixture");
  socket.on("data", chunk => {
    remaining += chunk;
    if (remaining.length > 64_000) { socket.destroy(); return; }
    while (remaining.includes("\r\n")) {
      const index = remaining.indexOf("\r\n");
      const line = remaining.slice(0, index);
      remaining = remaining.slice(index + 2);
      if (body !== null) {
        if (line === ".") { mail.push({ recipient, message: body }); body = null; reply("250 queued locally"); }
        else body += (line.startsWith("..") ? line.slice(1) : line) + "\r\n";
      } else if (/^(EHLO|HELO) /i.test(line)) reply("250-localhost\r\n250 AUTH PLAIN");
      else if (/^AUTH PLAIN /i.test(line)) {
        authenticated = Buffer.from(line.slice(11), "base64").toString() === "\0" + smtpUser + "\0" + smtpPassword;
        reply(authenticated ? "235 authenticated" : "535 rejected");
      } else if (/^MAIL FROM:/i.test(line) && authenticated) reply("250 sender accepted");
      else if (/^RCPT TO:/i.test(line) && authenticated) {
        const address = line.match(/<([a-z0-9-]+@client-acceptance\.test)>/i)?.[1];
        recipient = address ?? "";
        reply(address ? "250 recipient accepted" : "550 synthetic recipients only");
      } else if (line === "DATA" && recipient) { body = ""; reply("354 end with a dot"); }
      else if (line === "QUIT") { socket.end("221 bye\r\n"); }
      else reply("503 unsupported fixture command");
    }
  });
}

function run(tool, args, env) {
  const result = spawnSync(process.execPath, [tool, ...args], { cwd: root, env, stdio: "inherit" });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, "Local test command failed");
}

async function startApp(databaseUrl, smtpPort, appOrigin, documentFixture) {
  const listener = createServer();
  const port = await listen(listener);
  await close(listener);
  const base = "http://127.0.0.1:" + port;
  const publicOrigin = appOrigin ?? base.replace("http:", "https:");
  const child = spawn(process.execPath, [next, ...(documentFixture ? ["dev", "--webpack"] : ["start"]), "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: root, windowsHide: true, stdio: "ignore", env: {
      ...hostEnvironment, NODE_ENV: documentFixture ? "development" : "production", NEXT_TELEMETRY_DISABLED: "1", DEMO_ONLY_DEPLOYMENT: "0",
      REAL_CLIENT_PILOT: pilotTest ? "1" : "0", PILOT_SYNTHETIC_IMPORT: pilotTest ? "1" : "0",
      ...(documentFixture ? { AUTH_SECRET: randomBytes(32).toString("base64url"),
        PRIVATE_STORAGE_PROVIDER: "local-dev", PRIVATE_STORAGE_PATH: documentFixture } : {}),
      DATABASE_URL: databaseUrl, APP_URL: publicOrigin, RATE_LIMIT_BACKEND: "postgresql", READINESS_TOKEN: readinessToken,
      SMTP_HOST: "127.0.0.1", SMTP_PORT: String(smtpPort), SMTP_USER: smtpUser, SMTP_PASSWORD: smtpPassword,
      EMAIL_FROM: "fixture@" + syntheticDomain,
    },
  });
  const exited = new Promise(resolve => child.once("exit", resolve));
  const stop = async () => { if (child.exitCode === null) child.kill(); await exited; };
  const deadline = Date.now() + (documentFixture ? 90_000 : 30_000);
  while (Date.now() < deadline && child.exitCode === null) {
    const ready = await fetch(base + "/api/health", { signal: AbortSignal.timeout(3_000) }).catch(() => null);
    if (ready?.status === 200) return { base, publicOrigin, stop };
    await sleep(200);
  }
  await stop();
  throw new Error("The isolated production-mode server did not start");
}

function localEmailLink(recipient, expectedPath, app) {
  const received = mail.filter(item => item.recipient === recipient).at(-1);
  assert.ok(received, "SMTP delivery was not captured");
  const decoded = received.message.replace(/=\r?\n/g, "").replace(/=3D/g, "=");
  const href = [...decoded.matchAll(/https:\/\/[^\s<>"']+/g)].map(match => new URL(match[0])).find(url => url.pathname === expectedPath);
  assert.ok(href && href.origin === app.publicOrigin && /^[A-Za-z0-9_-]{43}$/.test(href.searchParams.get("token") ?? ""), "Invalid test email link");
  return app.base + href.pathname + href.search;
}

async function fill(page, values) {
  for (const [name, value] of Object.entries(values)) await page.locator('input[name="' + name + '"]').fill(value);
}

async function submit(page, button, url, method, status) {
  const completed = page.waitForResponse(response => new URL(response.url()).pathname === url && response.request().method() === method);
  await page.getByRole("button", { name: button, exact: true }).click();
  assert.equal((await completed).status(), status, method + " " + url);
}

async function register(page, app, email, type, name) {
  await page.goto(app.base + "/auth/register");
  await fill(page, { displayName: name, legalName: name, email, password: originalPassword });
  await page.locator('select[name="organizationType"]').selectOption(type);
  await submit(page, "إنشاء الحساب", "/api/auth/register", "POST", 202);
  if (type === "COMMERCIAL_COMPANY") {
    const initialLink = localEmailLink(email, "/api/auth/verify", app);
    await page.goto(app.base + "/auth/resend-verification");
    await fill(page, { email });
    await submit(page, "إرسال رابط تأكيد جديد", "/api/auth/resend-verification", "POST", 200);
    assert.notEqual(localEmailLink(email, "/api/auth/verify", app), initialLink);
    const invalid = await page.request.get(initialLink, { maxRedirects: 0 });
    assert.equal(invalid.headers().location, "/auth/verified?status=invalid");
  }
  await page.goto(localEmailLink(email, "/api/auth/verify", app));
  await page.getByRole("heading", { name: "تم تأكيد البريد" }).waitFor();
}

async function login(page, email, password = originalPassword) {
  await fill(page, { email, password });
  await submit(page, "تسجيل الدخول", "/api/auth/login", "POST", 200);
  await page.waitForURL(url => url.pathname === "/dashboard");
}

async function companyOnboarding(page, companyId) {
  const api = "/api/organizations/" + companyId;
  await fill(page, { businessActivity: "Synthetic bookkeeping" });
  await submit(page, "حفظ هذه الخطوة", api, "PATCH", 200);
  await page.getByRole("button", { name: /القانونية والضريبية/ }).click();
  await fill(page, { commercialRegisterNo: "STAGE-001", taxRegistrationNo: "STAGE-002" });
  await submit(page, "حفظ هذه الخطوة", api, "PATCH", 200);
  await page.getByRole("button", { name: /العنوان والتواصل/ }).click();
  await fill(page, { addressLine: "Synthetic address", responsiblePerson: "Synthetic owner" });
  await submit(page, "حفظ هذه الخطوة", api, "PATCH", 200);
  await page.getByRole("button", { name: /الإعداد المحاسبي/ }).click();
  await fill(page, { fiscalYearName: "Synthetic FY", fiscalYearStartsAt: "2026-01-01", fiscalYearEndsAt: "2026-12-31" });
  await submit(page, "حفظ هذه الخطوة", api, "PATCH", 200);
  await page.getByRole("button", { name: /الحسابات البنكية/ }).click();
  await fill(page, { bankName: "Synthetic bank", accountName: "Synthetic account", accountNumber: "STAGING-ONLY-001" });
  await submit(page, "إضافة الحساب", api + "/bank-accounts", "POST", 201);
  await page.getByRole("button", { name: /المراجعة والمستندات/ }).click();
  await submit(page, "اعتماد الملف", api, "PATCH", 200);
  await page.getByText(/رفع المستندات غير متاح حاليًا/).waitFor();
  assert.equal(await page.locator('input[type="file"]').count(), 0);
  const blocked = await page.request.post(new URL(api + "/documents/uploads", page.url()).href, { data: {} });
  assert.equal(blocked.status(), 503, "Production-mode upload must fail closed");
}

for (const file of [".env", ".env.local", ".env.production", ".env.production.local", ".vercel"]) {
  assert.ok(!(await exists(path.join(root, file))), "Run from an isolated source with no " + file);
}
assert.ok(await exists(path.join(root, ".next", "BUILD_ID")), "Build the normal application first");
await mkdir(working, { recursive: true });
const fixture = await mkdtemp(path.join(working, "client-acceptance-"));
const smtp = createServer(smtpFixture);
const smtpPort = await listen(smtp);
const servers = [];
let source;
let restore;
let database;
let browser;
let pilotResult;
try {
  source = await start({ dataDir: path.join(fixture, "source"), host: "127.0.0.1", timeout: 0, prewarm: false, postgres, postgresOptions });
  assert.equal(new URL(source.dsn).hostname, "127.0.0.1");
  run(path.join(root, "node_modules", "prisma", "build", "index.js"), ["migrate", "deploy"], { ...hostEnvironment, DATABASE_URL: source.dsn });
  database = new PrismaClient({ datasourceUrl: source.dsn });
  await database.$executeRawUnsafe("CREATE TABLE money_coder_rate_limit (bucket_key text PRIMARY KEY, hits integer NOT NULL CHECK (hits > 0), expires_at timestamptz NOT NULL)");
  await database.$executeRawUnsafe("CREATE INDEX money_coder_rate_limit_expiry ON money_coder_rate_limit (expires_at)");
  const app = await startApp(source.dsn, smtpPort);
  servers.push(app);
  const second = await startApp(source.dsn, smtpPort, app.publicOrigin);
  servers.push(second);

  const executablePath = [process.env.EDGE_PATH, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].filter(Boolean).find(existsSync);
  browser = await chromium.launch({ executablePath, headless: true });
  const company = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const office = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const staff = await (await browser.newContext()).newPage();
  const companyEmail = "company@" + syntheticDomain;
  const officeEmail = "office@" + syntheticDomain;
  const staffEmail = "staff@" + syntheticDomain;

  await register(company, app, companyEmail, "COMMERCIAL_COMPANY", "Synthetic company");
  await company.goto(app.base + "/auth/login");
  await login(company, companyEmail);
  await company.getByRole("link", { name: /فتح لوحة الكيان/ }).click();
  await company.waitForURL("**/company/*");
  const companyId = new URL(company.url()).pathname.split("/").at(-1);
  await companyOnboarding(company, companyId);
  assert.equal((await database.organization.findUniqueOrThrow({ where: { id: companyId } })).onboardingStatus, "COMPLETE");
  console.log("PASS: SMTP signup and resend, owner login, six onboarding steps, bank profile and fail-closed uploads");

  await register(office, app, officeEmail, "ACCOUNTING_OFFICE", "Synthetic office");
  console.log("PASS: office registration and email verification");
  await office.goto(app.base + "/auth/login");
  await login(office, officeEmail);
  await office.getByRole("link", { name: /فتح لوحة الكيان/ }).click();
  await office.waitForURL("**/office/*");
  const officeId = new URL(office.url()).pathname.split("/").at(-1);
  await fill(office, { responsiblePerson: "Synthetic office owner", addressLine: "Synthetic office address", phone: "01000000000" });
  await submit(office, "حفظ واعتماد الملف", "/api/organizations/" + officeId, "PATCH", 200);
  console.log("PASS: office profile saved");
  await register(staff, app, staffEmail, "COMMERCIAL_COMPANY", "Synthetic unrelated company");
  await fill(office, { email: staffEmail });
  await submit(office, "إنشاء الدعوة", "/api/organizations/" + officeId + "/invitations", "POST", 201);
  await staff.goto(localEmailLink(staffEmail, "/api/invitations/accept", app));
  assert.equal(new URL(staff.url()).pathname, "/auth/login");
  assert.equal(new URL(staff.url()).origin, app.base, "Signed-out invitation must stay on the browser origin");
  await login(staff, staffEmail);
  await staff.getByRole("status").filter({ hasText: "تم قبول الدعوة" }).waitFor();
  assert.equal(new URL(staff.url()).origin, app.base, "Accepted invitation must retain the session host");
  console.log("PASS: staff registration and invitation");

  await fill(office, { companyOrganizationId: companyId });
  const requested = office.waitForResponse(response => new URL(response.url()).pathname === "/api/offices/" + officeId + "/engagements" && response.request().method() === "POST");
  await office.getByRole("button", { name: "إرسال طلب تفويض", exact: true }).click();
  const engagementResponse = await requested;
  assert.equal(engagementResponse.status(), 201);
  const engagement = await engagementResponse.json();
  const engagementPath = "/api/engagements/" + engagement.id;
  await company.reload();
  await company.getByRole("button", { name: /المراجعة والمستندات/ }).click();
  await submit(company, "قبول", engagementPath, "PATCH", 200);
  await office.reload();
  await office.locator('select[name="membershipId"]').selectOption({ label: "Synthetic unrelated company — OFFICE_ACCOUNTANT" });
  await submit(office, "تعيين للتعامل مع الشركة", engagementPath + "/staff", "POST", 201);
  const query = "/api/organizations/" + companyId;
  const authorized = await staff.evaluate(async resource => {
    const response = await fetch(resource);
    return { status: response.status, hasBankAccounts: Object.hasOwn(await response.json(), "bankAccounts") };
  }, query);
  assert.equal(authorized.status, 200, "Assigned staff browser must access the delegated company");
  assert.equal(authorized.hasBankAccounts, false);
  await staff.goto(app.base + "/company/" + companyId);
  await staff.getByRole("button", { name: /الحسابات البنكية/ }).click();
  await staff.getByText("عرض الحسابات البنكية يتطلب صلاحية مستقلة.").waitFor();
  console.log("PASS: company delegation and restricted banking access");
  if (pilotTest) {
    if (developmentUploadTest) {
      const documentApp = await startApp(source.dsn, smtpPort, app.publicOrigin, path.join(fixture, "private-files"));
      servers.push(documentApp);
      pilotResult = await runPilotBrowser({ app, documentApp, company, office, staff, companyId, engagementPath, database,
        output: path.join(root, "artifacts", "real-client-pilot-v1") });
    } else {
      const scope = await company.request.patch(app.base + engagementPath, { timeout: 15_000,
        data: { action: "PILOT_SCOPE", permissions: ["accounting:view", "accounting:review"] } });
      assert.equal(scope.status(), 200, "Owner grants the Pilot review scope");
      const member = await database.organizationMembership.findFirstOrThrow({ where: { organizationId: officeId, user: { email: staffEmail }, status: "ACTIVE" }, select: { id: true } });
      const assignment = await office.request.post(app.base + engagementPath + "/staff", { timeout: 15_000,
        data: { mode: "ADD_ACCOUNTING", membershipId: member.id, permissions: ["accounting:view", "accounting:review"] } });
      assert.equal(assignment.status(), 201, "Office assigns commercial review to its accountant");
      console.log("PASS: owner grants scoped review and office assigns its accountant");
      const setup = await company.request.post(app.base + query + "/accounting", { data: { action: "setup", name: "Synthetic 2026", start: "2026-01-01", end: "2026-12-31" } });
      assert.equal(setup.status(), 200, "Persistent ledger fixture setup");
      const actor = await database.user.findUniqueOrThrow({ where: { email: companyEmail }, select: { id: true } });
      const storageKey = `organizations/${companyId}/${randomUUID()}`;
      const bytes = Buffer.from("%PDF-1.7\nSynthetic recovery fixture\n%%EOF\n");
      const file = path.join(fixture, "private-files", storageKey);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, bytes, { flag: "wx" });
      const asset = await database.fileAsset.create({ data: { organizationId: companyId, uploadedById: actor.id, kind: "OTHER", originalName: "synthetic-recovery.pdf", storageKey,
        storageProvider: "local-dev", mimeType: "application/pdf", sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") } });
      const document = await database.companyDocument.create({ data: { organizationId: companyId, fileAssetId: asset.id, title: "Synthetic recovery evidence", category: "OTHER" } });
      pilotResult = { documentId: document.id };
      console.log("PASS: Pilot ledger and isolated private-file recovery fixture prepared with live uploads still gated");
    }
    pilotResult.commercial = await runCommercialPilotBrowser({ app, company, staff, companyId, officeId,
      output: process.env.CLIENT_COMMERCIAL_ARTIFACTS ?? path.join(root, "artifacts", "commercial-v41") });
  }
  await submit(company, "إلغاء التفويض", engagementPath, "PATCH", 200);
  assert.equal(await staff.evaluate(async resource => (await fetch(resource)).status, query), 403);
  if (pilotResult) {
    assert.equal((await staff.request.get(app.base + query + "/accounting")).status(), 404);
    assert.equal((await staff.request.get(app.base + query + "/commercial")).status(), 404);
    if (pilotResult.documentUrl) assert.equal((await staff.request.get(pilotResult.documentUrl)).status(), 404);
  }
  console.log("PASS: mobile office onboarding, SMTP invitation through login, delegation, bank isolation and revocation");

  const recovery = await browser.newPage();
  await recovery.goto(app.base + "/auth/forgot-password");
  await fill(recovery, { email: companyEmail });
  await submit(recovery, "إرسال رابط الاستعادة", "/api/auth/forgot", "POST", 200);
  const reset = localEmailLink(companyEmail, "/auth/reset-password", app);
  await recovery.goto(reset);
  await fill(recovery, { password: newPassword });
  await submit(recovery, "تحديث كلمة المرور", "/api/auth/reset", "POST", 200);
  const replay = await recovery.request.post(app.base + "/api/auth/reset", { data: { token: new URL(reset).searchParams.get("token"), password: newPassword } });
  assert.equal(replay.status(), 400);
  assert.equal(await company.evaluate(async resource => (await fetch(resource)).status, query), 403);
  assert.equal((await recovery.request.post(app.base + "/api/auth/login", { data: { email: companyEmail, password: originalPassword } })).status(), 401);
  await recovery.goto(app.base + "/auth/login");
  await login(recovery, companyEmail, newPassword);
  console.log("PASS: SMTP password recovery, one-time link, previous session revocation and new login");

  const limited = await Promise.all(Array.from({ length: 6 }, (_, i) => fetch((i % 2 ? second.base : app.base) + "/api/auth/forgot", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "absent@" + syntheticDomain }),
  })));
  assert.deepEqual(limited.map(r => r.status).sort(), [200, 200, 200, 200, 429, 429]);
  assert.ok(limited.filter(r => r.status === 429).every(r => Number(r.headers.get("retry-after")) > 0));
  assert.equal((await fetch(app.base + "/api/health/readiness")).status, 404);
  const protectedHealth = await fetch(app.base + "/api/health/readiness", { headers: { authorization: "Bearer " + readinessToken } });
  assert.equal(protectedHealth.status, 503);
  assert.deepEqual(await protectedHealth.json(), { status: "degraded", database: "connected", email: "configured", privateStorage: "misconfigured", rateLimit: "connected", documents: "blocked" });
  console.log("PASS: rate limit shared by two instances, private readiness and storage failure status");

  await database.$executeRaw`ALTER TABLE money_coder_rate_limit RENAME TO acceptance_rate_limit_offline`;
  try {
    for (const endpoint of [app, second]) {
      const blockedLogin = await fetch(endpoint.base + "/api/auth/login", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: companyEmail, password: newPassword }),
      });
      assert.equal(blockedLogin.status, 503);
      assert.equal(blockedLogin.headers.get("retry-after"), "60");
      assert.equal(blockedLogin.headers.has("set-cookie"), false);
      const readiness = await fetch(endpoint.base + "/api/health/readiness", { headers: { authorization: "Bearer " + readinessToken } });
      assert.equal(readiness.status, 503);
      assert.equal((await readiness.json()).rateLimit, "unavailable");
      assert.equal((await fetch(endpoint.base + "/api/health")).status, 200);
    }
  } finally {
    await database.$executeRaw`ALTER TABLE acceptance_rate_limit_offline RENAME TO money_coder_rate_limit`;
  }
  const recoveredReadiness = await fetch(second.base + "/api/health/readiness", { headers: { authorization: "Bearer " + readinessToken } });
  assert.equal((await recoveredReadiness.json()).rateLimit, "connected");
  console.log("PASS: both instances failed closed during rate-limit table loss and readiness recovered");

  for (const server of servers) await server.stop();
  servers.length = 0;
  await database.$disconnect();
  database = undefined;
  const sourceData = path.join(source.dataDir, "data");
  const binaries = await resolvePostgresBinaries(postgres);
  const pgCtl = path.join(path.dirname(binaries.postgres), process.platform === "win32" ? "pg_ctl.exe" : "pg_ctl");
  const stopped = spawnSync(pgCtl, ["stop", "-D", sourceData, "-m", "fast", "-w", "-t", "20"], { env: hostEnvironment, stdio: "inherit", timeout: 25_000, windowsHide: true });
  if (stopped.error) throw stopped.error;
  assert.equal(stopped.status, 0, "Backup requires a clean fixture cluster shutdown");
  assert.ok(!(await exists(path.join(sourceData, "postmaster.pid"))), "Backup requires a stopped fixture cluster");
  const backup = path.join(fixture, "backup");
  const restoredPath = path.join(fixture, "restore");
  await cp(source.dataDir, backup, { recursive: true });
  await cp(backup, restoredPath, { recursive: true });
  const restoredFiles = path.join(fixture, "restore-files");
  if (pilotResult) {
    const backupFiles = path.join(fixture, "backup-files");
    await cp(path.join(fixture, "private-files"), backupFiles, { recursive: true });
    await cp(backupFiles, restoredFiles, { recursive: true });
  }
  source = undefined;
  restore = await start({ dataDir: restoredPath, host: "127.0.0.1", timeout: 0, prewarm: false, postgres, postgresOptions });
  assert.equal(new URL(restore.dsn).hostname, "127.0.0.1");
  database = new PrismaClient({ datasourceUrl: restore.dsn });
  assert.equal(await database.user.count(), 3);
  assert.equal(await database.organization.count(), 3);
  assert.equal(await database.companyBankAccount.count({ where: { organizationId: companyId } }), 1);
  assert.equal(await database.officeCompanyEngagement.count({ where: { companyOrganizationId: companyId, status: "REVOKED" } }), 1);
  if (pilotResult) {
    if (pilotResult.journalId) assert.equal(await database.pilotJournal.count({ where: { id: pilotResult.journalId, organizationId: companyId, status: "POSTED" } }), 1);
    assert.equal(await database.companyDocument.count({ where: { id: pilotResult.documentId, organizationId: companyId } }), 1);
    assert.equal(await database.pilotCommercialDocument.count({ where: { id: pilotResult.commercial.sale, organizationId: companyId, journal: { status: "POSTED" } } }), 1);
    const restoredDoc = await database.companyDocument.findFirstOrThrow({ where: { id: pilotResult.documentId, organizationId: companyId }, include: { fileAsset: true } });
    assert.equal(restoredDoc.fileAsset.organizationId, companyId);
    const file = path.resolve(restoredFiles, restoredDoc.fileAsset.storageKey);
    assert.ok(file.startsWith(restoredFiles + path.sep));
    const bytes = await readFile(file);
    assert.equal(bytes.length, restoredDoc.fileAsset.sizeBytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), restoredDoc.fileAsset.sha256);
    console.log("PASS: combined database and private-file restore with matching tenant, byte count and SHA-256");
  }
  const restoredApp = await startApp(restore.dsn, smtpPort);
  servers.push(restoredApp);
  const restored = await fetch(restoredApp.base + "/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: companyEmail, password: newPassword }),
  });
  assert.equal(restored.status, 200);
  console.log("PASS: cold backup restored to a different PostgreSQL cluster and authenticated the recovered account");
} catch (error) {
  console.error(error);
  throw error;
} finally {
  await browser?.close();
  for (const server of servers) await server.stop();
  await database?.$disconnect();
  await restore?.stop({ force: true });
  await source?.stop({ force: true });
  await close(smtp);
  await rm(fixture, { recursive: true, force: true, maxRetries: 3 });
}
