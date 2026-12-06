import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { commercialBook } from "@/application/public-trial/commercial";
import { reviewBridge, templates, type BridgeImport } from "@/application/public-trial/excel-bridge";
import { inventoryBook } from "@/application/public-trial/inventory";
import { stableStockPlan } from "@/application/public-trial/inventory-group";
import { operationLimits } from "@/application/public-trial/operation-limits";
import { TrialError, type Trial } from "@/application/public-trial/ledger";
import { z } from "zod";
import { db } from "./db";
import { writeAudit } from "./audit";
import { lockPilotCompany } from "./pilot-accounting";
import { PilotError, pilotCapabilities, pilotEnabled } from "./pilot-access";
import { loadCommercialPilot, persistDocument } from "./pilot-commercial";
import { canReadFullInventory } from "./pilot-stock-access";
import { assertCompanyWideBranchAccess, pilotFinanceEnabled } from "./pilot-finance-access";
import { loadFinanceLedger } from "./pilot-finance";
import { financeBook } from "@/application/public-trial/finance-book";

const templateNames = Object.keys(templates) as BridgeImport["template"][];
const batch = z.strictObject({
  template: z.enum(templateNames),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  records: z.array(z.record(z.string().max(24), z.string().max(240))).min(1).max(operationLimits.importRows),
});
export const bridgeCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["preview", "stage"]), batch }),
  z.strictObject({ action: z.enum(["approve", "commit", "reject"]), id: z.uuid(), version: z.number().int().min(1).max(4) }),
]);
export function pilotBridgeEnabled() {
  return pilotEnabled() && process.env.PILOT_SYNTHETIC_IMPORT === "1";
}

type Scope = { organizationId: string; actorUserId: string; request?: Request };
type Tx = Prisma.TransactionClient;
const fail = (code: string, status = 409): never => { throw new PilotError(code, status); };
const key = (organizationId: string, id: string) => ({ organizationId_id: { organizationId, id } });
const digest = (value: unknown) => createHash("sha256").update(stableStockPlan(value)).digest("hex");
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

function validateColumns(input: BridgeImport) {
  const keys = templates[input.template] as readonly string[];
  if (input.records.some(record => Object.keys(record).length !== keys.length || keys.some(key => !Object.hasOwn(record, key)))) fail("BRIDGE_MAPPING", 422);
}

function compare(state: Trial, input: BridgeImport) {
  validateColumns(input);
  const result = reviewBridge(state, input);
  const oldJournals = new Set(state.journals.map(row => row.id));
  const commercial = new Map((commercialBook(result.state)?.documents ?? []).map(row => [row.journalId, row.reference]));
  const projected = result.state.journals.filter(row => !oldJournals.has(row.id)).map(row => [row.date, commercial.get(row.id) ?? row.reference,
    row.lines.map(line => [line.accountId, line.debitMinor, line.creditMinor])]);
  return { result, summary: { count: result.count, drafts: result.drafts, debit: result.debit, credit: result.credit, reconciliationHash: digest(projected) } };
}

async function saveImportedDrafts(tx: Tx, scope: Scope, before: Trial, after: Trial) {
  const { organizationId, actorUserId } = scope;
  const existingAccountIds = new Set(before.accounts.map(row => row.id));
  const accounts = after.accounts.filter(row => !existingAccountIds.has(row.id));
  if (accounts.length) await tx.pilotAccount.createMany({ data: accounts.map(row => ({
    id: row.id, organizationId, code: row.code, name: row.name, class: row.type, normalSide: row.normalBalance, active: row.active, postable: row.postingAllowed,
  })) });
  const previous = commercialBook(before)!, next = commercialBook(after)!;
  const partyIds = new Set(previous.parties.map(row => row.id));
  const parties = next.parties.filter(row => !partyIds.has(row.id));
  for (let start = 0; start < parties.length; start += 500) {
    await tx.pilotCommercialParty.createMany({ data: parties.slice(start, start + 500).map(row => ({
      organizationId, id: row.id, kind: row.kind, name: row.name, nameKey: row.name.toLocaleLowerCase(),
    })) });
  }
  const oldStock = inventoryBook(before), stock = inventoryBook(after);
  if (oldStock && stock && (oldStock.items.length !== stock.items.length || oldStock.warehouses.length !== stock.warehouses.length)) {
    const catalog = { ...stock };
    Reflect.deleteProperty(catalog, "events");
    await tx.pilotInventoryBook.update({ where: { organizationId }, data: { catalog: json(catalog) } });
  }
  const existingDocs = new Set(previous.documents.map(row => row.id));
  const newDocs = next.documents.filter(row => !existingDocs.has(row.id));
  for (const document of newDocs) await persistDocument(tx, scope, after, document.id);
  const existingJournals = new Set(before.journals.map(row => row.id));
  const drafts = after.journals.filter(row => !existingJournals.has(row.id) && row.source !== "COMMERCIAL");
  for (const draft of drafts) {
    await tx.pilotJournal.create({ data: { id: draft.id, organizationId, periodId: draft.periodId!, reference: draft.reference,
      description: draft.memo, createdById: actorUserId, date: new Date(draft.date + "T00:00:00Z") } });
    await tx.pilotJournalLine.createMany({ data: draft.lines.map((line, index) => ({
      organizationId, journalId: draft.id, accountId: line.accountId, position: index + 1,
      debitMinor: BigInt(line.debitMinor), creditMinor: BigInt(line.creditMinor),
    })) });
  }
}

async function load(tx: Tx, scope: Scope) {
  const { organization, ...grants } = await pilotCapabilities(tx, scope.actorUserId, scope.organizationId);
  await assertCompanyWideBranchAccess(tx, scope.organizationId, scope.actorUserId);
  const { state } = await loadCommercialPilot(tx, scope.organizationId, organization.tradeName || organization.legalName);
  if (!commercialBook(state)) fail("COMMERCIAL_SETUP");
  if (!canReadFullInventory(state, scope.actorUserId, !grants.directMembership)) fail("WAREHOUSE_FORBIDDEN", 403);
  return { state, grants };
}
export function readPilotImports(scope: Scope) {
  return db.$transaction(async tx => {
    const { grants } = await load(tx, scope);
    return { grants, viewerId: scope.actorUserId, advanced: pilotFinanceEnabled()&&grants.directMembership, batches: await tx.pilotImportBatch.findMany({
      where: { organizationId: scope.organizationId }, orderBy: { createdAt: "desc" }, take: 60,
      select: { id: true, authorId: true, reviewerId: true, status: true, version: true, createdAt: true, fingerprint: true, summary: true },
    }) };
  }, { isolationLevel: "RepeatableRead", timeout: 15000 });
}

async function advancedProjection(tx:Tx,state:Trial,template:BridgeImport["template"],direct:boolean) {
  if(!template.startsWith("v6-"))return;
  if(!pilotFinanceEnabled()||!direct)fail("NOT_FOUND",404);
  await loadFinanceLedger(tx,state);
}

export async function executePilotImport(scope: Scope, command: z.infer<typeof bridgeCommand>) {
  const { organizationId, actorUserId } = scope;
  try {
    return await db.$transaction(async tx => {
      if (command.action !== "preview") await lockPilotCompany(tx, organizationId);
      const { state, grants } = await load(tx, scope);
      if ("batch" in command) {
        if (!grants.draft) fail("FORBIDDEN", 403);
        const input = command.batch;
        await advancedProjection(tx,state,input.template,grants.directMembership);
        const stored = await tx.pilotImportBatch.findUnique({ where: { organizationId_fingerprint: { organizationId, fingerprint: input.fingerprint } } });
        if (stored) {
          if (command.action === "stage" && stored.authorId === actorUserId && digest(stored.payload) === digest(input)) {
            return { id: stored.id, replay: true };
          }
          fail("BRIDGE_DUPLICATE");
        }
        const { result, summary } = compare(state, input);
        if (command.action === "preview" || result.errors.length) return { ...summary, errors: result.errors };
        const id = crypto.randomUUID();
        await tx.pilotImportBatch.create({ data: { organizationId, id, fingerprint: input.fingerprint, authorId: actorUserId,
          payload: json(input), summary: json(summary) } });
        await writeAudit({ ...scope, client: tx, action: "PILOT_IMPORT_STAGED", entityType: "PilotImportBatch", entityId: id,
          metadata: { fingerprint: input.fingerprint, template: input.template, count: summary.count } });
        return { id, replay: false, ...summary, errors: [] };
      }
      const row = await tx.pilotImportBatch.findUnique({ where: key(organizationId, command.id) }) ?? fail("NOT_FOUND", 404);
      if (command.action === "commit" && !grants.control) fail("FORBIDDEN", 403);
      if (command.action !== "commit" && !grants.review) fail("FORBIDDEN", 403);
      if (command.action !== "commit" && row.authorId === actorUserId) fail("SELF_APPROVAL", 403);
      if (command.action === "commit" && row.status === "COMMITTED" && row.committerId === actorUserId) return { id: row.id, replay: true, summary: row.summary };
      if (command.action === "approve" && row.status === "APPROVED" && row.reviewerId === actorUserId) return { id: row.id, replay: true };
      if (row.version !== command.version) fail("STALE");
      const input = batch.parse(row.payload);
      await advancedProjection(tx,state,input.template,grants.directMembership);
      if (command.action === "reject") {
        if (row.status !== "STAGED" && row.status !== "APPROVED") fail("STATUS");
        await tx.pilotImportBatch.update({ where: key(organizationId, row.id), data: { status: "REJECTED", reviewerId: actorUserId, version: { increment: 1 } } });
      } else {
        const { result, summary } = compare(state, input);
        if (result.errors.length || digest(summary) !== digest(row.summary)) fail("BRIDGE_REVALIDATE");
        if (command.action === "approve") {
          if (row.status !== "STAGED") fail("STATUS");
          await tx.pilotImportBatch.update({ where: key(organizationId, row.id), data: { status: "APPROVED", reviewerId: actorUserId, version: { increment: 1 } } });
        } else {
          const reviewerId = row.reviewerId ?? fail("APPROVAL_REQUIRED");
          if (row.status !== "APPROVED" || reviewerId === row.authorId) fail("APPROVAL_REQUIRED");
          const { grants: reviewer } = await load(tx, { ...scope, actorUserId: reviewerId });
          if (!reviewer.review) fail("APPROVAL_REQUIRED");
          if(input.template.startsWith("v6-")&&!reviewer.directMembership)fail("APPROVAL_REQUIRED");
          await saveImportedDrafts(tx, scope, state, result.state);
          if(input.template.startsWith("v6-")) {
            const values={book:json(financeBook(result.state)),revision:state.revision+1};
            await tx.pilotFinanceBook.upsert({where:{organizationId},create:{organizationId,...values},update:values});
          }
          await tx.pilotImportBatch.update({ where: key(organizationId, row.id), data: { status: "COMMITTED",
            committerId: actorUserId, committedAt: new Date(), version: { increment: 1 } } });
        }
      }
      await writeAudit({ ...scope, client: tx, action: "PILOT_IMPORT_" + command.action.toUpperCase(), entityType: "PilotImportBatch", entityId: row.id,
        metadata: { fingerprint: row.fingerprint, template: input.template } });
      return { id: row.id, replay: false, summary: row.summary };
    }, { timeout: 30000, isolationLevel: command.action === "preview" ? "RepeatableRead" : "ReadCommitted" });
  } catch (cause) {
    if (cause instanceof TrialError) throw new PilotError(cause.message, 409);
    throw cause;
  }
}
