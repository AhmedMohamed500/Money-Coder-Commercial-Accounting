import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export async function runCommercialPilotBrowser({ app, company, staff, companyId, officeId, output }) {
  await mkdir(output, { recursive: true });
  const api = `/api/organizations/${companyId}/commercial`;
  const workspace = `/company/${companyId}/accounting/commercial`;
  const office = `/office/${officeId}/commercial`;
  const owner = await company.context().newPage();
  const reviewer = await staff.context().newPage();
  await reviewer.setViewportSize({ width: 390, height: 844 });
  const errors = [];
  const externalRequests = [];
  for (const page of [owner, reviewer]) {
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => {
      const url = new URL(request.url());
      if (["https:", "http:"].includes(url.protocol) && url.origin !== app.base) externalRequests.push(url.origin);
    });
  }

  async function command(page, input, expected = 200, requestId = randomUUID()) {
    const response = await page.request.post(app.base + api, { data: { requestId, command: input } });
    const body = await response.json();
    assert.equal(response.status(), expected, `${input.action} ${body.code ?? ""}`);
    return body;
  }

  async function viaForm(page, button) {
    const received = page.waitForResponse(response => new URL(response.url()).pathname === api && response.request().method() === "POST");
    await page.getByRole("button", { name: button, exact: true }).click();
    const response = await received;
    const body = await response.json();
    assert.equal(response.status(), 200, `${button}: ${body.code ?? ""}`);
    await page.getByText("Saved in the company ledger.", { exact: true }).waitFor();
    return body.id;
  }

  async function post(document) {
    const created = await command(owner, { action: "create", document });
    await command(owner, { action: "submit", id: created.id, version: 1 });
    await command(reviewer, { action: "approve", id: created.id, version: 2 });
    await command(owner, { action: "post", id: created.id, version: 3 });
    return created.id;
  }

  try {
    await owner.goto(app.base + workspace + "?lang=en");
    await viaForm(owner, "Enable commercial workspace");
    await owner.getByRole("button", { name: "Parties & statements", exact: true }).click();
    await owner.getByLabel("Fictional name").fill("Synthetic commercial customer");
    const customer = await viaForm(owner, "Add party");
    await owner.getByLabel("Party type").selectOption("supplier");
    await owner.getByLabel("Fictional name").fill("Synthetic commercial supplier");
    const supplier = await viaForm(owner, "Add party");
    await owner.getByRole("button", { name: "Documents", exact: true }).click();
    await owner.getByLabel("Commercial reference").fill("V41-SALE");
    await owner.getByLabel("Document date").fill("2026-01-20");
    await owner.getByRole("combobox", { name: "Customer", exact: true }).selectOption(customer);
    await owner.getByLabel("Due date").fill("2026-02-20");
    await owner.getByLabel("Line description").fill("Synthetic consulting");
    await owner.getByLabel("Unit price in EGP").fill("100");
    const sale = await viaForm(owner, "Save document draft");
    await owner.getByRole("heading", { name: "Generated journal preview", exact: true }).waitFor();
    await owner.screenshot({ path: path.join(output, "pilot-desktop-invoice.png"), fullPage: true });
    await owner.emulateMedia({ media: "print" });
    assert.ok(await owner.locator(".v41-printable").isVisible());
    const printed = await owner.pdf({ path: path.join(output, "pilot-synthetic-invoice.pdf"), format: "A4", printBackground: true });
    assert.ok(printed.length > 4000, "Commercial invoice PDF must contain rendered content");
    await owner.emulateMedia({ media: "screen" });
    await viaForm(owner, "Submit for review");
    await command(owner, { action: "approve", id: sale, version: 2 }, 403);

    await reviewer.goto(app.base + office + "?lang=ar");
    await reviewer.getByText("V41-SALE", { exact: true }).first().waitFor();
    await reviewer.getByText("لا يوجد مرفق مصدر مرتبط", { exact: true }).waitFor();
    await reviewer.getByText("ملاحظة المحاسب", { exact: true }).click();
    await reviewer.getByLabel("التعليق", { exact: true }).fill("Synthetic review: supporting source requested");
    await reviewer.getByRole("button", { name: "حفظ الملاحظة", exact: true }).click();
    await reviewer.getByText("Synthetic review: supporting source requested", { exact: true }).waitFor();
    assert.equal(await reviewer.locator(".pilot-commercial").getAttribute("dir"), "rtl");
    assert.equal(await reviewer.locator(".pilot-commercial").evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
    await reviewer.screenshot({ path: path.join(output, "pilot-mobile-office-rtl.png"), fullPage: true });
    await reviewer.getByRole("link", { name: "افتح للمراجعة", exact: true }).click();
    await reviewer.getByRole("button", { name: "اعتماد المستند", exact: true }).click();
    await reviewer.getByText("معتمد", { exact: true }).first().waitFor();
    await command(reviewer, { action: "post", id: sale, version: 3 }, 403);
    await owner.goto(app.base + workspace + `?lang=en&document=${sale}`);
    await owner.getByRole("button", { name: "Post document", exact: true }).click();
    await viaForm(owner, "Confirm posting");

    const purchase = await post({ kind: "purchase", reference: "V41-PURCHASE", date: "2026-01-20", dueDate: "2026-02-20", partyId: supplier,
      treatment: "inclusive", lines: [{ description: "Synthetic procurement", units: 1, unitPrice: "55" }] });
    const receipt = await post({ kind: "receipt", reference: "V41-RECEIPT", date: "2026-01-21", invoiceId: sale, amount: "40", treasury: "bank" });
    await post({ kind: "payment", reference: "V41-PAYMENT", date: "2026-01-21", invoiceId: purchase, amount: "20", treasury: "bank" });
    const advance = await post({ kind: "customer-advance", reference: "V41-ADVANCE", date: "2026-01-22", partyId: customer, amount: "30", treasury: "bank" });
    await post({ kind: "apply-advance", reference: "V41-APPLIED", date: "2026-01-23", advanceId: advance, allocations: [{ invoiceId: sale, amount: "20" }] });
    await post({ kind: "reversal", reference: "V41-REVERSED", date: "2026-01-24", reversalOfId: receipt });

    await owner.goto(app.base + workspace + "?lang=en");
    await owner.getByRole("button", { name: "Aging & reconciliation", exact: true }).click();
    await owner.getByText("Subledger balances match the general ledger.", { exact: true }).waitFor();
    await owner.getByRole("region", { name: "Reconciliation results" }).getByText("90.00 EGP", { exact: true }).first().waitFor();
    await owner.screenshot({ path: path.join(output, "pilot-desktop-reconciliation.png"), fullPage: true });
    await owner.reload();
    await owner.getByText("V41-REVERSED", { exact: true }).first().waitFor();
    const financial = await owner.request.get(app.base + `/api/organizations/${companyId}/accounting?report=position`);
    assert.equal(financial.status(), 200);
    const position = (await financial.json()).report.summary;
    assert.equal(position.reconciled, true);
    await owner.getByRole("button", { name: "Inventory and costs", exact: true }).click();
    await viaForm(owner, "Enable inventory");
    await owner.getByRole("button", { name: "Items and warehouses", exact: true }).click();
    await owner.getByLabel("Item name", { exact: true }).fill("Synthetic stock");
    const itemId = await viaForm(owner, "Save item");
    await owner.getByLabel("Warehouse code", { exact: true }).fill("MAIN");
    await owner.getByLabel("Warehouse name", { exact: true }).fill("Synthetic warehouse");
    const warehouseId = await viaForm(owner, "Add warehouse");
    const received = await command(owner, { action: "stock-invoice", date: "2026-02-01", reference: "V5-PURCHASE", partyId: supplier,
      input: { kind: "purchase", itemId, warehouseId, quantity: "10", unitPrice: "50" } });
    await owner.reload();
    await owner.getByRole("button", { name: "Inventory and costs", exact: true }).click();
    await owner.getByRole("button", { name: "Operations and review", exact: true }).click();
    await owner.getByRole("button", { name: "V5-PURCHASE", exact: true }).click();
    await viaForm(owner, "Submit for review");
    await command(reviewer, { action: "approve", id: received.id, version: 2 });
    await owner.reload();
    await owner.getByRole("button", { name: "Inventory and costs", exact: true }).click();
    await owner.getByRole("button", { name: "Operations and review", exact: true }).click();
    await owner.getByRole("button", { name: "V5-PURCHASE", exact: true }).click();
    await viaForm(owner, "Post movement");
    await owner.getByRole("button", { name: "Reports and controls", exact: true }).click();
    await owner.locator(".v5-inventory select[name=report]").selectOption("reconciliation");
    const stockReconciliation = owner.getByRole("table", { name: "Inventory-to-ledger reconciliation", exact: true });
    await stockReconciliation.waitFor();
    assert.match(await stockReconciliation.innerText(), /500\.00\s+500\.00\s+0\.00/);
    await owner.screenshot({ path: path.join(output, "pilot-v5-inventory-reconciliation.png"), fullPage: true });
    console.log("PASS: V5 stock catalog, warehouse, invoice, independent approval, receipt posting, and ledger reconciliation in the persistent workspace");
    await owner.goto(app.base + workspace + "?lang=en&panel=imports");
    await owner.locator("input[name=bridgeFile]").setInputFiles({
      name: "synthetic-v52-accounts.csv", mimeType: "text/csv",
      buffer: Buffer.from("code,name,class\nV52-810,Synthetic V5.2 migration account,EXPENSE\n"),
    });
    await owner.getByRole("button", { name: "Validate without saving", exact: true }).click();
    await owner.getByLabel("I checked the fictional rows and want to submit them for review", { exact: true }).check();
    await owner.screenshot({ path: path.join(output, "pilot-v52-excel-preview.png"), fullPage: true });
    await owner.getByRole("button", { name: "Stage batch for review", exact: true }).click();
    await owner.getByText("Batch staged for independent approval.", { exact: true }).waitFor();

    await reviewer.goto(app.base + office + "?lang=en");
    await reviewer.getByRole("link", { name: "Excel batches awaiting review", exact: true }).click();
    await reviewer.getByRole("button", { name: "Approve batch", exact: true }).click();
    await reviewer.getByText("Import batch updated.", { exact: true }).waitFor();

    await owner.reload();
    await owner.getByRole("button", { name: "Commit approved batch", exact: true }).click();
    await owner.getByText(/Committed/).last().waitFor();
    assert.equal(await owner.getByRole("button", { name: "Commit approved batch", exact: true }).count(), 0);
    console.log("PASS: V5.2 Pilot CSV dry run, independent office approval and committed company batch");
    assert.deepEqual(errors, []);
    assert.deepEqual(externalRequests, []);
    await writeFile(path.join(output, "persistent-browser.json"), JSON.stringify({ receivable: "90.00", payable: "35.00", postedReversal: true,
      financial: position, verifiedOfficeReview: true, verifiedSyntheticExcel: true, clientErrors: errors, externalRequests }, null, 2) + "\n");
    console.log("PASS: persistent commercial invoices, independent office review, settlement, advance allocation, reversal, financial reports, refresh, PDF and desktop/mobile layouts");
    return { sale, receipt };
  } finally {
    await owner.close(); await reviewer.close();
  }
}
