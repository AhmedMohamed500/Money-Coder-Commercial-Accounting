import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { start } from "local-postgres/tmp";

const root = process.cwd();
assert.ok(!(await readdir(root)).some(name => name === ".env" || (name.startsWith(".env.") && name !== ".env.example")));
await mkdir(path.join(root, ".cache"), { recursive: true });
const fixture = await mkdtemp(path.join(root, ".cache", "commercial-migration-"));
const v52 = process.argv.includes("--v52");
const v51 = v52 || process.argv.includes("--v51");
const inventoryUpgrade = v51 || process.argv.includes("--v5");
const migration = v52 ? "20261205040000_trade_operations_v52" : v51 ? "20261205030000_stock_groups_v51" : inventoryUpgrade ? "20261205020000_inventory_v5" : "20261205010000_commercial_v41";
const host = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(?:PATH|PATHEXT|SYSTEMROOT|WINDIR|SYSTEMDRIVE|COMSPEC|USERPROFILE|HOME|TEMP|TMP|TMPDIR)$/i.test(name)));
let postgres, db;

function migrate(schema, dsn) {
  assert.equal(new URL(dsn).hostname, "127.0.0.1");
  const result = spawnSync(process.execPath, [path.join(root, "node_modules", "prisma", "build", "index.js"), "migrate", "deploy", "--schema", schema],
    { cwd: root, env: { ...host, DATABASE_URL: dsn }, stdio: "inherit" });
  if (result.error) throw result.error;
  assert.equal(result.status, 0);
}

try {
  const pending = (name) => /^\d{14}_/.test(name) && name >= migration;
  await cp(path.join(root, "prisma"), path.join(fixture, "prisma"), { recursive: true, filter: source => !pending(path.basename(source)) });
  postgres = await start({ host: "127.0.0.1", timeout: 0, prewarm: false, postgresOptions: process.platform === "win32" ? "-c unix_socket_directories=" : undefined,
    postgres: { version: "17", strategy: "prefer-download", cacheDir: process.env.CLIENT_STAGING_PG_CACHE ?? path.join(root, ".cache", "local-postgres") } });
  migrate(path.join(fixture, "prisma", "schema.prisma"), postgres.dsn);
  db = new PrismaClient({ datasourceUrl: postgres.dsn });
  const existing = await db.$transaction(async tx => {
    const createUser = () => tx.user.create({ data: { email: `${randomUUID()}@migration-fixture.test`, displayName: "Synthetic migration user", passwordHash: "fixture" } });
    const author = await createUser(), reviewer = await createUser();
    const organization = await tx.organization.create({ data: { type: "COMMERCIAL_COMPANY", legalName: "Existing synthetic Pilot business", createdById: author.id,
      memberships: { create: { userId: author.id, role: "COMPANY_OWNER" } } } });
    const organizationId = organization.id;
    const period = await tx.pilotPeriod.create({ data: { name: "Existing period", startsAt: new Date("2026-01-01"), endsAt: new Date("2026-12-31"),
      book: { create: { currency: "EGP", openingDate: new Date("2026-01-01"), organization: { connect: { id: organizationId } } } } } });
    const debit = await tx.pilotAccount.create({ data: { organizationId, code: "100", name: "Synthetic cash", class: "ASSET", normalSide: "DEBIT" } });
    const credit = await tx.pilotAccount.create({ data: { organizationId, code: "300", name: "Synthetic capital", class: "EQUITY", normalSide: "CREDIT" } });
    if (inventoryUpgrade) {
      await tx.pilotCommercialBook.create({ data: { organizationId, rateBps: 800, accounts: { cash: debit.id } } });
      await tx.pilotCommercialParty.create({ data: { organizationId, id: randomUUID(), kind: "supplier", name: "Legacy supplier", nameKey: "legacy supplier" } });
    }
    const journal = await tx.pilotJournal.create({ data: { organizationId, periodId: period.id, reference: "PRE-V41-POSTED", date: new Date("2026-01-02"),
      description: "Existing synthetic posted journal", createdById: author.id } });
    await tx.pilotJournalLine.createMany({ data: [{ organizationId, journalId: journal.id, accountId: debit.id, position: 1, debitMinor: 1234, creditMinor: 0 },
      { organizationId, journalId: journal.id, accountId: credit.id, position: 2, debitMinor: 0, creditMinor: 1234 }] });
    await tx.pilotJournal.update({ where: { id: journal.id }, data: { status: "SUBMITTED" } });
    await tx.pilotJournal.update({ where: { id: journal.id }, data: { status: "APPROVED", reviewedById: reviewer.id } });
    return tx.pilotJournal.update({ where: { id: journal.id }, data: { status: "POSTED", postedById: author.id, postedAt: new Date() }, include: { lines: { orderBy: { position: "asc" } } } });
  });
  const before = inventoryUpgrade ? await db.pilotCommercialBook.findUniqueOrThrow({ where: { organizationId: existing.organizationId }, include: { parties: true } }) : null;
  let legacyDocument;
  if (v51) {
    const organizationId = existing.organizationId;
    const office = await db.organization.create({ data: { type: "ACCOUNTING_OFFICE", legalName: "Legacy fixture office", createdById: existing.createdById } });
    legacyDocument = await db.pilotCommercialDocument.create({ data: { organizationId, id: randomUUID(), journalId: existing.id,
      kind: "purchase", reference: "LEGACY-DOC", referenceKey: "purchase::legacy-doc", date: existing.date, netMinor: 1234,
      taxMinor: 0, appliedMinor: 0, taxDetails: {} }, select: { id: true, organizationId: true, netMinor: true } });
    if (v52) {
      await db.pilotCommercialReviewTask.create({ data: { organizationId, documentId: legacyDocument.id, officeId: office.id, done: true, status: "RESOLVED" } });
    } else {
      await db.$executeRaw`INSERT INTO "PilotCommercialReviewTask" ("organizationId", "documentId", "officeId", "done", "updatedAt")
        VALUES (${organizationId}::uuid, ${legacyDocument.id}::uuid, ${office.id}::uuid, TRUE, now())`;
    }
  }
  migrate(path.join(root, "prisma", "schema.prisma"), postgres.dsn);
  const retained = await db.pilotJournal.findUniqueOrThrow({ where: { id: existing.id }, include: { lines: { orderBy: { position: "asc" } } } });
  assert.deepEqual(retained, existing);
  assert.equal(await db.pilotCommercialBook.count(), inventoryUpgrade ? 1 : 0);
  if (inventoryUpgrade) {
    assert.deepEqual(await db.pilotCommercialBook.findUniqueOrThrow({ where: { organizationId: existing.organizationId }, include: { parties: true } }), before);
    assert.equal(await db.pilotInventoryBook.count(), 0);
    assert.equal(await db.pilotStockEvent.count(), 0);
  }
  assert.equal(await db.pilotCommercialDocument.count(), v51 ? 1 : 0);
  if (legacyDocument) {
    const task = await db.pilotCommercialReviewTask.findFirstOrThrow({ where: { documentId: legacyDocument.id } });
    assert.equal(task.status, "RESOLVED");
    assert.equal(task.done, true);
    assert.equal(task.version, 0);
    if (v52) {
      assert.equal(await db.pilotImportBatch.count(), 0);
      console.log("PASS: V5.2 adds import persistence while preserving an existing V5.1 office review and source document");
    } else console.log("PASS: V5.1 preserved an existing completed office review and its source document");
  }
  assert.equal(await db.organizationMembership.count({ where: { organizationId: existing.organizationId, role: "COMPANY_OWNER" } }), 1);
  console.log("PASS: " + (inventoryUpgrade ? "V5 adds inventory tables after V4.1 while preserving the existing commercial book, supplier" : "V4.1 applied after the Pilot migrations with an existing organization, membership, chart") + " and the original posted journal for 12.34 EGP");
} finally {
  await db?.$disconnect();
  await postgres?.stop({ force: true });
  await rm(fixture, { recursive: true, force: true, maxRetries: 3 });
}
