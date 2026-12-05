import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

async function succeeded(response, status, operation) {
  assert.equal(response.status(), status, operation);
  return response.json();
}

async function action(page, base, api, body, status = 200) {
  return succeeded(await page.request.post(base + api, { data: body }), status, body.action);
}

async function submit(page, button, pathname, method, expected) {
  const received = page.waitForResponse(response => new URL(response.url()).pathname === pathname && response.request().method() === method);
  await button.click();
  return succeeded(await received, expected, pathname);
}

async function uploadSyntheticDocument(creator, dev, documents) {
  const payload = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n", "ascii");
  const prepare = () => creator.request.post(dev.base + documents + "/uploads", { data: {
    title: "Synthetic invoice", kind: "OTHER", originalName: "synthetic-invoice.pdf", mimeType: "application/pdf", sizeBytes: payload.length,
  } });
  const finish = token => creator.request.post(dev.base + documents, { data: { token } });
  const ticket = await succeeded(await prepare(), 200, "Scoped upload ticket");
  const uploadUrl = new URL(ticket.upload.url, dev.base);
  assert.equal(uploadUrl.origin, dev.base);
  const upload = await creator.request.put(uploadUrl.href, { data: payload, headers: ticket.upload.headers });
  assert.equal(upload.status(), 204);
  const document = await succeeded(await finish(ticket.token), 201, "Finalize fixture");
  assert.equal((await finish(ticket.token)).status(), 409, "Repeated finalization must not create another document");
  const failed = await succeeded(await prepare(), 200, "Prepare invalid fixture");
  const badUrl = new URL(failed.upload.url, dev.base);
  assert.equal(badUrl.origin, dev.base);
  assert.equal((await creator.request.put(badUrl.href, { data: Buffer.alloc(payload.length, 65), headers: failed.upload.headers })).status(), 204);
  assert.equal((await finish(failed.token)).status(), 400, "Wrong file signature must fail finalization");
  return { document, payload };
}

export async function configurePilotOffice({ company, office, engagementPath }) {
  await company.reload();
  await company.getByLabel("نطاق المحاسبة").selectOption("review");
  await submit(company, company.getByRole("button", { name: "حفظ نطاق محاسبة المكتب" }), engagementPath, "PATCH", 200);
  await office.reload();
  await office.locator("select[name=pilotMembership]").selectOption({ label: "Synthetic unrelated company" });
  await office.getByRole("combobox", { name: "النطاق", exact: true }).selectOption("review");
  await submit(office, office.getByRole("button", { name: "تعيين صلاحيات المحاسبة" }), engagementPath + "/staff", "POST", 201);
}

export async function runPilotBrowser({ app, documentApp, company, office, staff, companyId, engagementPath, database, output }) {
  await mkdir(output, { recursive: true });
  const workspace = "/company/" + companyId + "/accounting";
  const api = "/api/organizations/" + companyId + "/accounting";
  const documents = "/api/organizations/" + companyId + "/documents";
  const viewer = await staff.context().newPage();
  const owner = await company.context().newPage();
  owner.setDefaultTimeout(30_000);
  viewer.setDefaultTimeout(30_000);
  try {
    await configurePilotOffice({ company, office, engagementPath });

    const { document, payload } = await uploadSyntheticDocument(company, documentApp, documents);
    const documentUrl = documentApp.base + "/api/documents/" + document.id;
    const downloaded = await staff.request.get(documentUrl);
    assert.equal(downloaded.status(), 200);
    assert.deepEqual(await downloaded.body(), payload);
    await action(viewer, app.base, api, { action: "documentReview", documentId: document.id, status: "REVIEWED", note: "Checked synthetic invoice" });

    await owner.goto(app.base + workspace);
    const setup = owner.locator("section.pilot-card").filter({ has: owner.getByRole("heading", { name: "تهيئة الدفتر المحاسبي", exact: true }) });
    await setup.locator("input[name=name]").fill("Pilot 2026");
    await setup.locator("input[name=start]").fill("2026-01-01");
    await setup.locator("input[name=end]").fill("2026-12-31");
    const period = await submit(owner, setup.getByRole("button", { name: "تهيئة الدفتر" }), api, "POST", 200);
    const createAccount = (code, name, type, normalSide) => action(owner, app.base, api, { action: "account", code, name, class: type, normalSide, parentId: null, postable: true });
    const cash = await createAccount("101", "Synthetic cash", "ASSET", "DEBIT");
    const sales = await createAccount("401", "Synthetic sales", "REVENUE", "CREDIT");
    await owner.reload();
    const entry = owner.locator("section.pilot-card").filter({ has: owner.getByRole("heading", { name: "قيد يومية جديد" }) });
    await entry.locator("input[name=reference]").fill("PILOT-BROWSER-01");
    await entry.locator("input[name=date]").fill("2026-01-15");
    await entry.locator("input[name=description]").fill("Synthetic invoice accounting");
    await entry.locator("select[name=document]").selectOption(document.id);
    await entry.locator(".pilot-entry-lines select").nth(0).selectOption(cash.id);
    await entry.locator(".pilot-entry-lines select").nth(1).selectOption(sales.id);
    await entry.getByLabel("مدين", { exact: true }).nth(0).fill("120.10");
    await entry.getByLabel("دائن", { exact: true }).nth(1).fill("120.10");
    const journal = await submit(owner, entry.getByRole("button", { name: "حفظ مسودة" }), api, "POST", 200);
    await owner.waitForURL(url => url.searchParams.get("journal") === journal.id);
    await submit(owner, owner.getByRole("button", { name: "إرسال للمراجعة" }), api, "POST", 200);
    assert.equal((await company.request.delete(documentUrl)).status(), 409, "Linked document must be retained");
    await viewer.goto(app.base + workspace + "?journal=" + journal.id + "&lang=en");
    await viewer.locator("input[name=note]").fill("Independent synthetic approval");
    const approved = await submit(viewer, viewer.getByRole("button", { name: "Approve", exact: true }), api, "POST", 200);
    await action(viewer, app.base, api, { action: "post", journalId: journal.id, version: approved.version }, 403);
    await owner.reload();
    const posted = await submit(owner, owner.getByRole("button", { name: "ترحيل القيد" }), api, "POST", 200);
    assert.equal(posted.status, "POSTED");
    assert.equal((await action(owner, app.base, api, { action: "post", journalId: journal.id, version: approved.version })).idempotent, true);
    const companyIdOfStaff = await database.organization.findFirstOrThrow({ where: { legalName: "Synthetic unrelated company", type: "COMMERCIAL_COMPANY" }, select: { id: true } });
    assert.equal((await company.request.get(app.base + "/api/organizations/" + companyIdOfStaff.id + "/accounting")).status(), 404);

    for (const report of ["ledger", "trial", "income", "position", "journal"]) {
      const response = await succeeded(await owner.request.get(app.base + api + "?report=" + report + "&period=" + period.id), 200, report);
      assert.equal(response.report.summary.net, "120.10");
      assert.equal(response.report.summary.assets, "120.10");
      assert.equal(response.report.summary.equity, "120.10");
      assert.equal(response.report.summary.reconciled, true);
    }
    const csv = await owner.request.get(app.base + api + "?report=journal&format=csv");
    assert.equal(csv.status(), 200);
    assert.match(csv.headers()["content-type"], /text\/csv/);
    assert.match(await csv.text(), /PILOT-BROWSER-01/);
    await owner.goto(app.base + workspace + "?report=trial");
    await owner.reload();
    await owner.getByRole("table").waitFor();
    assert.equal(await owner.locator(".pilot").getAttribute("dir"), "rtl");
    await owner.screenshot({ path: path.join(output, "desktop-trial-ar.png"), fullPage: true });
    await viewer.setViewportSize({ width: 390, height: 844 });
    await viewer.goto(app.base + workspace + "?report=income&lang=en");
    await viewer.getByRole("table").waitFor();
    assert.equal(await viewer.locator(".pilot").getAttribute("dir"), "ltr");
    assert.equal(await viewer.locator(".pilot").evaluate(element => element.scrollWidth <= element.clientWidth), true);
    await viewer.screenshot({ path: path.join(output, "mobile-income-en.png"), fullPage: true });
    console.log("PASS: local private upload, rejected file signature, document review, independent approval, posting, persistent reports, CSV and AR/EN viewport checks");
    return { journalId: journal.id, documentId: document.id, documentUrl };
  } finally {
    await owner.close();
    await viewer.close();
  }
}
