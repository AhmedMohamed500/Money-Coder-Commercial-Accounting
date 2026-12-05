import { NextResponse } from "next/server";
import { z } from "zod";
import { officeReview } from "@/application/pilot/commercial-contracts";
import { getSessionUser } from "@/lib/auth";
import { readBoundedDocumentBody } from "@/lib/document-files";
import { PilotError, pilotEnabled } from "@/lib/pilot-access";
import { reviewCommercialOffice } from "@/lib/pilot-commercial-office";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isSameOriginMutation } from "@/lib/request-security";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
  const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });
  if (!pilotEnabled()) return error("NOT_FOUND", 404);
  if (!isSameOriginMutation(request)) return error("FORBIDDEN", 403);
  try {
    const { id } = await params, user = await getSessionUser();
    if (!user?.emailVerifiedAt) return error("SESSION_REQUIRED", 401);
    if (!z.uuid().safeParse(id).success) return error("NOT_FOUND", 404);
    const limited = await enforceRateLimit(request, "pilot-office-review", { limit: 120, identity: user.id, identityLimit: 40, windowMs: 60_000 });
    if (limited) return limited;
    if (!request.body || request.headers.get("content-type")?.split(";")[0] !== "application/json") return error("INVALID_INPUT", 400);
    let data: unknown;
    try { data = JSON.parse((await readBoundedDocumentBody(request.body, 4096)).toString("utf8")); }
    catch { return error("INVALID_INPUT", 400); }
    const parsed = officeReview.safeParse(data);
    if (!parsed.success) return error("INVALID_INPUT", 400);
    return NextResponse.json(await reviewCommercialOffice(user.id, id, parsed.data, request), { headers });
  } catch (cause) {
    if (cause instanceof PilotError) return error(cause.code, cause.status);
    return error("TEMPORARILY_UNAVAILABLE", 503);
  }
}
