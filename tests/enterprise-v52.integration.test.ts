import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { commercialRequest } from "@/application/pilot/commercial-contracts";
import type { CommercialAction } from "@/application/public-trial/commercial-types";
import { inventoryReport } from "@/application/public-trial/inventory-reports";
import { tradeControls } from "@/application/public-trial/trade-controls";
import { db } from "@/lib/db";
import { executePilotCommand } from "@/lib/pilot-accounting";
import { executeCommercialPilot, readCommercialPilot, readWarehouseStock } from "@/lib/pilot-commercial";
import { readCommercialOffice, reviewCommercialOffice } from "@/lib/pilot-commercial-office";
import { readPilotWorkspace } from "@/lib/pilot-reporting";
import { executePilotImport, readPilotImports } from "@/lib/pilot-excel-bridge";

describe.skipIf(process.env.RUN_DB_TESTS !== "1")("V5.2 enterprise Pilot", () => {
  it("commits imports atomically, posts matched trades, and applies intersected office warehouse access", async () => {
    expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
    const person = (displayName: string) => db.user.create({ data: {
      email: randomUUID() + "@enterprise-fixture.test", passwordHash: "synthetic", displayName, emailVerifiedAt: new Date(),
    } });
    const [owner, reviewer, clerk] = await Promise.all([person("Owner"), person("Reviewer"), person("Office clerk")]);
    const company = await db.organization.create({ data: { legalName: "Enterprise fixture", type: "COMMERCIAL_COMPANY", createdById: owner.id,
      memberships: { create: [{ userId: owner.id, role: "COMPANY_OWNER" }, { userId: reviewer.id, role: "COMPANY_MANAGER" }] } } });
    const office = await db.organization.create({ data: { legalName: "Fixture office", type: "ACCOUNTING_OFFICE", createdById: clerk.id,
      memberships: { create: { userId: clerk.id, role: "OFFICE_ACCOUNTANT" } } }, include: { memberships: true } });
    const scope = { organizationId: company.id, actorUserId: owner.id };
    const reviewerScope = { ...scope, actorUserId: reviewer.id };
    await db.companyAccountingSettings.create({ data: { organizationId: company.id, baseCurrency: "EGP", openingBalanceDate: new Date("2026-01-01") } });
    await executePilotCommand(scope, { action: "setup", name: "2026", start: "2026-01-01", end: "2026-12-31" });
    const run = (command: CommercialAction, actorUserId = owner.id) => executeCommercialPilot({ ...scope, actorUserId },
      commercialRequest.parse({ requestId: randomUUID(), command }));
    await run({ action: "initialize" });
    await run({ action: "stock-setup", method: "average" });
    await run({ action: "trade-setup" });
    const initial = { fingerprint: "1".repeat(64), template: "accounts" as const, records: [{ code: "BR-200", name: "Synthetic imported account", class: "ASSET" }] };
    expect(await executePilotImport(scope, { action: "preview", batch: initial })).toMatchObject({ errors: [], count: 1, debit: 0, credit: 0 });
    expect(await db.pilotAccount.count({ where: { organizationId: company.id, code: "BR-200" } })).toBe(0);
    const staged = await executePilotImport(scope, { action: "stage", batch: initial });
    const id = staged.id!;
    await expect(executePilotImport(scope, { action: "approve", id, version: 1 })).rejects.toMatchObject({ code: "SELF_APPROVAL" });
    await executePilotImport(reviewerScope, { action: "approve", id, version: 1 });
    await executePilotImport(scope, { action: "commit", id, version: 2 });
    expect(await executePilotImport(scope, { action: "commit", id, version: 2 })).toMatchObject({ replay: true });
    expect(await db.pilotAccount.count({ where: { organizationId: company.id, code: "BR-200" } })).toBe(1);

    const failed = { fingerprint: "2".repeat(64), template: "accounts" as const,
      records: [{ code: "BR-PASS", name: "Synthetic first account", class: "ASSET" }, { code: "BR-ABORT", name: "Synthetic second account", class: "ASSET" }] };
    const failedStage = (await executePilotImport(scope, { action: "stage", batch: failed })).id!;
    await executePilotImport(reviewerScope, { action: "approve", id: failedStage, version: 1 });
    await db.$executeRaw`ALTER TABLE "PilotAccount" ADD CONSTRAINT "v52_fixture_rollback" CHECK ("code" <> 'BR-ABORT')`;
    try {
      await expect(executePilotImport(scope, { action: "commit", id: failedStage, version: 2 })).rejects.toThrow();
      expect(await db.pilotAccount.count({ where: { organizationId: company.id, code: { in: ["BR-PASS", "BR-ABORT"] } } })).toBe(0);
      expect((await readPilotImports(scope)).batches.find(row => row.id === failedStage)).toMatchObject({ status: "APPROVED", version: 2 });
    } finally {
      await db.$executeRaw`ALTER TABLE "PilotAccount" DROP CONSTRAINT "v52_fixture_rollback"`;
    }
    const itemId = (await run({ action: "stock-item", item: { code: "V52-01", name: "Fixture goods", sku: "", barcode: "", category: "", brand: "",
      description: "", kind: "stock", unit: "Unit", alternateUnit: "", factor: "", purchasePrice: "10", salesPrice: "20", minimum: "", reorder: "",
      inventoryAccountId: "", revenueAccountId: "", cogsAccountId: "", tax: "exempt" } })).id;
    const warehouseId = (await run({ action: "stock-warehouse", code: "MAIN", name: "Main", location: "" })).id;
    const second = (await run({ action: "stock-warehouse", code: "BACK", name: "Back", location: "" })).id;
    const supplier = (await run({ action: "add-party", kind: "supplier", name: "Fixture supplier" })).id;
    const order = (await run({ action: "trade-order", side: "purchase", partyId: supplier, reference: "PO-1", date: "2026-01-01",
      lines: [{ itemId, warehouseId, quantity: "10", price: "10" }] })).id;
    await run({ action: "trade-order-stage", id: order, version: 1, step: "confirm" });
    const received = (await run({ action: "trade-document", reference: "GRN-1", date: "2026-01-02", input: {
      kind: "receipt", orderId: order, lines: [{ position: 0, quantity: "4" }],
    } })).id;
    await run({ action: "submit", id: received, version: 1 });
    const delegated = ["organization:view", "accounting:view", "accounting:review"];
    const engagement = await db.officeCompanyEngagement.create({ data: { companyOrganizationId: company.id, officeOrganizationId: office.id,
      status: "ACTIVE", permissions: delegated, requestedById: owner.id, staff: { create: {
        membershipId: office.memberships[0].id, userId: clerk.id, permissions: delegated,
      } } } });
    expect((await readCommercialOffice(clerk.id, office.id)).clients[0].pending).toEqual([]);
    await run({ action: "stock-access", userId: clerk.id, warehouseId, grants: ["view", "review", "cost"] });
    expect((await readCommercialOffice(clerk.id, office.id)).clients[0].pending[0]).toMatchObject({ reference: "GRN-1" });
    await expect(readWarehouseStock(clerk.id, company.id, second)).rejects.toMatchObject({ status: 404 });
    await expect(readPilotWorkspace(clerk.id, company.id, { report: "ledger" })).rejects.toMatchObject({ code: "WAREHOUSE_VIEW_RESTRICTED" });
    await reviewCommercialOffice(clerk.id, office.id, { requestId: randomUUID(), companyId: company.id, documentId: received, done: true, note: "Synthetic receipt verified" });
    await run({ action: "approve", id: received, version: 2 }, clerk.id);
    await run({ action: "post", id: received, version: 3 });
    await db.officeCompanyEngagement.update({ where: { id: engagement.id }, data: { status: "REVOKED", revokedAt: new Date() } });
    await expect(readWarehouseStock(clerk.id, company.id, warehouseId)).rejects.toMatchObject({ status: 404 });
    const bill = (await run({ action: "trade-document", date: "2026-01-03", reference: "BILL-1", input: {
      kind: "supplier-invoice", orderId: order, lines: [{ fulfillmentId: received, position: 0, quantity: "4", tax: "exempt" }],
    } })).id;
    await run({ action: "submit", id: bill, version: 1 });
    await run({ action: "approve", id: bill, version: 2 }, reviewer.id);
    await run({ action: "post", id: bill, version: 3 });
    const { state } = await readCommercialPilot(owner.id, company.id);
    expect(tradeControls(state, "2026-01-03")).toMatchObject({ grni: { difference: 0, ledger: 0 } });
    expect(inventoryReport(state, { from: "", through: "2026-01-03", item: "", warehouse: "" })).toMatchObject({ value: 4000, reconciliation: [{ difference: 0 }] });
    expect(await db.pilotStockEvent.count({ where: { organizationId: company.id, commercialId: received } })).toBe(1);
  }, 60_000);
});
