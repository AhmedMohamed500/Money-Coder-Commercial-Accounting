import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, lockActiveAccount } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { readBoundedDocumentBody } from "@/lib/document-files";
import { pilotEnabled } from "@/lib/pilot-access";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isSameOriginMutation } from "@/lib/request-security";

const actions = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("profile"), displayName: z.string().trim().min(2).max(100) }),
  z.strictObject({ action: z.literal("company"), legalName: z.string().trim().min(2).max(180), tradeName: z.string().trim().max(180) }),
]);
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "private, no-store" } });

export async function POST(request: Request) {
  if (!pilotEnabled()) return reply({ code: "NOT_FOUND" }, 404);
  if (!isSameOriginMutation(request)) return reply({ code: "FORBIDDEN" }, 403);
  try {
    const user = await getSessionUser();
    if (!user?.emailVerifiedAt) return reply({ code: "SESSION_REQUIRED" }, 401);
    const limited = await enforceRateLimit(request, "pilot-account", { limit: 30, identity: user.id, identityLimit: 10, windowMs: 60_000 });
    if (limited) return limited;
    if (!request.body || request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply({ code: "INVALID_INPUT" }, 400);
    let payload: unknown;
    try { payload = JSON.parse((await readBoundedDocumentBody(request.body, 8_192)).toString("utf8")); }
    catch { return reply({ code: "INVALID_INPUT" }, 400); }
    const parsed = actions.safeParse(payload);
    if (!parsed.success) return reply({ code: "INVALID_INPUT" }, 400);
    const data = parsed.data;
    const result = await db.$transaction(async tx => {
      if (!(await lockActiveAccount(tx, user.id))) return null;
      if (data.action === "profile") {
        await tx.user.update({ where: { id: user.id }, data: { displayName: data.displayName } });
        await writeAudit({ client: tx, actorUserId: user.id, action: "PILOT_PROFILE_UPDATED", entityType: "User", entityId: user.id, request });
        return { saved: true };
      }
      const duplicate = await tx.organization.findFirst({ where: { createdById: user.id, type: "COMMERCIAL_COMPANY", deletedAt: null,
        legalName: { equals: data.legalName, mode: "insensitive" } }, select: { id: true } });
      if (duplicate) return { id: duplicate.id };
      const organization = await tx.organization.create({ data: { type: "COMMERCIAL_COMPANY", legalName: data.legalName,
        tradeName: data.tradeName || null, createdById: user.id, memberships: { create: { userId: user.id, role: "COMPANY_OWNER" } } }, select: { id: true } });
      await writeAudit({ client: tx, organizationId: organization.id, actorUserId: user.id, action: "PILOT_COMPANY_CREATED",
        entityType: "Organization", entityId: organization.id, request });
      return organization;
    });
    return result ? reply(result) : reply({ code: "SESSION_REQUIRED" }, 401);
  } catch { return reply({ code: "TEMPORARILY_UNAVAILABLE" }, 503); }
}
