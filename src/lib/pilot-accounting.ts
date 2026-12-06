import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { currencies, toMinor, type PilotCommand } from "@/application/pilot/contracts";
import { pilotCapabilities, PilotError } from "@/lib/pilot-access";
import { guardFinanceJournal } from "./pilot-finance-journal";
import { assertCompanyWideBranchAccess } from "./pilot-finance-access";

const zero = BigInt(0);
type Tx = Prisma.TransactionClient;
type Scope = { organizationId: string; actorUserId: string; request?: Request };
type InputLine = { accountId: string; debitMinor: bigint; creditMinor: bigint };
const asDate = (value: string) => new Date(value + "T00:00:00.000Z");
const key = (organizationId: string, id: string) => ({ organizationId_id: { organizationId, id } });
const reject = (code: string, status = 409): never => { throw new PilotError(code, status); };

export async function lockPilotCompany(tx: Tx, organizationId: string) {
  const [company] = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Organization" WHERE id=${organizationId}::uuid AND type='COMMERCIAL_COMPANY' AND "deletedAt" IS NULL FOR UPDATE
  `;
  if (!company) return reject("NOT_FOUND", 404);
}

function audit(tx: Tx, scope: Scope, action: string, entityType: string, entityId: string, metadata?: Record<string, string | number | boolean | null>) {
  return writeAudit({ ...scope, client: tx, action: "PILOT_" + action, entityType, entityId, metadata });
}

async function periodFor(tx: Tx, organizationId: string, date: Date) {
  const book = await tx.pilotBook.findUnique({ where: { organizationId } });
  if (!book || (book.openingDate && date < book.openingDate)) return reject("BEFORE_BOOK");
  const period = await tx.pilotPeriod.findFirst({ where: { organizationId, startsAt: { lte: date }, endsAt: { gte: date } } });
  if (!period || period.closedAt) return reject("PERIOD_CLOSED");
  return period;
}

async function activeDocument(tx: Tx, organizationId: string, documentId: string) {
  // Coordinate attachment with the retention trigger on CompanyDocument.
  const document = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT d.id FROM "CompanyDocument" d JOIN "FileAsset" f ON f.id=d."fileAssetId"
    WHERE d.id=${documentId}::uuid AND d."organizationId"=${organizationId}::uuid
      AND f."organizationId"=d."organizationId" AND d."deletedAt" IS NULL AND f."deletedAt" IS NULL
    FOR UPDATE OF d
  `;
  if (!document.length) return reject("DOCUMENT_UNAVAILABLE", 400);
}

async function validateLines(tx: Tx, organizationId: string, lines: InputLine[], requireBalance: boolean) {
  const ids = [...new Set(lines.map(line => line.accountId))];
  const allowed = await tx.pilotAccount.count({ where: { organizationId, id: { in: ids }, active: true, postable: true } });
  if (allowed !== ids.length) return reject("ACCOUNT_UNAVAILABLE", 400);
  let debit = zero, credit = zero;
  for (const line of lines) {
    if (!((line.debitMinor > zero && line.creditMinor === zero) || (line.creditMinor > zero && line.debitMinor === zero))) return reject("INVALID_LINE", 400);
    debit += line.debitMinor;
    credit += line.creditMinor;
  }
  if (requireBalance && (ids.length < 2 || debit !== credit || debit === zero)) return reject("UNBALANCED", 400);
}

function lineRows(organizationId: string, lines: InputLine[]) {
  return lines.map((line, index) => ({ ...line, organizationId, position: index + 1 }));
}

export async function executePilotCommand(scope: Scope, command: PilotCommand) {
  const { organizationId, actorUserId } = scope;
  return db.$transaction(async tx => {
    // A tenant-scoped lock serializes period, account, attachment and posting changes.
    await lockPilotCompany(tx, organizationId);
    const grants = await pilotCapabilities(tx, actorUserId, organizationId);
    await assertCompanyWideBranchAccess(tx, organizationId, actorUserId);
    const action = command.action;
    const control = ["setup", "period", "close", "account", "accountState", "post", "reverse"].includes(action);
    const review = ["approve", "reject", "documentReview"].includes(action);
    if ((control && !grants.control) || (review && !grants.review) || (!control && !review && !grants.draft)) return reject("FORBIDDEN", 403);

    if (action === "documentReview") {
      if (!grants.documents) return reject("FORBIDDEN", 403);
      await activeDocument(tx, organizationId, command.documentId);
      const values = { status: command.status, reviewerId: actorUserId };
      await tx.pilotDocumentReview.upsert({ where: { documentId: command.documentId },
        create: { organizationId, documentId: command.documentId, ...values }, update: values });
      await audit(tx, scope, "DOCUMENT_REVIEWED", "CompanyDocument", command.documentId, { status: command.status, note: command.note });
      return { id: command.documentId, status: command.status };
    }

    const book = await tx.pilotBook.findUnique({ where: { organizationId } });
    if (action === "setup" || action === "period") {
      const startsAt = asDate(command.start), endsAt = asDate(command.end);
      if (endsAt < startsAt || endsAt.getTime() - startsAt.getTime() > 366 * 86_400_000) return reject("INVALID_PERIOD", 400);
      if (action === "setup") {
        if (book) return reject("BOOK_EXISTS");
        const settings = await tx.companyAccountingSettings.findUnique({ where: { organizationId } });
        if (!settings || !(currencies as readonly string[]).includes(settings.baseCurrency)) return reject("CONFIGURE_CURRENCY", 400);
        const openingDate = settings.openingBalanceDate;
        if (openingDate && (openingDate < startsAt || openingDate > endsAt)) return reject("OPENING_DATE_OUTSIDE_PERIOD", 400);
        await tx.pilotBook.create({ data: { organizationId, currency: settings.baseCurrency, openingDate } });
      } else if (!book) return reject("BOOK_REQUIRED");
      const overlaps = await tx.pilotPeriod.count({ where: { organizationId, startsAt: { lte: endsAt }, endsAt: { gte: startsAt } } });
      if (overlaps) return reject("OVERLAPPING_PERIOD");
      const period = await tx.pilotPeriod.create({ data: { organizationId, name: command.name, startsAt, endsAt } });
      await audit(tx, scope, action === "setup" ? "BOOK_STARTED" : "PERIOD_CREATED", "PilotPeriod", period.id);
      return { id: period.id };
    }
    if (!book) return reject("BOOK_REQUIRED");

    if (action === "close") {
      const period = await tx.pilotPeriod.findUnique({ where: key(organizationId, command.periodId) });
      if (!period) return reject("NOT_FOUND", 404);
      if (period.closedAt) return { id: period.id };
      const pending = await tx.pilotJournal.count({ where: { organizationId, periodId: period.id, status: { in: ["SUBMITTED", "APPROVED"] } } });
      if (pending) return reject("PENDING_JOURNALS");
      await tx.pilotPeriod.update({ where: key(organizationId, period.id), data: { closedAt: new Date(), closedById: actorUserId } });
      await audit(tx, scope, "PERIOD_CLOSED", "PilotPeriod", period.id);
      return { id: period.id };
    }
    if (action === "account") {
      const { code, name, parentId, normalSide, postable } = command;
      if (parentId) {
        const parent = await tx.pilotAccount.findUnique({ where: key(organizationId, parentId) });
        if (!parent || parent.postable || !parent.active || parent.class !== command.class) return reject("INVALID_PARENT", 400);
      }
      const account = await tx.pilotAccount.create({ data: { organizationId, code, name, parentId, normalSide, postable, class: command.class } });
      await audit(tx, scope, "ACCOUNT_CREATED", "PilotAccount", account.id);
      return { id: account.id };
    }
    if (action === "accountState") {
      const account = await tx.pilotAccount.findUnique({ where: key(organizationId, command.accountId) });
      if (!account) return reject("NOT_FOUND", 404);
      if (account.active === command.active) return { id: account.id };
      await tx.pilotAccount.update({ where: key(organizationId, account.id), data: { active: command.active } });
      await audit(tx, scope, "ACCOUNT_STATE", "PilotAccount", account.id, { active: command.active });
      return { id: account.id };
    }
    if (action === "draft" || action === "edit") {
      const { description, documentId, reference } = command;
      const date = asDate(command.date);
      const period = await periodFor(tx, organizationId, date);
      if (documentId) {
        if (!grants.documents) return reject("FORBIDDEN", 403);
        await activeDocument(tx, organizationId, documentId);
      }
      const lines = command.lines.map(({ accountId, debit, credit }) => ({ accountId, debitMinor: toMinor(debit), creditMinor: toMinor(credit) }));
      await validateLines(tx, organizationId, lines, false);
      const details = { date, description, documentId, reference, periodId: period.id };
      if (action === "draft") {
        const draft = await tx.pilotJournal.create({ data: { ...details, organizationId, createdById: actorUserId } });
        await tx.pilotJournalLine.createMany({ data: lineRows(organizationId, lines).map(line => ({ ...line, journalId: draft.id })) });
        await audit(tx, scope, "DRAFT_CREATED", "PilotJournal", draft.id);
        return { id: draft.id, status: draft.status, version: draft.version };
      }
      const draft = await tx.pilotJournal.findUnique({ where: key(organizationId, command.journalId) });
      if (!draft) return reject("NOT_FOUND", 404);
      await guardFinanceJournal(tx, organizationId, draft.id, "edit", actorUserId, !grants.directMembership);
      if (await tx.pilotCommercialDocument.findUnique({ where: { organizationId_journalId: { organizationId, journalId: draft.id } }, select: { id: true } })) return reject("COMMERCIAL_WORKFLOW");
      if (draft.createdById !== actorUserId) return reject("FORBIDDEN", 403);
      if (!["DRAFT", "REJECTED"].includes(draft.status) || draft.reversalOfId || draft.version !== command.version) return reject("STALE_JOURNAL");
      await tx.pilotJournalLine.deleteMany({ where: { organizationId, journalId: draft.id } });
      await tx.pilotJournalLine.createMany({ data: lineRows(organizationId, lines).map(line => ({ ...line, journalId: draft.id })) });
      const updated = await tx.pilotJournal.update({ where: key(organizationId, draft.id), data: { ...details, status: "DRAFT", reviewedById: null, version: { increment: 1 } } });
      await audit(tx, scope, "DRAFT_EDITED", "PilotJournal", draft.id, { version: updated.version });
      return { id: draft.id, status: updated.status, version: updated.version };
    }

    const entry = await tx.pilotJournal.findUnique({ where: key(organizationId, command.journalId),
      include: { lines: { orderBy: { position: "asc" } } } });
    if (!entry) return reject("NOT_FOUND", 404);
    if (await tx.pilotCommercialDocument.findUnique({ where: { organizationId_journalId: { organizationId, journalId: entry.id } }, select: { id: true } })) return reject("COMMERCIAL_WORKFLOW");
    if (action === "reverse") {
      await guardFinanceJournal(tx, organizationId, entry.id, "reverse", actorUserId, !grants.directMembership);
      if (entry.status !== "POSTED" || entry.reversalOfId) return reject("NOT_REVERSIBLE");
      const date = asDate(command.date);
      const existing = await tx.pilotJournal.findFirst({ where: { organizationId, reversalOfId: entry.id, status: { not: "REJECTED" } } });
      if (existing) {
        if (existing.date.getTime() !== date.getTime() || existing.description !== command.description) return reject("REVERSAL_EXISTS");
        return { id: existing.id, status: existing.status, version: existing.version, idempotent: true };
      }
      if (date < entry.date) return reject("REVERSAL_BEFORE_ORIGINAL", 400);
      const period = await periodFor(tx, organizationId, date);
      const lines = entry.lines.map(line => ({ accountId: line.accountId, debitMinor: line.creditMinor, creditMinor: line.debitMinor }));
      await validateLines(tx, organizationId, lines, true);
      const reversal = await tx.pilotJournal.create({ data: {
        organizationId, periodId: period.id, date, reference: "REV-" + crypto.randomUUID().toUpperCase(),
        createdById: actorUserId, reversalOfId: entry.id, description: command.description,
      } });
      await tx.pilotJournalLine.createMany({ data: lineRows(organizationId, lines).map(line => ({ ...line, journalId: reversal.id })) });
      await audit(tx, scope, "REVERSAL_DRAFT", "PilotJournal", reversal.id, { original: entry.id });
      return { id: reversal.id, status: reversal.status, version: reversal.version };
    }
    if (action === "post" && entry.status === "POSTED") return { id: entry.id, status: entry.status, version: entry.version, idempotent: true };
    if (entry.version !== command.version) return reject("STALE_JOURNAL");
    if (action === "submit" && entry.createdById !== actorUserId) return reject("FORBIDDEN", 403);
    if ((action === "approve" || action === "reject") && entry.createdById === actorUserId) return reject("SELF_APPROVAL", 403);
    const current = action === "submit" ? "DRAFT" : action === "post" ? "APPROVED" : "SUBMITTED";
    if (entry.status !== current) return reject("INVALID_TRANSITION");
    if (action !== "reject") {
      await periodFor(tx, organizationId, entry.date);
      await validateLines(tx, organizationId, entry.lines, true);
    }
    if (action === "post" && (!entry.reviewedById || entry.reviewedById === entry.createdById)) return reject("APPROVAL_REQUIRED");
    await guardFinanceJournal(tx, organizationId, entry.id, "workflow", actorUserId, !grants.directMembership);
    if (entry.reversalOfId) await guardFinanceJournal(tx, organizationId, entry.reversalOfId,
      action === "post" ? "reverse" : "workflow", actorUserId, !grants.directMembership);
    const status = action === "submit" ? "SUBMITTED" : action === "approve" ? "APPROVED" : action === "reject" ? "REJECTED" : "POSTED";
    const updated = await tx.pilotJournal.update({ where: key(organizationId, entry.id), data: {
      status, version: { increment: 1 },
      ...(action === "approve" || action === "reject" ? { reviewedById: actorUserId } : {}),
      ...(action === "post" ? { postedById: actorUserId, postedAt: new Date() } : {}),
    } });
    await audit(tx, scope, "JOURNAL_" + status, "PilotJournal", entry.id,
      { version: updated.version, ...("note" in command && command.note ? { note: command.note } : {}) });
    return { id: updated.id, status: updated.status, version: updated.version };
  }, { timeout: 15_000 });
}
