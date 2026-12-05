import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { readBoundedDocumentBody } from "@/lib/document-files";
import { bridgeCommand, executePilotImport, pilotBridgeEnabled, readPilotImports } from "@/lib/pilot-excel-bridge";
import { PilotError } from "@/lib/pilot-access";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isSameOriginMutation } from "@/lib/request-security";
import { operationLimits } from "@/application/public-trial/operation-limits";

type Context = { params: Promise<{ id: string }> };
const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });
async function access(request: Request, params: Context["params"]) {
  if (!pilotBridgeEnabled()) throw new PilotError("NOT_FOUND", 404);
  const { id } = await params, user = await getSessionUser();
  if (!z.uuid().safeParse(id).success || !user?.emailVerifiedAt) throw new PilotError("NOT_FOUND", 404);
  const limited = await enforceRateLimit(request, "pilot-excel-bridge", { limit: 40, identity: user.id, identityLimit: 20, windowMs: 60_000 });
  return { limited, scope: { organizationId: id, actorUserId: user.id, request } };
}

function failure(cause: unknown) {
  if (cause instanceof PilotError) return error(cause.code, cause.status);
  if (cause && typeof cause === "object" && "code" in cause && cause.code === "P2002") return error("BRIDGE_DUPLICATE_OR_REFERENCE", 409);
  return error("TEMPORARILY_UNAVAILABLE", 503);
}
export async function GET(request: Request, { params }: Context) {
  try {
    const { scope, limited } = await access(request, params);
    return limited ?? NextResponse.json(await readPilotImports(scope), { headers });
  } catch (cause) { return failure(cause); }
}
export async function POST(request: Request, { params }: Context) {
  if (!pilotBridgeEnabled()) return error("NOT_FOUND", 404);
  if (!isSameOriginMutation(request)) return error("FORBIDDEN", 403);
  try {
    const { scope, limited } = await access(request, params);
    if (limited) return limited;
    if (!request.body || request.headers.get("content-type")?.split(";")[0] !== "application/json") return error("INVALID_INPUT", 400);
    let payload;
    try { payload = JSON.parse((await readBoundedDocumentBody(request.body, operationLimits.importFileBytes)).toString("utf8")); }
    catch { return error("INVALID_INPUT", 400); }
    const command = bridgeCommand.safeParse(payload);
    if (!command.success) return error("INVALID_INPUT", 400);
    return NextResponse.json(await executePilotImport(scope, command.data), { headers });
  } catch (cause) { return failure(cause); }
}
