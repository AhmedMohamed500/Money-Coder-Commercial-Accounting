import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { commercialRequest } from "@/application/pilot/commercial-contracts";
import { commercialBook, commercialEntry, commercialReport, partyStatement } from "@/application/public-trial/commercial";
import type { CommercialAction, DocumentInput } from "@/application/public-trial/commercial-types";
import { executePilotCommand } from "@/lib/pilot-accounting";
import { executeCommercialPilot, readCommercialPilot } from "@/lib/pilot-commercial";
import { readCommercialOffice, reviewCommercialOffice } from "@/lib/pilot-commercial-office";
import { readPilotWorkspace } from "@/lib/pilot-reporting";
import { db } from "@/lib/db";

describe.skipIf(process.env.RUN_DB_TESTS !== "1")("persistent V4.1 commercial pilot", () => {
  beforeAll(() => expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1"));

  it("keeps the Pilot authoritative across allocations, approvals, full reconciliation, rollback, concurrency and revocation", async () => {
    const person = (displayName: string) => db.user.create({ data: { email: `${randomUUID()}@commercial-fixture.test`, passwordHash: "synthetic", displayName, emailVerifiedAt: new Date() } });
    const [owner, reviewer, outsider] = await Promise.all([person("Synthetic owner"), person("Synthetic accountant"), person("Synthetic unrelated")]);
    const company = await db.organization.create({ data: { legalName: "V41 Test Company", type: "COMMERCIAL_COMPANY", createdById: owner.id,
      memberships: { create: { userId: owner.id, role: "COMPANY_OWNER" } } } });
    const office = await db.organization.create({ data: { legalName: "V41 Test Accounting Office", type: "ACCOUNTING_OFFICE", createdById: reviewer.id,
      memberships: { create: { userId: reviewer.id, role: "OFFICE_MANAGER" } } }, include: { memberships: true } });
    const grants = ["organization:view", "accounting:view", "accounting:review", "documents:view"];
    const assignment = await db.officeCompanyEngagement.create({ data: { companyOrganizationId: company.id, officeOrganizationId: office.id, permissions: grants,
      requestedById: owner.id, status: "ACTIVE", staff: { create: { membershipId: office.memberships[0].id, userId: reviewer.id, permissions: grants } } } });
    await db.companyAccountingSettings.create({ data: { organizationId: company.id, baseCurrency: "EGP", openingBalanceDate: new Date("2026-01-01") } });
    const scope = { organizationId: company.id, actorUserId: owner.id };
    const pilot = await executePilotCommand(scope, { action: "setup", name: "Test 2026", start: "2026-01-01", end: "2026-12-31" });
    const run = (command: CommercialAction, actorUserId = owner.id, requestId = randomUUID()) => executeCommercialPilot({ ...scope, actorUserId }, commercialRequest.parse({ requestId, command }));
    const state = async () => (await readCommercialPilot(owner.id, company.id)).state;
    const find = async (id: string) => {
      const fresh = await state();
      const document = commercialBook(fresh)?.documents.find(item => item.id === id);
      if (!document) throw new Error("Synthetic commercial document was not persisted");
      const journal = commercialEntry(fresh, document);
      if (!journal) throw new Error("Synthetic journal was not persisted");
      return { document, journal };
    };
    const advance = async (id: string, action: "submit" | "approve" | "post" | "return" | "discard", user = owner.id) => run({ action, id, version: (await find(id)).journal.revision }, user);
    const post = async (id: string) => { await advance(id, "submit"); await advance(id, "approve", reviewer.id); await advance(id, "post"); return id; };
    const create = async (document: DocumentInput, requestId?: ReturnType<typeof randomUUID>) => (await run({ action: "create", document }, owner.id, requestId)).id;
    const createAndPost = async (document: DocumentInput) => post(await create(document));

    const startKey = randomUUID();
    expect(await run({ action: "initialize" }, owner.id, startKey)).toMatchObject({ replay: false });
    expect(await run({ action: "initialize" }, owner.id, startKey)).toMatchObject({ replay: true });
    await expect(run({ action: "tax", rate: "11" }, owner.id, startKey)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(readCommercialPilot(outsider.id, company.id)).rejects.toMatchObject({ status: 404 });
    await expect(readCommercialOffice(outsider.id, office.id)).rejects.toMatchObject({ status: 404 });
    await run({ action: "settlement-tax", receipt: "5", payment: "10" });
    const customer = (await run({ action: "add-party", kind: "customer", name: "Synthetic Customer" })).id;
    const supplier = (await run({ action: "add-party", kind: "supplier", name: "Synthetic Supplier" })).id;
    await run({ action: "party-terms", id: customer, termsDays: 30, creditLimit: "350" });
    await createAndPost({ kind: "opening-receivable", reference: "AR-OPEN", date: "2026-01-01", dueDate: "2025-12-15", partyId: customer, amount: "50" });
    const openingSupplier = await createAndPost({ kind: "opening-payable", reference: "AP-OPEN", date: "2026-01-01", dueDate: "2025-12-15", partyId: supplier, amount: "40" });
    const invoice = (kind: "sale" | "purchase", reference: string, partyId: string): DocumentInput => ({ kind, reference, partyId, date: "2026-01-05", dueDate: "", treatment: "exclusive", lines: [{ description: "Synthetic line", units: 1, unitPrice: "100" }] });
    const sale = await create(invoice("sale", "S1", customer));
    const linked = await find(sale);
    expect(linked.document.dueDate).toBe("2026-02-04");
    await expect(executePilotCommand(scope, { action: "submit", journalId: linked.journal.id, version: 1 })).rejects.toMatchObject({ code: "COMMERCIAL_WORKFLOW" });
    await advance(sale, "submit");
    await expect(advance(sale, "approve")).rejects.toMatchObject({ code: "SELF_APPROVAL" });

    const comment = { requestId: randomUUID(), companyId: company.id, documentId: sale, done: true, note: "Synthetic review reviewed once" };
    expect((await readCommercialOffice(reviewer.id, office.id)).clients[0]).toMatchObject({ companyId: company.id,
      staff: [reviewer.displayName], pending: [{ commercialId: sale, missing: true, completed: false }] });
    await reviewCommercialOffice(reviewer.id, office.id, comment);
    await reviewCommercialOffice(reviewer.id, office.id, comment);
    expect((await readCommercialOffice(reviewer.id, office.id)).clients[0]).toMatchObject({ pending: [{ completed: true }], history: [{ note: comment.note }] });
    await advance(sale, "approve", reviewer.id);
    await expect(advance(sale, "post", reviewer.id)).rejects.toMatchObject({ status: 403 });
    await advance(sale, "post");
    const sale2 = await createAndPost(invoice("sale", "S2", customer));
    const countBefore = await db.pilotJournal.count({ where: { organizationId: company.id } });
    await expect(create(invoice("sale", "Over credit limit", customer))).rejects.toMatchObject({ code: "COMMERCIAL_CREDIT_LIMIT" });
    expect(await db.pilotJournal.count({ where: { organizationId: company.id } })).toBe(countBefore);
    const purchase = await createAndPost(invoice("purchase", "P1", supplier));

    const receipt = await createAndPost({ kind: "receipt", reference: "R1", date: "2026-01-06", treasury: "bank", withTax: true,
      allocations: [{ invoiceId: sale, amount: "60" }, { invoiceId: sale2, amount: "60" }] });
    const payment = await createAndPost({ kind: "payment", reference: "V1", date: "2026-01-06", treasury: "bank", withTax: true,
      allocations: [{ invoiceId: purchase, amount: "30" }, { invoiceId: openingSupplier, amount: "20" }] });
    const histories = await db.pilotCommercialAllocation.findMany({ where: { organizationId: company.id, documentId: receipt } });
    expect(histories.map(item => item.amountMinor)).toEqual([BigInt(6000), BigInt(6000)]);
    await expect(db.pilotCommercialAllocation.updateMany({ where: { organizationId: company.id, documentId: receipt }, data: { amountMinor: BigInt(1) } })).rejects.toThrow();

    const clientAdvance = await createAndPost({ kind: "customer-advance", reference: "ADV-C", date: "2026-01-07", treasury: "bank", partyId: customer, amount: "30" });
    const supplierAdvance = await createAndPost({ kind: "supplier-advance", reference: "ADV-S", date: "2026-01-07", treasury: "bank", partyId: supplier, amount: "25" });
    await createAndPost({ kind: "apply-advance", reference: "AC", date: "2026-01-08", advanceId: clientAdvance, allocations: [{ invoiceId: sale, amount: "20" }] });
    await createAndPost({ kind: "apply-advance", reference: "AS", date: "2026-01-08", advanceId: supplierAdvance, allocations: [{ invoiceId: purchase, amount: "15" }] });
    const transfer = await createAndPost({ kind: "transfer", reference: "T1", date: "2026-01-09", amount: "10", treasury: "bank" });
    for (const [index, source] of [receipt, payment, transfer].entries()) {
      await createAndPost({ kind: "reversal", reference: "REF-" + index, date: "2026-02-02", reversalOfId: source });
      expect((await find(source)).journal.status).toBe("POSTED");
    }
    const current = await state();
    expect(commercialReport(current, "2026-02-01")).toMatchObject({ receivable: 13000, payable: 8500, bank: 6400, cash: 1000 });
    const report = commercialReport(current, "2026-02-02");
    expect(report).toMatchObject({ receivable: 25000, payable: 13500, bank: 500, cash: 0, receivableDifference: 0, payableDifference: 0 });
    expect([...report.taxChecks, ...report.advanceChecks].map(item => item.difference)).toEqual([0,0,0,0,0,0]);
    expect(partyStatement(current, supplier, "2026-02-02").at(-1)?.balance).toBe(13500);
    const ledger = await readPilotWorkspace(owner.id, company.id, { report: "trial", period: pilot.id });
    expect(ledger.report?.summary).toMatchObject({ net: "100.00", assets: "275.00", liabilities: "165.00", equity: "110.00", reconciled: true });

    const disputed = (reference: string) => create({ kind: "receipt", reference, date: "2026-02-03", treasury: "bank",
      allocations: [{ invoiceId: sale, amount: "75" }] });
    const [first, second] = await Promise.all([disputed("race-a"), disputed("race-b")]);
    for (const id of [first, second]) { await advance(id, "submit"); await advance(id, "approve", reviewer.id); }
    const submitted = await Promise.allSettled([advance(first, "post"), advance(second, "post")]);
    expect(submitted.map(item => item.status).sort()).toEqual(["fulfilled", "rejected"]);
    const loser = (await find(first)).journal.status === "POSTED" ? second : first;
    expect((await find(loser)).journal.status).toBe("APPROVED");
    await advance(loser, "return", reviewer.id);
    await advance(loser, "discard");
    expect((await state()).commercial?.[company.id].documents.some(item => item.id === loser)).toBe(false);

    const tasked = await create({ ...invoice("sale", "TASK-SALE", customer), date: "2026-02-04" });
    await advance(tasked, "submit");
    const request = (workflow: NonNullable<Parameters<typeof reviewCommercialOffice>[2]["workflow"]>, note = "Synthetic evidence") =>
      reviewCommercialOffice(reviewer.id, office.id, { requestId: randomUUID(), companyId: company.id, documentId: tasked, done: false, note, workflow });
    await request({ action: "assign", version: 0, assigneeId: reviewer.id, dueAt: "2026-02-12", priority: "HIGH", description: "Match the fictional invoice" });
    await expect(request({ action: "start", version: 0 })).rejects.toMatchObject({ code: "STALE" });
    await request({ action: "start", version: 1 });
    await request({ action: "request-correction", version: 2 }, "Synthetic evidence required");
    await request({ action: "start", version: 3 });
    await request({ action: "resolve", version: 4 }, "Synthetic correction evidence checked");
    expect((await readCommercialOffice(reviewer.id, office.id)).clients[0].pending.find(row => row.commercialId === tasked)?.task)
      .toMatchObject({ status: "RESOLVED", done: true, version: 5, priority: "HIGH", resolution: "Synthetic correction evidence checked" });
    await advance(tasked, "return", reviewer.id);
    await advance(tasked, "discard");

    await db.officeCompanyEngagement.update({ where: { id: assignment.id }, data: { status: "REVOKED", revokedAt: new Date() } });
    expect((await readCommercialOffice(reviewer.id, office.id)).clients).toEqual([]);
    await expect(readCommercialPilot(reviewer.id, company.id)).rejects.toMatchObject({ status: 404 });
    await expect(reviewCommercialOffice(reviewer.id, office.id, comment)).rejects.toMatchObject({ status: 404 });
    await executePilotCommand(scope, { action: "close", periodId: pilot.id });
    await expect(create({ kind: "transfer", reference: "period closed", date: "2026-02-05", amount: "1", treasury: "bank" })).rejects.toMatchObject({ code: "CLOSED" });
  }, 40_000);
});
