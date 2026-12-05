import { NextResponse } from "next/server";
import { z } from "zod";
import { commercialRequest } from "@/application/pilot/commercial-contracts";
import { getSessionUser } from "@/lib/auth";
import { readBoundedDocumentBody } from "@/lib/document-files";
import { executeCommercialPilot, readCommercialPilot, readWarehouseStock } from "@/lib/pilot-commercial";
import { PilotError, pilotEnabled } from "@/lib/pilot-access";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isSameOriginMutation } from "@/lib/request-security";

type Context = { params: Promise<{ id: string }> };
const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });

function failure(cause: unknown) {
  if (cause instanceof PilotError) return error(cause.code, cause.status);
  if (cause && typeof cause === "object" && "code" in cause && cause.code === "P2002") return error("COMMERCIAL_REFERENCE", 409);
  return error("TEMPORARILY_UNAVAILABLE", 503);
}

export async function GET(request: Request, { params }: Context) {
  if (!pilotEnabled()) return error("NOT_FOUND", 404);
  try {
    const { id } = await params, user = await getSessionUser();
    if (!user?.emailVerifiedAt) return error("SESSION_REQUIRED", 401);
    if (!z.uuid().safeParse(id).success) return error("NOT_FOUND", 404);
    const limited = await enforceRateLimit(request, "pilot-commercial-read", { limit: 120, identity: user.id, identityLimit: 80, windowMs: 60_000 });
    if (limited) return limited;
    const warehouse = new URL(request.url).searchParams.get("warehouse");
    if (warehouse !== null && !z.uuid().safeParse(warehouse).success) return error("NOT_FOUND", 404);
    const data = warehouse ? await readWarehouseStock(user.id, id, warehouse) : await readCommercialPilot(user.id, id);
    return NextResponse.json(data, { headers });
  } catch (cause) { return failure(cause); }
}

export async function POST(request: Request, { params }: Context) {
  if (!pilotEnabled()) return error("NOT_FOUND", 404);
  if (!isSameOriginMutation(request)) return error("FORBIDDEN", 403);
  try {
    const { id } = await params, user = await getSessionUser();
    if (!user?.emailVerifiedAt) return error("SESSION_REQUIRED", 401);
    if (!z.uuid().safeParse(id).success) return error("NOT_FOUND", 404);
    const limited = await enforceRateLimit(request, "pilot-commercial-write", { limit: 120, identity: user.id, identityLimit: 80, windowMs: 60_000 });
    if (limited) return limited;
    if (!request.body || request.headers.get("content-type")?.split(";")[0] !== "application/json") return error("INVALID_INPUT", 400);
    let data: unknown;
    try { data = JSON.parse((await readBoundedDocumentBody(request.body, 512 * 1024)).toString("utf8")); }
    catch { return error("INVALID_INPUT", 400); }
    const parsed = commercialRequest.safeParse(data);
    if (!parsed.success) return error("INVALID_INPUT", 400);
    return NextResponse.json(await executeCommercialPilot({ organizationId: id, actorUserId: user.id, request }, parsed.data), { headers });
  } catch (cause) { return failure(cause); }
}
