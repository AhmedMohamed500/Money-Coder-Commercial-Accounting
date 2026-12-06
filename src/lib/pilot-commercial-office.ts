import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { commercialBook, commercialFindings, commercialReport } from "@/application/public-trial/commercial";
import { inventoryFindings, inventoryReport } from "@/application/public-trial/inventory-reports";
import { moneyString } from "@/application/pilot/contracts";
import type { z } from "zod";
import type { officeReview } from "@/application/pilot/commercial-contracts";
import { db } from "./db";
import { writeAudit } from "./audit";
import { PilotError } from "./pilot-access";
import { lockPilotCompany } from "./pilot-accounting";
import { loadCommercialPilot } from "./pilot-commercial";
import { canReadFullInventory, canReviewStockDocument, canViewStockDocument } from "./pilot-stock-access";
import { tradeControls } from "@/application/public-trial/trade-controls";
import { pilotBridgeEnabled } from "./pilot-excel-bridge";
import { intersectPermissions, mergePermissions } from "./permissions";
import { pilotFinanceEnabled } from "./pilot-finance-access";
import { loadFinanceLedger } from "./pilot-finance";
import { financeBook } from "@/application/public-trial/finance-book";
import { assetPosition } from "@/application/public-trial/fixed-assets";
import { financeFindings } from "@/application/public-trial/finance-controls";

type Tx = Prisma.TransactionClient;
const fail = (code: string, status = 404): never => { throw new PilotError(code, status); };

async function officeAccess(tx: Tx, userId: string, officeId: string, companyId?: string) {
  const membership = await tx.organizationMembership.findFirst({ where: { userId, organizationId: officeId, status: "ACTIVE", deletedAt: null,
    organization: { type: "ACCOUNTING_OFFICE", deletedAt: null } }, select: { id: true, role: true, permissions: true, organization: { select: { legalName: true, tradeName: true } } } });
  if (!membership) return fail("NOT_FOUND");
  const links = await tx.engagementStaff.findMany({ where: { userId, membershipId: membership.id,
    engagement: { officeOrganizationId: officeId, companyOrganizationId: companyId, status: "ACTIVE", revokedAt: null, company: { deletedAt: null } } },
    select: { permissions: true, engagement: { select: { id: true, permissions: true, company: { select: { id: true, legalName: true, tradeName: true } } } } },
    orderBy: { createdAt: "asc" }, take: 25 });
  return { name: membership.organization.tradeName || membership.organization.legalName,
    manages: membership.role === "OFFICE_OWNER" || membership.role === "OFFICE_MANAGER", links: links.flatMap(({ permissions, engagement }) => {
    const scope = intersectPermissions(intersectPermissions(permissions, engagement.permissions), mergePermissions(membership.role, membership.permissions));
    if (!scope.includes("accounting:view")) return [];
    return [{ engagementId: engagement.id, companyId: engagement.company.id, name: engagement.company.tradeName || engagement.company.legalName,
      review: scope.includes("accounting:review"), documents: scope.includes("documents:view") }];
  }) };
}

export async function readCommercialOffice(userId: string, officeId: string) {
  return db.$transaction(async tx => {
    const office = await officeAccess(tx, userId, officeId);
    const clients = await Promise.all(office.links.map(async link => {
      const organizationId = link.companyId;
      const [staff, pending, events, balances, unposted, unreviewedImports] = await Promise.all([
        tx.engagementStaff.findMany({ where: { engagementId: link.engagementId, membership: { organizationId: officeId, status: "ACTIVE", deletedAt: null } },
          select: { userId: true, membership: { select: { user: { select: { displayName: true } } } } }, take: 50 }),
        tx.pilotJournal.findMany({ where: { organizationId, status: "SUBMITTED" }, take: 50, orderBy: { createdAt: "desc" },
          select: { id: true, reference: true, documentId: true, date: true, commercialDocument: { select: { id: true, reference: true, kind: true,
            reviewTasks: { where: { officeId } } } } } }),
        tx.auditEvent.findMany({ where: { organizationId, action: "COMMERCIAL_OFFICE_REVIEW", metadata: { path: ["officeId"], equals: officeId } },
          select: { id: true, entityId: true, createdAt: true, metadata: true }, orderBy: { createdAt: "desc" }, take: 30 }),
        tx.pilotJournalLine.groupBy({ by: ["accountId"], where: { organizationId, journal: { status: "POSTED" } }, _sum: { debitMinor: true, creditMinor: true } }),
        tx.pilotJournal.count({ where: { organizationId, status: { in: ["DRAFT", "SUBMITTED", "APPROVED"] } } }),
        pilotBridgeEnabled() && link.review ? tx.pilotImportBatch.count({ where: { organizationId, status: "STAGED" } }) : null,
      ]);
      const { state, pilot } = await loadCommercialPilot(tx, organizationId, link.name).catch((cause: unknown) => {
        if (cause instanceof PilotError && ["COMMERCIAL_EGP_ONLY", "COMMERCIAL_RANGE"].includes(cause.code)) return { state: null, pilot: null };
        throw cause;
      });
      const through = state?.financialPeriods.at(-1)?.endsAt;
      const report = state?.commercial && through ? commercialReport(state, through) : null;
      const fullWarehouseRead = state && canReadFullInventory(state, userId, true);
      const inventory = state && through && fullWarehouseRead ? inventoryReport(state, { through, from: "", item: "", warehouse: "" }) : null;
      const inventoryIssues = inventory && state && through ? inventoryFindings(state, through) : [];
      const trade = inventory && state && through ? tradeControls(state, through) : null;
      const visible = (id?: string | null) => {
        const doc = state && id ? commercialBook(state)?.documents.find(row => row.id === id) : undefined;
        return !state || !doc || canViewStockDocument(state, userId, doc, true);
      };
      const today = new Date().toISOString().slice(0, 10);
      let advancedFinance = null;
      if (pilotFinanceEnabled() && fullWarehouseRead && state && through && link.review &&
          await tx.pilotFinanceBook.count({ where: { organizationId } })) {
        await loadFinanceLedger(tx, state);
        const finance = financeBook(state);
        if(!finance.branchScopes?.[userId])advancedFinance = {
          fixedNet: finance.assets.reduce((sum, asset) => sum + assetPosition(state, asset, through).net, 0),
          assets: finance.assets.length, centers: finance.centers.length, branches: finance.branches.length,
          bankOpen: finance.statements.filter(row => !row.finalized).length,
          depreciationPending: new Set(finance.assetEvents.filter(row => row.kind === "depreciation" &&
            state.journals.some(entry => entry.id === row.journalId && ["DRAFT", "PENDING_APPROVAL", "APPROVED"].includes(entry.status)))
            .map(row => row.journalId)).size,
          findings: financeFindings(state, state.companies[0].openingDate, through).length,
        };
      }
      const classes = new Map(pilot?.accounts.map(item => [item.id, item.class]) ?? []);
      const zero = BigInt(0);
      let revenue = zero, expenses = zero, assets = zero, liabilities = zero;
      for (const balance of balances) {
        const net = (balance._sum.debitMinor ?? zero) - (balance._sum.creditMinor ?? zero);
        const kind = classes.get(balance.accountId);
        if (kind === "REVENUE") revenue -= net;
        if (kind === "EXPENSE") expenses += net;
        if (kind === "ASSET") assets += net;
        if (kind === "LIABILITY") liabilities -= net;
      }
      return { ...link, today, staff: staff.map(row => row.membership.user.displayName), staffOptions: staff.map(row => ({ id: row.userId, name: row.membership.user.displayName })),
        unposted, periods: state?.financialPeriods.map(row => ({ id: row.id, name: row.name, status: row.status })) ?? [],
        inventory: inventory ? { value: inventory.value, differences: inventory.reconciliation.filter(row => row.difference !== 0).length, findings: inventoryIssues } : null,
        trade, advancedFinance,
        unreviewedImports: fullWarehouseRead ? unreviewedImports : null,
        overdue: fullWarehouseRead ? report?.invoices.filter(item => visible(item.document.id) && item.open > 0 && item.document.dueDate && item.document.dueDate < today).map(item => ({
          id: item.document.id, reference: item.document.reference, dueDate: item.document.dueDate!, open: item.open,
        })) ?? [] : [],
        currency: pilot?.currency ?? null,
        financial: { revenue: moneyString(revenue), expenses: moneyString(expenses), profit: moneyString(revenue - expenses), assets: moneyString(assets), liabilities: moneyString(liabilities) },
        balances: report ? { receivable: report.receivable, payable: report.payable, through } : null,
        findings: state?.commercial && through ? commercialFindings(state, through).filter(row => visible(row.id)) : [],
        pending: pending.filter(row => visible(row.commercialDocument?.id)).map(row => ({ id: row.id, reference: row.commercialDocument?.reference ?? row.reference, date: row.date.toISOString().slice(0, 10),
          commercialId: row.commercialDocument?.id, kind: row.commercialDocument?.kind, completed: row.commercialDocument?.reviewTasks[0]?.done ?? false,
          task: row.commercialDocument?.reviewTasks.map(task => ({ ...task, dueAt: task.dueAt?.toISOString().slice(0, 10) ?? null,
            updatedAt: task.updatedAt.toISOString() }))[0] ?? null,
          missing: link.documents ? !row.documentId : null })),
        history: events.filter(event => visible(event.entityId)).flatMap(event => {
          const metadata = event.metadata;
          if (!metadata || Array.isArray(metadata) || typeof metadata !== "object" || typeof metadata.note !== "string") return [];
          return [{ id: event.id, note: metadata.note, reference: String(metadata.reference ?? ""), done: metadata.done === true, by: String(metadata.by ?? ""), at: event.createdAt.toISOString() }];
        }),
      };
    }));
    return { name: office.name, manages: office.manages, userId, clients };
  }, { isolationLevel: "RepeatableRead", timeout: 15_000 });
}

export async function reviewCommercialOffice(userId: string, officeId: string, input: z.infer<typeof officeReview>, request?: Request) {
  return db.$transaction(async tx => {
    await lockPilotCompany(tx, input.companyId);
    const office = await officeAccess(tx, userId, officeId, input.companyId);
    const link = office.links.find(item => item.companyId === input.companyId);
    if (!link) return fail("NOT_FOUND");
    if (!link.review) return fail("FORBIDDEN", 403);
    const { state } = await loadCommercialPilot(tx, input.companyId, link.name);
    const source = commercialBook(state)?.documents.find(row => row.id === input.documentId);
    if (!source || !canReviewStockDocument(state, userId, source)) return fail("NOT_FOUND");
    const requestKey = { organizationId_actorId_requestId: { organizationId: input.companyId, actorId: userId, requestId: input.requestId } };
    const hash = createHash("sha256").update(JSON.stringify(input.workflow
      ? [officeId, input.documentId, input.done, input.note, input.workflow] : [officeId,input.documentId,input.done,input.note])).digest("hex");
    const previous = await tx.pilotCommercialRequest.findUnique({ where: requestKey });
    if (previous) {
      if (previous.commandHash !== hash) return fail("IDEMPOTENCY_CONFLICT", 409);
      return { id: previous.responseId };
    }
    const document = await tx.pilotCommercialDocument.findUnique({ where: { organizationId_id: { organizationId: input.companyId, id: input.documentId } },
      select: { id: true, reference: true, journal: { select: { status: true } } } });
    if (!document) return fail("NOT_FOUND");
    if (document.journal.status !== "SUBMITTED" && (!input.workflow || document.journal.status !== "APPROVED")) return fail("INVALID_TRANSITION", 409);
    const task = { organizationId: input.companyId, documentId: input.documentId, officeId };
    const actor = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true } });
    const where = { organizationId_documentId_officeId: task };
    const current = await tx.pilotCommercialReviewTask.findUnique({ where });
    let patch: Prisma.PilotCommercialReviewTaskUncheckedUpdateInput = { done: input.done, status: input.done ? "RESOLVED" : "NEW" };
    if (input.workflow) {
      const workflow = input.workflow;
      if ((current?.version ?? 0) !== workflow.version) return fail("STALE", 409);
      if (workflow.action === "assign") {
        if (!office.manages) return fail("FORBIDDEN", 403);
        const scope = await officeAccess(tx, workflow.assigneeId, officeId, input.companyId);
        if (!scope.links.some(row => row.review && row.companyId === input.companyId)) return fail("FORBIDDEN", 403);
        if (!canReviewStockDocument(state, workflow.assigneeId, source)) return fail("FORBIDDEN", 403);
        if (current?.status === "RESOLVED") return fail("INVALID_TRANSITION", 409);
        patch = { done: false, status: "ASSIGNED", version: workflow.version + 1, assigneeId: workflow.assigneeId,
          dueAt: new Date(workflow.dueAt + "T00:00:00.000Z"), priority: workflow.priority, description: workflow.description };
      } else {
        if (current?.assigneeId !== userId) return fail("FORBIDDEN", 403);
        const allowed = workflow.action === "start" ? ["ASSIGNED", "CORRECTION_REQUIRED"] : ["UNDER_REVIEW"];
        if (!current || !allowed.includes(current.status)) return fail("INVALID_TRANSITION", 409);
        const status = { start: "UNDER_REVIEW", "request-correction": "CORRECTION_REQUIRED", resolve: "RESOLVED" }[workflow.action];
        patch = { done: status === "RESOLVED", status, version: workflow.version + 1, ...(status === "RESOLVED" ? { resolution: input.note } : {}) };
      }
    } else if (current?.version) return fail("STALE", 409);
    if (current) await tx.pilotCommercialReviewTask.update({ where, data: patch });
    else await tx.pilotCommercialReviewTask.create({ data: { ...task, ...(patch as Omit<Prisma.PilotCommercialReviewTaskUncheckedCreateInput, keyof typeof task>) } });
    await writeAudit({ client: tx, organizationId: input.companyId, actorUserId: userId, action: "COMMERCIAL_OFFICE_REVIEW", entityType: "PilotCommercialDocument",
      entityId: document.id, request, metadata: { officeId, note: input.note, done: patch.done === true, reference: document.reference, by: actor.displayName,
        ...(input.workflow ? { status: String(patch.status), version: input.workflow.version + 1 } : {}) } });
    await tx.pilotCommercialRequest.create({ data: { organizationId: input.companyId, actorId: userId, requestId: input.requestId, commandHash: hash, responseId: document.id } });
    return { id: document.id };
  }, { timeout: 15_000 });
}
