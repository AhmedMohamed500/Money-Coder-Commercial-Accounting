import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { commercialBook, commercialEntry, runCommercialAction } from "@/application/public-trial/commercial";
import type { CommercialAction } from "@/application/public-trial/commercial-types";
import { reviewBridge, templates } from "@/application/public-trial/excel-bridge";
import { inventoryBook } from "@/application/public-trial/inventory";
import { inventoryReport } from "@/application/public-trial/inventory-reports";
import { createCompany, emptyTrial } from "@/application/public-trial/ledger";
import { commercialRequest } from "@/application/pilot/commercial-contracts";
import { db } from "@/lib/db";
import { executeCommercialPilot, readCommercialPilot } from "@/lib/pilot-commercial";
import { executePilotImport } from "@/lib/pilot-excel-bridge";
import { executePilotCommand } from "@/lib/pilot-accounting";
import { readCommercialOffice } from "@/lib/pilot-commercial-office";
import { readPilotWorkspace } from "@/lib/pilot-reporting";

describe.skipIf(process.env.RUN_DB_TESTS !== "1")("V5.2 measured acceptance volumes", () => {
  it("measures 10,000 products and spreadsheet records, 100 invoice lines, 1,000 count items and 100,000 PostgreSQL journal lines", async () => {
    expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
    const milliseconds: Record<string, number> = {};
    function record(name: string, started: number) {
      milliseconds[name] = Number((performance.now() - started).toFixed(2));
    }
    async function timed<T>(name: string, job: () => Promise<T>) {
      const started = performance.now();
      const value = await job();
      record(name, started);
      return value;
    }
    const initial = emptyTrial();
    createCompany(initial, { name: "Performance fixture", activity: "Synthetic", year: 2026, openingDate: "2026-01-01", preset: true });
    runCommercialAction(initial, { action: "initialize" });
    runCommercialAction(initial, { action: "stock-setup", method: "fifo" });
    const records = Array.from({ length: 10_000 }, (_, index) => ({
      ...Object.fromEntries(templates.products.map(key => [key, ""])),
      code: "SKU-" + (index + 1), barcode: "9100000" + String(index + 1).padStart(5, "0"), name: "Synthetic product " + index,
      kind: "stock", category: "Fictional", unit: "Unit", purchasePrice: "3", salesPrice: "9", tax: "exempt",
    }));
    const started = performance.now();
    const imported = reviewBridge(initial, { template: "products", fingerprint: "5".repeat(64), records });
    record("excelValidationAndProjection10k", started);
    expect(imported).toMatchObject({ count: 10000, errors: [] });
    const state = imported.state, items = inventoryBook(state)!.items;
    expect(items).toHaveLength(10000);
    let checkpoint = performance.now();
    const matches = items.filter(item => [item.code, item.name, item.barcode].some(field => field.toLowerCase().includes("sku-10000")));
    record("catalogSearch10k", checkpoint);
    expect(matches).toHaveLength(1);
    const run = (command: CommercialAction) => runCommercialAction(state, command);
    const warehouseId = run({ action: "stock-warehouse", code: "PM", name: "Performance warehouse", location: "" });
    const partyId = run({ action: "add-party", kind: "supplier", name: "Synthetic supplier" });
    const customers = Array.from({ length: 100 }, (_, index) => run({ action: "add-party", kind: "customer", name: "Synthetic buyer " + index }));
    checkpoint = performance.now();
    const buyer = commercialBook(state)!.parties.find(row => row.name.toLowerCase() === "synthetic buyer 99");
    record("customerSearch100", checkpoint);
    expect(buyer?.id).toBe(customers.at(-1));

    function post(id: string) {
      const doc = commercialBook(state)!.documents.find(row => row.id === id)!;
      const journal = commercialEntry(state, doc)!;
      for (const action of ["submit", "approve", "post"] as const) run({ action, id, version: journal.revision });
    }
    checkpoint = performance.now();
    const invoice = run({ action: "stock-group", date: "2026-01-02", reference: "BENCH-INV", document: { kind: "purchase", partyId, discount: "",
      rows: items.slice(0, 100).map(item => ({ itemId: item.id, warehouseId, quantity: "1", unitPrice: "3", discount: "" })) } });
    record("invoiceDraft100Lines", checkpoint);
    checkpoint = performance.now();
    post(invoice);
    record("invoiceReviewPost100Lines", checkpoint);
    checkpoint = performance.now();
    post(run({ action: "stock-group", date: "2026-01-03", reference: "BENCH-COUNT", document: { kind: "count", warehouseId, capturedCount: 100,
      rows: items.slice(0, 1000).map((item, index) => ({ itemId: item.id, expected: index < 100 ? 1000 : 0,
        actual: index === 0 ? "2" : index < 100 ? "1" : "0", reason: "Synthetic count" })) } }));
    record("countCreateReviewPost1000", checkpoint);
    checkpoint = performance.now();
    const valuation = inventoryReport(state, { through: "2026-01-03", from: "", item: "", warehouse: "" });
    record("inventoryReport10kProducts1100Events", checkpoint);
    expect(valuation).toMatchObject({ value: 30300, reconciliation: [{ difference: 0 }] });

    const user = (displayName: string) => db.user.create({ data: { email: randomUUID() + "@volume-fixture.test", passwordHash: "synthetic",
      displayName, emailVerifiedAt: new Date() } });
    const [owner, reviewer, clerk] = await Promise.all([user("Owner"), user("Reviewer"), user("Office clerk")]);
    const company = await db.organization.create({ data: { legalName: "Scale test company", type: "COMMERCIAL_COMPANY", createdById: owner.id,
      memberships: { create: [{ userId: owner.id, role: "COMPANY_OWNER" }, { userId: reviewer.id, role: "COMPANY_MANAGER" }] } } });
    const organizationId = company.id;
    const office = await db.organization.create({ data: { legalName: "Scale test office", type: "ACCOUNTING_OFFICE", createdById: clerk.id,
      memberships: { create: { userId: clerk.id, role: "OFFICE_ACCOUNTANT" } } }, include: { memberships: true } });
    const delegation = ["organization:view", "accounting:view", "accounting:review"];
    await db.officeCompanyEngagement.create({ data: { companyOrganizationId: organizationId, officeOrganizationId: office.id,
      status: "ACTIVE", permissions: delegation, requestedById: owner.id, staff: { create: { membershipId: office.memberships[0].id, userId: clerk.id, permissions: delegation } } } });
    await db.companyAccountingSettings.create({ data: { organizationId, baseCurrency: "EGP", openingBalanceDate: new Date("2026-01-01") } });
    await executePilotCommand({ organizationId, actorUserId: owner.id }, { action: "setup", name: "2026", start: "2026-01-01", end: "2026-12-31" });
    const { id: periodId } = await db.pilotPeriod.findFirstOrThrow({ where: { organizationId } });
    const accounts = await Promise.all([
      db.pilotAccount.create({ data: { organizationId, code: "PERF-CASH", name: "Synthetic cash", class: "ASSET", normalSide: "DEBIT" } }),
      db.pilotAccount.create({ data: { organizationId, code: "PERF-REVENUE", name: "Synthetic revenue", class: "REVENUE", normalSide: "CREDIT" } }),
    ]);
    const [asset, revenue] = accounts;
    const ownerScope = { organizationId, actorUserId: owner.id };
    const reviewerScope = { organizationId, actorUserId: reviewer.id };
    for (const command of [{ action: "initialize" }, { action: "stock-setup", method: "fifo" }] as const) {
      await executeCommercialPilot(ownerScope, commercialRequest.parse({ requestId: randomUUID(), command }));
    }
    const batch = { template: "products" as const, fingerprint: "6".repeat(64), records };
    const staged = await timed("postgresProductStage10k", () => executePilotImport(ownerScope, { action: "stage", batch }));
    expect(staged).toMatchObject({ count: 10000, errors: [] });
    const id = staged.id!;
    await timed("postgresProductApproval10k", () => executePilotImport(reviewerScope, { action: "approve", id, version: 1 }));
    await timed("postgresProductCommit10k", () => executePilotImport(ownerScope, { action: "commit", id, version: 2 }));
    const persisted = await readCommercialPilot(owner.id, organizationId);
    expect(inventoryBook(persisted.state)?.items).toHaveLength(10000);
    const size = 50_000;
    await timed("postgresSyntheticSeed100k", async () => {
      await db.$executeRaw`INSERT INTO "PilotJournal" (id, "organizationId", "periodId", reference, date, description, "createdById")
        SELECT gen_random_uuid(), ${organizationId}::uuid, ${periodId}::uuid, 'SCALE-' || lpad(g::text, 5, '0'), DATE '2026-01-02', 'Synthetic benchmark', ${owner.id}::uuid
        FROM generate_series(1, ${size}::int) AS g`;
      await db.$executeRaw`INSERT INTO "PilotJournalLine" ("organizationId", "journalId", "accountId", position, "debitMinor", "creditMinor")
        SELECT j."organizationId", j.id, p.account, p.position, p.debit, p.credit FROM "PilotJournal" j
        CROSS JOIN (VALUES (${asset.id}::uuid, 1, 100, 0), (${revenue.id}::uuid, 2, 0, 100)) p(account, position, debit, credit)
        WHERE j."organizationId" = ${organizationId}::uuid`;
      await db.$executeRaw`UPDATE "PilotJournal" SET status = 'SUBMITTED', version = 2 WHERE "organizationId" = ${organizationId}::uuid`;
      await db.$executeRaw`UPDATE "PilotJournal" SET status = 'APPROVED', version = 3, "reviewedById" = ${reviewer.id}::uuid WHERE "organizationId" = ${organizationId}::uuid`;
      await db.$executeRaw`UPDATE "PilotJournal" SET status = 'POSTED', version = 4, "postedById" = ${owner.id}::uuid, "postedAt" = now()
        WHERE "organizationId" = ${organizationId}::uuid`;
    });
    expect(await db.pilotJournalLine.count({ where: { organizationId } })).toBe(100_000);
    const first = (await timed("ledgerFirst500", () => readPilotWorkspace(owner.id, organizationId, { report: "ledger" }))).report!;
    expect(first.rows).toHaveLength(500);
    expect(first.next).toBeTruthy();
    const second = (await timed("ledgerNext500", () => readPilotWorkspace(owner.id, organizationId, { report: "ledger", after: first.next }))).report!;
    expect(second.rows[0].cells.map(cell => cell.value).slice(1, 2)).toEqual(["SCALE-00251"]);
    expect(second.rows[0].cells[6].value).toBe("251.00");
    for (const report of ["trial", "income", "position"] as const) {
      const output = await timed(report, () => readPilotWorkspace(owner.id, organizationId, { report }));
      expect(output.report?.summary).toMatchObject({ revenue: "50000.00", assets: "50000.00", equity: "50000.00", liabilities: "0.00", reconciled: true });
    }
    const review = await timed("accountingOfficeSingleClient100kLines", () => readCommercialOffice(clerk.id, office.id));
    expect(review.clients).toHaveLength(1);
    expect(review.clients[0].financial.revenue).toBe("50000.00");
    const evidence = { fixture: "synthetic, isolated PostgreSQL 17 and in-memory business rules", samples: 1, products: 10000,
      invoiceLines: 100, countItems: 1000, importRows: 10000, ledgerLines: 100000, customers: 100, milliseconds };
    await mkdir("test-artifacts/enterprise-v52", { recursive: true });
    await writeFile("test-artifacts/enterprise-v52/performance.json", JSON.stringify(evidence, null, 2) + "\n");
    console.log(JSON.stringify(evidence, null, 2));
  }, 180_000);
});
