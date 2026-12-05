import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { commercialFindings, commercialReport } from "@/application/public-trial/commercial";
import { moneyString } from "@/application/pilot/contracts";
import type { z } from "zod";
import type { officeReview } from "@/application/pilot/commercial-contracts";
import { db } from "./db";
import { writeAudit } from "./audit";
import { PilotError } from "./pilot-access";
import { lockPilotCompany } from "./pilot-accounting";
import { loadCommercialPilot } from "./pilot-commercial";
import { intersectPermissions, mergePermissions } from "./permissions";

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
  return { name: membership.organization.tradeName || membership.organization.legalName, links: links.flatMap(({ permissions, engagement }) => {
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
      const [staff, pending, events, balances] = await Promise.all([
        tx.engagementStaff.findMany({ where: { engagementId: link.engagementId, membership: { organizationId: officeId, status: "ACTIVE", deletedAt: null } },
          select: { membership: { select: { user: { select: { displayName: true } } } } }, take: 50 }),
        tx.pilotJournal.findMany({ where: { organizationId, status: "SUBMITTED" }, take: 50, orderBy: { createdAt: "desc" },
          select: { id: true, reference: true, documentId: true, date: true, commercialDocument: { select: { id: true, reference: true, kind: true,
            reviewTasks: { where: { officeId }, select: { done: true } } } } } }),
        tx.auditEvent.findMany({ where: { organizationId, action: "COMMERCIAL_OFFICE_REVIEW", metadata: { path: ["officeId"], equals: officeId } },
          select: { id: true, createdAt: true, metadata: true }, orderBy: { createdAt: "desc" }, take: 30 }),
        tx.pilotJournalLine.groupBy({ by: ["accountId"], where: { organizationId, journal: { status: "POSTED" } }, _sum: { debitMinor: true, creditMinor: true } }),
      ]);
      const { state, pilot } = await loadCommercialPilot(tx, organizationId, link.name).catch((cause: unknown) => {
        if (cause instanceof PilotError && ["COMMERCIAL_EGP_ONLY", "COMMERCIAL_RANGE"].includes(cause.code)) return { state: null, pilot: null };
        throw cause;
      });
      const through = state?.financialPeriods.at(-1)?.endsAt;
      const report = state?.commercial && through ? commercialReport(state, through) : null;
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
      return { ...link, staff: staff.map(row => row.membership.user.displayName), currency: pilot?.currency ?? null,
        financial: { revenue: moneyString(revenue), expenses: moneyString(expenses), profit: moneyString(revenue - expenses), assets: moneyString(assets), liabilities: moneyString(liabilities) },
        balances: report ? { receivable: report.receivable, payable: report.payable, through } : null,
        findings: state?.commercial && through ? commercialFindings(state, through) : [],
        pending: pending.map(row => ({ id: row.id, reference: row.commercialDocument?.reference ?? row.reference, date: row.date.toISOString().slice(0, 10),
          commercialId: row.commercialDocument?.id, completed: row.commercialDocument?.reviewTasks[0]?.done ?? false,
          missing: link.documents ? !row.documentId : null })),
        history: events.flatMap(event => {
          const metadata = event.metadata;
          if (!metadata || Array.isArray(metadata) || typeof metadata !== "object" || typeof metadata.note !== "string") return [];
          return [{ id: event.id, note: metadata.note, reference: String(metadata.reference ?? ""), done: metadata.done === true, by: String(metadata.by ?? ""), at: event.createdAt.toISOString() }];
        }),
      };
    }));
    return { name: office.name, clients };
  }, { isolationLevel: "RepeatableRead", timeout: 15_000 });
}

export async function reviewCommercialOffice(userId: string, officeId: string, input: z.infer<typeof officeReview>, request?: Request) {
  return db.$transaction(async tx => {
    await lockPilotCompany(tx, input.companyId);
    const office = await officeAccess(tx, userId, officeId, input.companyId);
    const link = office.links.find(item => item.companyId === input.companyId);
    if (!link) return fail("NOT_FOUND");
    if (!link.review) return fail("FORBIDDEN", 403);
    const requestKey = { organizationId_actorId_requestId: { organizationId: input.companyId, actorId: userId, requestId: input.requestId } };
    const hash = createHash("sha256").update(JSON.stringify([officeId,input.documentId,input.done,input.note])).digest("hex");
    const previous = await tx.pilotCommercialRequest.findUnique({ where: requestKey });
    if (previous) {
      if (previous.commandHash !== hash) return fail("IDEMPOTENCY_CONFLICT", 409);
      return { id: previous.responseId };
    }
    const document = await tx.pilotCommercialDocument.findUnique({ where: { organizationId_id: { organizationId: input.companyId, id: input.documentId } },
      select: { id: true, reference: true, journal: { select: { status: true } } } });
    if (!document) return fail("NOT_FOUND");
    if (document.journal.status !== "SUBMITTED") return fail("INVALID_TRANSITION", 409);
    const task = { organizationId: input.companyId, documentId: input.documentId, officeId };
    const actor = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true } });
    await tx.pilotCommercialReviewTask.upsert({ where: { organizationId_documentId_officeId: task }, create: { ...task, done: input.done }, update: { done: input.done } });
    await writeAudit({ client: tx, organizationId: input.companyId, actorUserId: userId, action: "COMMERCIAL_OFFICE_REVIEW", entityType: "PilotCommercialDocument",
      entityId: document.id, request, metadata: { officeId, note: input.note, done: input.done, reference: document.reference, by: actor.displayName } });
    await tx.pilotCommercialRequest.create({ data: { organizationId: input.companyId, actorId: userId, requestId: input.requestId, commandHash: hash, responseId: document.id } });
    return { id: document.id };
  }, { timeout: 15_000 });
}
