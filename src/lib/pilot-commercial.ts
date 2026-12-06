import { createHash } from "node:crypto";
import type { PilotJournalStatus, Prisma } from "@prisma/client";
import type { z } from "zod";
import type { commercialRequest } from "@/application/pilot/commercial-contracts";
import { commercialBook, commercialEntry, runCommercialAction } from "@/application/public-trial/commercial";
import type { CommercialDocument, CompanyCommercialBook, PartyKind } from "@/application/public-trial/commercial-types";
import { emptyTrial, TrialError, type Trial } from "@/application/public-trial/ledger";
import { inventoryBook, stockBalances, type InventoryBook, type StockEvent } from "@/application/public-trial/inventory";
import type { Account } from "@/domain/demo/types";
import { db } from "./db";
import { writeAudit } from "./audit";
import { lockPilotCompany } from "./pilot-accounting";
import { pilotCapabilities, PilotError } from "./pilot-access";
import { assertCompanyWideBranchAccess } from "./pilot-finance-access";
import { guardFinanceJournal } from "./pilot-finance-journal";
import { authorizeStockCommand, canReadFullInventory, warehousePermissions } from "./pilot-stock-access";
import { organizationGrants } from "./auth";
import { operationLimits } from "@/application/public-trial/operation-limits";

type Tx = Prisma.TransactionClient;
type Payload = z.infer<typeof commercialRequest>;
type Scope = { organizationId: string; actorUserId: string; request?: Request };
type OrderActors = Record<string, { author: string; reviewer?: string }>;
const day = (date: Date) => date.toISOString().slice(0, 10);
const date = (value: string) => new Date(`${value}T00:00:00.000Z`);
const storedStatus = { DRAFT: "DRAFT", SUBMITTED: "PENDING_APPROVAL", APPROVED: "APPROVED", REJECTED: "DRAFT", POSTED: "POSTED" } as const;
const groups = { ASSET: "CURRENT_ASSET", LIABILITY: "CURRENT_LIABILITY", EQUITY: "EQUITY", REVENUE: "REVENUE", EXPENSE: "OPERATING_EXPENSE" } as const;
const docKey = (organizationId: string, id: string) => ({ organizationId_id: { organizationId, id } });
const fail = (code: string, status = 409): never => { throw new PilotError(code, status); };

function minor(value: bigint) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0 || number > 10_000_000_000) fail("COMMERCIAL_RANGE", 422);
  return number;
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

export async function loadCommercialPilot(tx: Tx, organizationId: string, name: string) {
  const [pilot, stored] = await Promise.all([
    tx.pilotBook.findUnique({ where: { organizationId }, include: { periods: { orderBy: { startsAt: "asc" } }, accounts: true } }),
    tx.pilotCommercialBook.findUnique({ where: { organizationId }, include: { parties: { orderBy: { name: "asc" } }, documents: { where: { archivedAt: null },
      orderBy: [{ date: "asc" }, { id: "asc" }], include: { items: { orderBy: { position: "asc" } }, allocations: true },
    }, inventory: { include: { events: { orderBy: { sequence: "asc" }, take: operationLimits.movements + 1 } } } } }),
  ]);
  const result = { state: emptyTrial(), pilot, orderActors: {} as OrderActors, mine: new Map<string, { createdById: string; reviewedById: string | null; status: PilotJournalStatus }>() };
  if (!pilot) return result;
  if (pilot.currency !== "EGP") return fail("COMMERCIAL_EGP_ONLY", 422);
  const { state } = result;
  const opening = pilot.openingDate ?? pilot.periods[0]?.startsAt;
  const latest = pilot.periods.at(-1)?.endsAt;
  if (!opening || !latest) return fail("BOOK_REQUIRED");
  state.companyId = organizationId;
  state.companies = [{ id: organizationId, name, activity: "", year: latest.getUTCFullYear(), openingDate: day(opening), currency: "EGP" }];
  state.financialPeriods = pilot.periods.map(item => ({ id: item.id, organizationId, name: item.name, startsAt: day(item.startsAt), endsAt: day(item.endsAt), status: item.closedAt ? "CLOSED" : "OPEN", reopeningRequiresApproval: true }));
  state.history = pilot.periods.flatMap(item => item.closedAt ? [
    { id: item.id, organizationId, entryId: item.id, action: "PERIOD_CLOSED", at: item.closedAt.toISOString() },
  ] : []);
  state.accounts = pilot.accounts.map(item => ({ id: item.id, organizationId, code: item.code, name: item.name, type: item.class,
    normalBalance: item.normalSide, contra: false, statementGroup: groups[item.class], statementSign: 1, level: 0,
    parentId: item.parentId ?? undefined, active: item.active, postingAllowed: item.postable, openingBalanceMinor: 0 } satisfies Account));
  if (!stored) return result;
  if (stored.inventory) {
    if (stored.inventory.events.length > operationLimits.movements) return fail("STOCK_RANGE", 422);
    const catalog = stored.inventory.catalog as unknown as Omit<InventoryBook, "events">;
    state.inventory = { [organizationId]: { ...catalog, events: stored.inventory.events.map(row => row.evidence as unknown as StockEvent) } };
    result.orderActors = stored.inventory.orderActors as unknown as OrderActors;
  }
  const accounts = stored.accounts as CompanyCommercialBook["accounts"];
  if (Object.values(accounts).some(id => !state.accounts.some(account => account.id === id))) return fail("COMMERCIAL_SETUP");
  const ids = stored.documents.map(item => item.journalId);
  const stock = inventoryBook(state);
  const control = new Set([...Object.values(accounts), ...(stock ? [stock.accounts.stock, ...stock.items.map(item => item.inventoryAccountId),
    ...Object.values(stock.tradeAccounts ?? {})] : [])]);
  const raw = await tx.pilotJournal.findMany({ where: { organizationId, OR: [{ id: { in: ids } },
    { status: "POSTED", lines: { some: { accountId: { in: [...control] } } } }] },
    include: { lines: { orderBy: { position: "asc" } } }, take: 5001 });
  if (raw.length > 5000) return fail("COMMERCIAL_RANGE", 422);
  const linked = new Set(ids);
  state.journals = raw.map(item => {
    const commercial = linked.has(item.id);
    if (commercial) result.mine.set(item.id, { status: item.status, reviewedById: item.reviewedById, createdById: item.createdById });
    return { id: item.id, organizationId, date: day(item.date), reference: item.reference, memo: commercial ? item.description : "",
      periodId: item.periodId, status: storedStatus[item.status], source: commercial ? "COMMERCIAL" : "MANUAL", revision: item.version,
      createdAt: item.createdAt.toISOString(), createdByRole: "COMPANY_ACCOUNTANT", postedAt: item.postedAt?.toISOString(),
      lines: item.lines.filter(line => commercial || control.has(line.accountId)).map(line => ({ id: `${item.id}:${line.position}`, accountId: line.accountId,
        debitMinor: minor(line.debitMinor), creditMinor: minor(line.creditMinor), description: "" })) };
  });
  state.commercial = { [organizationId]: { version: 1, accounts, rateBps: stored.rateBps,
    settlementTax: { receiptBps: stored.receiptBps, paymentBps: stored.paymentBps },
    parties: stored.parties.map(item => ({ id: item.id, kind: item.kind as PartyKind, name: item.name, termsDays: item.termsDays ?? undefined,
      creditLimitMinor: item.creditLimitMinor === null ? undefined : minor(item.creditLimitMinor) })),
    documents: stored.documents.map(item => {
      const details = item.taxDetails as Pick<CommercialDocument, "tax" | "treasury" | "side" | "withheldMinor" | "settlementRateBps" |
        "allocations" | "stock" | "group" | "operation" | "deferRefund" | "refundSourceId" | "refundAccount">;
      return { ...details, id: item.id, journalId: item.journalId, kind: item.kind as CommercialDocument["kind"], reference: item.reference, date: day(item.date),
        dueDate: item.dueDate ? day(item.dueDate) : undefined, partyId: item.partyId ?? undefined, invoiceId: item.sourceInvoiceId ?? undefined,
        advanceId: item.advanceId ?? undefined, reversalOfId: item.reversalOfId ?? undefined,
        netMinor: minor(item.netMinor), taxMinor: minor(item.taxMinor), appliedMinor: minor(item.appliedMinor),
        allocations: item.allocations.length ? item.allocations.map(row => ({ invoiceId: row.invoiceId, amountMinor: minor(row.amountMinor) })) : details.allocations,
        lines: item.items.length ? item.items.map(row => ({ description: row.description, units: row.units, priceMinor: minor(row.priceMinor), netMinor: minor(row.netMinor), taxMinor: minor(row.taxMinor) })) : undefined };
    }),
  } };
  return result;
}

export async function readCommercialPilot(userId: string, organizationId: string) {
  return db.$transaction(async tx => {
    const { organization, ...grants } = await pilotCapabilities(tx, userId, organizationId);
    await assertCompanyWideBranchAccess(tx,organizationId,userId);
    const { state, pilot, mine, orderActors } = await loadCommercialPilot(tx, organizationId, organization.tradeName || organization.legalName);
    if (!canReadFullInventory(state, userId, !grants.directMembership)) return fail("WAREHOUSE_VIEW_RESTRICTED", 403);
    const directMembers = grants.control ? await tx.organizationMembership.findMany({ where: {
      organizationId, status: "ACTIVE", deletedAt: null, role: { notIn: ["COMPANY_OWNER", "COMPANY_MANAGER"] },
    }, select: { userId: true, user: { select: { displayName: true } } }, take: 50 }) : [];
    const officeMembers = grants.control ? await tx.engagementStaff.findMany({ where: { engagement: { companyOrganizationId: organizationId, status: "ACTIVE", revokedAt: null },
      membership: { status: "ACTIVE", deletedAt: null, organization: { deletedAt: null } },
    }, select: { userId: true, membership: { select: { user: { select: { displayName: true } } } } }, take: 50 }) : [];
    const warehouseMembers = [...new Map([...officeMembers.map(row => ({ userId: row.userId, user: row.membership.user })), ...directMembers]
      .map(row => [row.userId, row])).values()];
    const book = inventoryBook(state);
    const warehouseScopes = grants.control ? book?.scopedUsers ?? {} : {};
    if (book) delete book.scopedUsers;
    return { state, ready: Boolean(pilot), grants, authored: [...mine].filter(([, row]) => row.createdById === userId).map(([id]) => id),
      authoredOrders: Object.keys(orderActors).filter(id => orderActors[id].author === userId), warehouseMembers, warehouseScopes,
      syntheticImport: process.env.PILOT_SYNTHETIC_IMPORT === "1" };
  }, { isolationLevel: "RepeatableRead", timeout: 15_000 });
}

export async function readWarehouseStock(userId: string, organizationId: string, warehouseId: string) {
  return db.$transaction(async tx => {
    const { organization, directMembership } = await pilotCapabilities(tx, userId, organizationId);
    await assertCompanyWideBranchAccess(tx,organizationId,userId);
    const { state } = await loadCommercialPilot(tx, organizationId, organization.tradeName || organization.legalName);
    const book = inventoryBook(state), warehouse = book?.warehouses.find(row => row.id === warehouseId);
    if (!book || !warehouse) return fail("NOT_FOUND", 404);
    const grants = warehousePermissions(state, userId, !directMembership);
    if (grants && !grants[warehouseId]?.includes("view")) return fail("NOT_FOUND", 404);
    const showCost = !grants || grants[warehouseId].includes("cost");
    return { warehouse, items: stockBalances(book).filter(row => row.warehouseId === warehouseId).map(row => ({
      itemId: row.itemId, name: book.items.find(item => item.id === row.itemId)?.name, quantity: row.quantity, ...(showCost ? { valueMinor: row.value } : {}),
    })) };
  }, { isolationLevel: "RepeatableRead", timeout: 15_000 });
}

export async function readWarehouseMenu(userId: string, organizationId: string) {
  return db.$transaction(async tx => {
    const { organization, directMembership } = await pilotCapabilities(tx, userId, organizationId);
    await assertCompanyWideBranchAccess(tx,organizationId,userId);
    const { state } = await loadCommercialPilot(tx, organizationId, organization.tradeName || organization.legalName);
    const book = inventoryBook(state);
    const grants = warehousePermissions(state, userId, !directMembership);
    return book?.warehouses.filter(row => !grants || grants[row.id]?.includes("view")) ?? [];
  }, { isolationLevel: "RepeatableRead", timeout: 15_000 });
}

export async function persistDocument(tx: Tx, scope: Scope, state: Trial, id: string) {
  const { organizationId, actorUserId } = scope;
  const book = commercialBook(state)!;
  const document = book.documents.find(item => item.id === id)!;
  const journal = commercialEntry(state, document)!;
  const reversalJournalId = book.documents.find(item => item.id === document.reversalOfId)?.journalId;
  await tx.pilotJournal.create({ data: { id: journal.id, organizationId, createdById: actorUserId, reference: journal.reference,
    description: journal.memo, date: date(journal.date), periodId: journal.periodId!, reversalOfId: reversalJournalId } });
  await tx.pilotJournalLine.createMany({ data: journal.lines.map((line, index) => ({ organizationId, journalId: journal.id, accountId: line.accountId,
    position: index + 1, debitMinor: BigInt(line.debitMinor), creditMinor: BigInt(line.creditMinor) })) });
  const { tax, treasury, side, withheldMinor, settlementRateBps, stock, group, operation, deferRefund, refundSourceId, refundAccount } = document;
  const taxDetails = { tax, treasury, side, withheldMinor, settlementRateBps, stock, group, operation, deferRefund, refundSourceId, refundAccount,
    ...(document.allocations?.length === 0 ? { allocations: [] } : {}) };
  await tx.pilotCommercialDocument.create({ data: { id, organizationId, journalId: journal.id, kind: document.kind, reference: document.reference,
    referenceKey: `${document.kind}:${["purchase", "purchase-return"].includes(document.kind) ? document.partyId : ""}:${document.reference.toLocaleLowerCase()}`,
    date: date(document.date), dueDate: document.dueDate ? date(document.dueDate) : null, partyId: document.partyId, sourceInvoiceId: document.invoiceId,
    advanceId: document.advanceId, reversalOfId: document.reversalOfId, netMinor: BigInt(document.netMinor), taxMinor: BigInt(document.taxMinor),
    appliedMinor: BigInt(document.appliedMinor), taxDetails: JSON.parse(JSON.stringify(taxDetails)),
  } });
  if (document.lines?.length) await tx.pilotCommercialItem.createMany({ data: document.lines.map((line, index) => ({ organizationId, documentId: id,
    position: index + 1, description: line.description, units: line.units, priceMinor: BigInt(line.priceMinor), netMinor: BigInt(line.netMinor), taxMinor: BigInt(line.taxMinor) })) });
  if (document.allocations?.length) await tx.pilotCommercialAllocation.createMany({ data: document.allocations.map(item => ({ organizationId, documentId: id,
    invoiceId: item.invoiceId, amountMinor: BigInt(item.amountMinor) })) });
  return journal.id;
}

export async function executeCommercialPilot(scope: Scope, payload: Payload) {
  const { organizationId, actorUserId } = scope;
  const { requestId, command } = payload;
  const action = command.action;
  const commandHash = createHash("sha256").update(stable(command)).digest("hex");
  try {
    return await db.$transaction(async tx => {
      await lockPilotCompany(tx, organizationId);
      const grants = await pilotCapabilities(tx, actorUserId, organizationId);
      await assertCompanyWideBranchAccess(tx,organizationId,actorUserId);
      const step = action === "stock-transition" ? command.step : action;
      const controlAction = ["initialize", "upgrade", "tax", "settlement-tax", "post", "stock-setup", "stock-limits", "stock-warehouse", "stock-active", "stock-access", "trade-setup", "trade-order-stage"].includes(step);
      const reviewAction = step === "approve" || step === "return";
      if ((controlAction && !grants.control) || (reviewAction && !grants.review) || (!controlAction && !reviewAction && !grants.draft)) return fail("FORBIDDEN", 403);
      const { state, pilot, mine, orderActors } = await loadCommercialPilot(tx, organizationId, grants.organization.tradeName || grants.organization.legalName);
      if (!pilot) return fail("BOOK_REQUIRED");
      const journalAction = "version" in command && action !== "stock-transition" && action !== "trade-order-stage";
      const before = journalAction ? commercialBook(state)?.documents.find(item => item.id === command.id) : undefined;
      authorizeStockCommand(state, actorUserId, command, before, !grants.directMembership);
      if (command.action === "stock-access") {
        const target = await tx.organizationMembership.findFirst({ where: { userId: command.userId, organizationId, status: "ACTIVE",
          deletedAt: null }, select: { role: true } });
        if (target?.role === "COMPANY_OWNER" || target?.role === "COMPANY_MANAGER" ||
            !(await organizationGrants(command.userId, organizationId, tx)).has("accounting:view")) return fail("WAREHOUSE_FORBIDDEN", 403);
      }
      const requestKey = { organizationId_actorId_requestId: { organizationId, actorId: actorUserId, requestId } };
      const previous = await tx.pilotCommercialRequest.findUnique({ where: requestKey });
      if (previous) {
        if (previous.commandHash !== commandHash) return fail("IDEMPOTENCY_CONFLICT");
        return { id: previous.responseId, replay: true };
      }
      const journalActor = before ? mine.get(before.journalId) : undefined;
      if (journalAction && !journalActor) return fail("NOT_FOUND", 404);
      if (journalActor) {
        if ((action === "submit" || action === "discard") && journalActor.createdById !== actorUserId) return fail("FORBIDDEN", 403);
        if (reviewAction && journalActor.createdById === actorUserId) return fail("SELF_APPROVAL", 403);
        if (action === "post" && (!journalActor.reviewedById || journalActor.reviewedById === journalActor.createdById)) return fail("APPROVAL_REQUIRED");
      }
      if (action === "stock-transition") {
        const actors = orderActors[command.id] ?? fail("NOT_FOUND", 404);
        if (step === "submit" && actors.author !== actorUserId) return fail("FORBIDDEN", 403);
        if (reviewAction && actors.author === actorUserId) return fail("SELF_APPROVAL", 403);
        if (step === "post" && (!actors.reviewer || actors.reviewer === actors.author)) return fail("APPROVAL_REQUIRED");
        if (step === "approve") actors.reviewer = actorUserId;
        if (step === "return") delete actors.reviewer;
      }
      const previousAccounts = new Set(state.accounts.map(item => item.id));
      const previousEventCount = inventoryBook(state)?.events.length ?? 0;
      const id = runCommercialAction(state, command);
      const book = commercialBook(state)!;
      const resulting=book.documents.find(item=>item.id===id);
      const reverseSource=resulting?.reversalOfId&&book.documents.find(item=>item.id===resulting.reversalOfId);
      if(reverseSource&&(action==="create"||action==="post"))
        await guardFinanceJournal(tx,organizationId,reverseSource.journalId,"reverse",actorUserId,!grants.directMembership);
      let journalId = before?.journalId;
      if (action === "initialize" || action === "upgrade" || action === "stock-setup" || action === "trade-setup") {
        const added = state.accounts.filter(item => !previousAccounts.has(item.id));
        if (added.length) await tx.pilotAccount.createMany({ data: added.map(item => ({ id: item.id, organizationId, code: item.code,
          name: item.name, class: item.type, normalSide: item.normalBalance, postable: item.postingAllowed, active: item.active })) });
        if (action === "initialize" || action === "upgrade") await tx.pilotCommercialBook.upsert({ where: { organizationId }, create: { organizationId, accounts: book.accounts, rateBps: book.rateBps }, update: { accounts: book.accounts } });
      } else if (action === "tax" || action === "settlement-tax") {
        await tx.pilotCommercialBook.update({ where: { organizationId }, data: { rateBps: book.rateBps, receiptBps: book.settlementTax?.receiptBps, paymentBps: book.settlementTax?.paymentBps } });
      } else if (action === "add-party" || action === "party-terms") {
        const item = book.parties.find(item => item.id === id)!;
        const terms = { termsDays: item.termsDays ?? null, creditLimitMinor: item.creditLimitMinor === undefined ? null : BigInt(item.creditLimitMinor) };
        await tx.pilotCommercialParty.upsert({ where: docKey(organizationId, id), create: { organizationId, id, kind: item.kind, name: item.name,
          nameKey: item.name.toLocaleLowerCase(), ...terms }, update: terms });
      } else if (action === "create" || action === "stock-invoice" || action === "trade-document" ||
          ((action === "stock-order" || action === "stock-group") && book.documents.some(item => item.id === id))) {
        journalId = await persistDocument(tx, scope, state, id);
      } else if (action === "stock-order" || action === "stock-group") {
        orderActors[id] = { author: actorUserId };
      } else if (before && journalId) {
        if (action === "discard") {
          if (journalActor?.status !== "REJECTED") await tx.pilotJournal.update({ where: docKey(organizationId, journalId), data: { status: "REJECTED", version: { increment: 1 } } });
          await tx.pilotCommercialDocument.update({ where: docKey(organizationId, id), data: { archivedAt: new Date(), referenceKey: `ARCHIVED:${id}`, reversalOfId: null } });
        } else {
          const status: PilotJournalStatus = action === "submit" ? "SUBMITTED" : action === "approve" ? "APPROVED" : action === "post" ? "POSTED" : "REJECTED";
          if (action === "submit" && journalActor?.status === "REJECTED") await tx.pilotJournal.update({ where: docKey(organizationId, journalId), data: { status: "DRAFT" } });
          await tx.pilotJournal.update({ where: docKey(organizationId, journalId), data: { status, version: { increment: 1 },
            ...(action === "approve" ? { reviewedById: actorUserId } : action === "return" ? { reviewedById: null } : {}),
            ...(action === "post" ? { postedById: actorUserId, postedAt: new Date() } : {}) } });
        }
      }
      const inventory = inventoryBook(state);
      if (inventory && (action.startsWith("stock-") || action.startsWith("trade-") || inventory.events.length !== previousEventCount)) {
        const { events, ...catalog } = inventory;
        const json = JSON.parse(JSON.stringify(catalog));
        await tx.pilotInventoryBook.upsert({ where: { organizationId },
          create: { organizationId, catalog: json, orderActors }, update: { catalog: json, orderActors } });
        const newEvents = events.slice(previousEventCount);
        if (newEvents.length) await tx.pilotStockEvent.createMany({ data: newEvents.map((event, index) => ({
          organizationId, id: event.id, sequence: previousEventCount + index + 1, date: date(event.date),
          commercialId: event.journalId ? event.groupId ?? event.id : undefined, evidence: JSON.parse(JSON.stringify(event)),
        })) });
      }
      await writeAudit({ ...scope, client: tx, action: `COMMERCIAL_${action.toUpperCase().replaceAll("-", "_")}`,
        entityType: journalId ? "PilotCommercialDocument" : action.startsWith("stock-") ? "PilotInventoryBook" : action.includes("party") ? "PilotCommercialParty" : "PilotCommercialBook",
        entityId: id || organizationId, metadata: journalId ? { journalId } : undefined });
      await tx.pilotCommercialRequest.create({ data: { organizationId, actorId: actorUserId, requestId, commandHash, responseId: id } });
      return { id, replay: false };
    }, { timeout: 15_000 });
  } catch (error) {
    if (error instanceof TrialError) throw new PilotError(error.message, 409);
    throw error;
  }
}
