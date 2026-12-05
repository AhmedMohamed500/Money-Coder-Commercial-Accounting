import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { commercialRequest } from "@/application/pilot/commercial-contracts";
import { commercialBook, commercialEntry } from "@/application/public-trial/commercial";
import type { CommercialAction } from "@/application/public-trial/commercial-types";
import { inventoryBook } from "@/application/public-trial/inventory";
import { inventoryReport } from "@/application/public-trial/inventory-reports";
import { db } from "@/lib/db";
import { executePilotCommand } from "@/lib/pilot-accounting";
import { executeCommercialPilot, readCommercialPilot, readWarehouseStock } from "@/lib/pilot-commercial";
import { readPilotWorkspace } from "@/lib/pilot-reporting";

describe.skipIf(process.env.RUN_DB_TESTS !== "1")("V5 persistent stock and journals", () => {
  it("uses the company lock, independent approval, idempotency and rollback for competing sales", async () => {
    expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
    const person = (displayName: string) => db.user.create({ data: { email: randomUUID() + "@inventory-fixture.test", passwordHash: "synthetic", displayName, emailVerifiedAt: new Date() } });
    const [owner, reviewer, outsider, clerk] = await Promise.all([person("Inventory owner"), person("Inventory reviewer"), person("Inventory outsider"), person("Warehouse clerk")]);
    const company = await db.organization.create({ data: { legalName: "Inventory fixture", type: "COMMERCIAL_COMPANY", createdById: owner.id,
      memberships: { create: [{ userId: owner.id, role: "COMPANY_OWNER" }, { userId: reviewer.id, role: "COMPANY_MANAGER" },
        { userId: clerk.id, role: "COMPANY_ACCOUNTANT" }] } } });
    await db.companyAccountingSettings.create({ data: { organizationId: company.id, baseCurrency: "EGP", openingBalanceDate: new Date("2026-01-01") } });
    const scope = { organizationId: company.id, actorUserId: owner.id };
    const pilot = await executePilotCommand(scope, { action: "setup", name: "2026", start: "2026-01-01", end: "2026-12-31" });
    const call = (command: CommercialAction, actorUserId = owner.id, requestId = randomUUID()) =>
      executeCommercialPilot({ ...scope, actorUserId }, commercialRequest.parse({ requestId, command }));
    const state = async () => (await readCommercialPilot(owner.id, company.id)).state;
    await call({ action: "initialize" });
    await call({ action: "stock-setup", method: "fifo" });
    const itemId = (await call({ action: "stock-item", item: { code: "", sku: "TEST-001", barcode: "", name: "Fixture unit", category: "Test", brand: "", description: "",
      kind: "stock", unit: "Unit", alternateUnit: "", factor: "", purchasePrice: "50", salesPrice: "100", minimum: "0", reorder: "0",
      inventoryAccountId: "", revenueAccountId: "", cogsAccountId: "", tax: "exempt" } })).id;
    const warehouseId = (await call({ action: "stock-warehouse", code: "MAIN", name: "Main", location: "" })).id;
    const destinationId = (await call({ action: "stock-warehouse", code: "BACK", name: "Back", location: "" })).id;
    const supplier = (await call({ action: "add-party", kind: "supplier", name: "Fixture supplier" })).id;
    const customer = (await call({ action: "add-party", kind: "customer", name: "Fixture customer" })).id;
    const draft = (kind: "purchase" | "sale", reference: string, quantity: string, unitPrice: string) => call({
      action: "stock-invoice", date: kind === "purchase" ? "2026-01-01" : "2026-01-03", reference,
      partyId: kind === "purchase" ? supplier : customer, input: { kind, itemId, warehouseId, quantity, unitPrice },
    });
    async function version(id: string) {
      const snapshot = await state();
      return commercialEntry(snapshot, commercialBook(snapshot)!.documents.find(row => row.id === id)!)!.revision;
    }
    async function approve(id: string) {
      await call({ action: "submit", id, version: await version(id) });
      const command = { action: "approve", id, version: await version(id) } as const;
      await expect(call(command)).rejects.toMatchObject({ code: "SELF_APPROVAL" });
      await call(command, reviewer.id);
    }
    const purchase = (await draft("purchase", "PURCHASE-1", "100", "50")).id;
    await approve(purchase);
    const key = randomUUID(), postPurchase = { action: "post", id: purchase, version: await version(purchase) } as const;
    expect(await call(postPurchase, owner.id, key)).toMatchObject({ replay: false });
    expect(await call(postPurchase, owner.id, key)).toMatchObject({ replay: true });
    await expect(readCommercialPilot(outsider.id, company.id)).rejects.toMatchObject({ status: 404 });

    const quantityOrder = (await call({ action: "stock-order", reference: "TRANSFER", date: "2026-01-02",
      input: { kind: "transfer", itemId, warehouseId, destinationId, quantity: "10" } })).id;
    await call({ action: "stock-transition", id: quantityOrder, version: 1, step: "submit" });
    await expect(call({ action: "stock-transition", id: quantityOrder, version: 2, step: "approve" })).rejects.toMatchObject({ code: "SELF_APPROVAL" });
    await call({ action: "stock-transition", id: quantityOrder, version: 2, step: "approve" }, reviewer.id);
    await call({ action: "stock-transition", id: quantityOrder, version: 3, step: "post" });

    const [one, two] = await Promise.all([draft("sale", "SALE-1", "70", "100"), draft("sale", "SALE-2", "70", "100")]);
    await approve(one.id); await approve(two.id);
    const [v1, v2] = await Promise.all([version(one.id), version(two.id)]);
    const posts = await Promise.allSettled([call({ action: "post", id: one.id, version: v1 }), call({ action: "post", id: two.id, version: v2 })]);
    expect(posts.filter(row => row.status === "fulfilled")).toHaveLength(1);
    expect(posts.find(row => row.status === "rejected")).toMatchObject({ reason: { code: "STOCK_INSUFFICIENT" } });
    const snapshot = await state();
    expect(inventoryBook(snapshot)?.events).toHaveLength(3);
    expect(inventoryReport(snapshot, { from: "", through: "2026-01-03", warehouse: "", item: "" }))
      .toMatchObject({ units: 30000, value: 150000, cogs: 350000, grossProfit: 350000, reconciliation: [{ difference: 0 }] });
    const reports = await readPilotWorkspace(owner.id, company.id, { report: "trial", period: pilot.id });
    expect(reports.report?.summary).toMatchObject({ net: "3500.00", assets: "8500.00", liabilities: "5000.00", equity: "3500.00", reconciled: true });
    await expect(db.pilotStockEvent.delete({ where: { organizationId_id: { organizationId: company.id, id: purchase } } })).rejects.toThrow();
    const postsInLedger = await db.pilotJournal.count({ where: { organizationId: company.id, status: "POSTED" } });
    expect(postsInLedger).toBe(2);

    const group = (await call({ action: "stock-group", date: "2026-01-04", reference: "GROUP", document: { kind: "purchase", partyId: supplier, discount: "5", rows: [
      { itemId, warehouseId, quantity: "1", unitPrice: "50", discount: "" },
      { itemId, warehouseId: destinationId, quantity: "1", unitPrice: "50", discount: "" },
    ] } })).id;
    await approve(group);
    await call({ action: "post", id: group, version: await version(group) });
    expect(await db.pilotStockEvent.count({ where: { organizationId: company.id, commercialId: group } })).toBe(2);
    expect(inventoryReport(await state(), { from: "", through: "2026-01-04", warehouse: "", item: "" }))
      .toMatchObject({ units: 32000, value: 159500, reconciliation: [{ difference: 0 }] });
    await call({ action: "stock-access", userId: clerk.id, warehouseId, grants: ["view", "receive"] });
    await expect(readCommercialPilot(clerk.id, company.id)).rejects.toMatchObject({ code: "WAREHOUSE_VIEW_RESTRICTED" });
    await expect(readWarehouseStock(clerk.id, company.id, destinationId)).rejects.toMatchObject({ status: 404 });
    expect((await readWarehouseStock(clerk.id, company.id, warehouseId)).items[0]).not.toHaveProperty("valueMinor");
    const stockCommand = { action: "stock-invoice", reference: "RECEIVING", date: "2026-01-05", partyId: supplier,
      input: { kind: "purchase", itemId, warehouseId, quantity: "1", unitPrice: "50" } } as const;
    const clerkKey = randomUUID();
    await expect(call({ ...stockCommand, input: { ...stockCommand.input, warehouseId: destinationId } }, clerk.id)).rejects.toMatchObject({ code: "WAREHOUSE_FORBIDDEN" });
    await expect(call(stockCommand, clerk.id, clerkKey)).resolves.toMatchObject({ replay: false });
    await call({ action: "stock-access", userId: clerk.id, warehouseId, grants: [] });
    await expect(call(stockCommand, clerk.id, clerkKey)).rejects.toMatchObject({ code: "WAREHOUSE_FORBIDDEN" });
    await expect(readWarehouseStock(clerk.id, company.id, warehouseId)).rejects.toMatchObject({ status: 404 });
  }, 40_000);
});
