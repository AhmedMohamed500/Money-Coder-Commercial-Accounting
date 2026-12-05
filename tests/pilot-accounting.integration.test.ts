import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executePilotCommand } from "@/lib/pilot-accounting";
import { readPilotWorkspace, reportCsv } from "@/lib/pilot-reporting";
import { pilotCommand, type PilotCommand } from "@/application/pilot/contracts";

describe.skipIf(process.env.RUN_DB_TESTS !== "1")("persistent accounting pilot", () => {
  beforeAll(() => {
    expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
  });

  it("persists, reconciles, reverses, preserves evidence, and rolls back under isolated tenant grants", async () => {
    const fixture = async (type: "COMMERCIAL_COMPANY" | "ACCOUNTING_OFFICE", role: "COMPANY_OWNER" | "OFFICE_OWNER") => {
      const user = await db.user.create({ data: { email: randomUUID() + "@pilot.test", passwordHash: "synthetic", displayName: "Pilot fixture", emailVerifiedAt: new Date() } });
      const organization = await db.organization.create({ data: { legalName: "Synthetic " + randomUUID(), type, createdById: user.id,
        memberships: { create: { userId: user.id, role } } } });
      return { user: user.id, organization: organization.id };
    };
    const owner = await fixture("COMMERCIAL_COMPANY", "COMPANY_OWNER");
    const other = await fixture("COMMERCIAL_COMPANY", "COMPANY_OWNER");
    const office = await fixture("ACCOUNTING_OFFICE", "OFFICE_OWNER");
    const organizationId = owner.organization;
    for (const actor of [owner, other]) await db.companyAccountingSettings.create({ data: { organizationId: actor.organization,
      baseCurrency: "EGP", openingBalanceDate: new Date("2026-01-01") } });
    const operate = (actorUserId: string, input: PilotCommand, target = organizationId) =>
      executePilotCommand({ actorUserId, organizationId: target }, pilotCommand.parse(input));
    const companyAction = (input: PilotCommand) => operate(owner.user, input);
    const period = { action: "setup" as const, name: "2026 January", start: "2026-01-01", end: "2026-01-31" };
    const jan = await companyAction(period);
    await operate(other.user, period, other.organization);
    await expect(companyAction({ action: "period", name: "Overlapping", start: "2026-01-31", end: "2026-02-02" })).rejects.toMatchObject({ code: "OVERLAPPING_PERIOD" });
    const account = (code: string, name: string, type: "ASSET" | "REVENUE" | "EXPENSE", postable = true, parentId: string | null = null) => ({
      action: "account" as const, code, name, class: type, normalSide: type === "REVENUE" ? "CREDIT" as const : "DEBIT" as const, postable, parentId,
    });
    const parent = await companyAction(account("100", "Assets", "ASSET", false));
    const cash = await companyAction(account("101", "Cash", "ASSET", true, parent.id));
    const sales = await companyAction(account("400", "Sales", "REVENUE"));
    const expense = await companyAction(account("500", "Expenses", "EXPENSE"));
    const foreign = await operate(other.user, account("101", "Other company cash", "ASSET"), other.organization);
    await expect(readPilotWorkspace(other.user, organizationId, { report: "trial" })).rejects.toMatchObject({ status: 404 });
    const member = await db.organizationMembership.findUniqueOrThrow({ where: { userId_organizationId: { userId: office.user, organizationId: office.organization } } });
    const permissions = ["organization:view", "documents:view", "accounting:view", "accounting:review"];
    const engagement = await db.officeCompanyEngagement.create({ data: { officeOrganizationId: office.organization,
      companyOrganizationId: organizationId, requestedById: office.user, status: "ACTIVE", permissions } });
    await expect(readPilotWorkspace(office.user, organizationId, { report: "dashboard" })).rejects.toMatchObject({ status: 404 });
    await db.engagementStaff.create({ data: { engagementId: engagement.id, membershipId: member.id, userId: office.user, permissions } });
    const asset = await db.fileAsset.create({ data: { organizationId, uploadedById: owner.user, kind: "OTHER", originalName: "synthetic.pdf",
      storageKey: "fixture/" + randomUUID(), mimeType: "application/pdf", sizeBytes: 100, sha256: "0".repeat(64), storageProvider: "test-memory" } });
    const document = await db.companyDocument.create({ data: { organizationId, fileAssetId: asset.id, title: "Synthetic invoice", category: "OTHER" } });
    await operate(office.user, { action: "documentReview", documentId: document.id, status: "REVIEWED", note: "Checked synthetic evidence" });
    const entry = (reference: string, debitAccount: string, creditAccount: string, debit: string, credit: string, documentId: string | null = null) => ({
      action: "draft" as const, reference, date: "2026-01-15", description: "=Synthetic text", documentId,
      lines: [{ accountId: debitAccount, debit, credit: "0" }, { accountId: creditAccount, debit: "0", credit }],
    });
    await expect(companyAction(entry("CROSS", foreign.id, sales.id, "1", "1"))).rejects.toMatchObject({ code: "ACCOUNT_UNAVAILABLE" });
    await expect(companyAction(entry("GROUP", parent.id, sales.id, "1", "1"))).rejects.toMatchObject({ code: "ACCOUNT_UNAVAILABLE" });
    await expect(operate(other.user, { action: "documentReview", documentId: document.id, status: "REVIEWED", note: "Cross tenant" }, other.organization))
      .rejects.toMatchObject({ code: "DOCUMENT_UNAVAILABLE" });
    const draft = await companyAction(entry("SALE-1", cash.id, sales.id, "120.10", "120.00", document.id));
    await expect(companyAction({ action: "submit", journalId: draft.id, version: 1 })).rejects.toMatchObject({ code: "UNBALANCED" });
    await companyAction({ ...entry("SALE-1", cash.id, sales.id, "120.10", "120.10", document.id), action: "edit", journalId: draft.id, version: 1 });
    await expect(db.companyDocument.update({ where: { id: document.id }, data: { deletedAt: new Date() } })).rejects.toThrow();
    await companyAction({ action: "submit", journalId: draft.id, version: 2 });
    await expect(companyAction({ action: "approve", journalId: draft.id, version: 3 })).rejects.toMatchObject({ code: "SELF_APPROVAL" });
    await operate(office.user, { action: "approve", journalId: draft.id, version: 3, note: "Approved synthetic sale" });
    await expect(operate(office.user, { action: "post", journalId: draft.id, version: 4 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.$executeRawUnsafe(`CREATE FUNCTION pilot_test_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.action='PILOT_JOURNAL_POSTED' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$`);
    await db.$executeRawUnsafe('CREATE TRIGGER pilot_test_reject_audit BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION pilot_test_reject_audit()');
    try {
      await expect(companyAction({ action: "post", journalId: draft.id, version: 4 })).rejects.toThrow();
      expect(await db.pilotJournal.findUnique({ where: { id: draft.id } })).toMatchObject({ status: "APPROVED", version: 4, postedAt: null });
      expect((await readPilotWorkspace(owner.user, organizationId, { report: "income" })).report?.summary.revenue).toBe("0.00");
    } finally {
      await db.$executeRawUnsafe('DROP TRIGGER pilot_test_reject_audit ON "AuditEvent"');
      await db.$executeRawUnsafe("DROP FUNCTION pilot_test_reject_audit()");
    }
    const concurrent = await Promise.all([1, 2].map(() => companyAction({ action: "post", journalId: draft.id, version: 4 })));
    expect(concurrent.filter(result => "idempotent" in result)).toHaveLength(1);
    expect(await db.auditEvent.count({ where: { organizationId, entityId: draft.id, action: "PILOT_JOURNAL_POSTED" } })).toBe(1);
    await expect(db.pilotJournal.update({ where: { id: draft.id }, data: { description: "Mutated after posting" } })).rejects.toThrow();
    await expect(db.pilotJournalLine.deleteMany({ where: { journalId: draft.id } })).rejects.toThrow();

    const post = async (id: string) => {
      await companyAction({ action: "submit", journalId: id, version: 1 });
      await operate(office.user, { action: "approve", journalId: id, version: 2 });
      return companyAction({ action: "post", journalId: id, version: 3 });
    };
    const cost = await companyAction(entry("EXP-1", expense.id, cash.id, "20.05", "20.05"));
    await post(cost.id);
    const income = await readPilotWorkspace(owner.user, organizationId, { report: "income", period: jan.id });
    expect(income.report?.summary).toMatchObject({ revenue: "120.10", expenses: "20.05", net: "100.05", assets: "100.05", equity: "100.05", reconciled: true });
    const ledger = await readPilotWorkspace(owner.user, organizationId, { report: "ledger", period: jan.id, account: cash.id });
    expect(ledger.report?.rows.map(row => row.cells[6].value)).toEqual(["-20.05", "100.05"]);
    expect(reportCsv(ledger.report!)).toContain('"\'=Synthetic text"');
    const reverse = { action: "reverse" as const, journalId: cost.id, date: "2026-01-16", description: "Reverse synthetic expense" };
    const reversal = await companyAction(reverse);
    expect(await companyAction(reverse)).toMatchObject({ id: reversal.id, idempotent: true });
    await post(reversal.id);
    const position = await readPilotWorkspace(owner.user, organizationId, { report: "position", period: jan.id });
    expect(position.report?.summary).toMatchObject({ net: "120.10", assets: "120.10", equity: "120.10", reconciled: true });

    await companyAction({ action: "close", periodId: jan.id });
    await expect(companyAction(entry("CLOSED", cash.id, sales.id, "1", "1"))).rejects.toMatchObject({ code: "PERIOD_CLOSED" });
    const feb = await companyAction({ action: "period", name: "February", start: "2026-02-01", end: "2026-02-28" });
    const trial = await readPilotWorkspace(owner.user, organizationId, { report: "trial", period: feb.id });
    expect(trial.report?.summary).toMatchObject({ revenue: "0.00", net: "0.00", assets: "120.10", reconciled: true });
    await db.officeCompanyEngagement.update({ where: { id: engagement.id }, data: { status: "REVOKED", revokedAt: new Date() } });
    await expect(readPilotWorkspace(office.user, organizationId, { report: "dashboard" })).rejects.toMatchObject({ status: 404 });
    await expect(operate(office.user, { action: "documentReview", documentId: document.id, status: "REVIEWED", note: "Revoked" })).rejects.toMatchObject({ status: 404 });
  }, 40_000);
});
