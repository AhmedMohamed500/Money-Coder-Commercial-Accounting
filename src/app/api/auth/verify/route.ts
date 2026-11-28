import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/security";
import { databaseFailureResponse } from "@/lib/api-errors";
import { lockActiveAccount } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
export async function GET(request: Request) { try { return await verifyRequest(request); } catch(cause) { const response=databaseFailureResponse(cause); if(response) return response; throw cause; } }
async function verifyRequest(request: Request) {
  const url = new URL(request.url);
  const reply = (ok: boolean) => NextResponse.redirect(new URL(`/auth/verified?status=${ok ? "ok" : "invalid"}`, url));
  const limited = await enforceRateLimit(request, "verify", { limit: 30, windowMs: 15 * 60_000 });
  if (limited) return limited;
  const token = url.searchParams.get("token");
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return reply(false);
  const record = await db.emailVerificationToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!record || record.usedAt || record.expiresAt <= new Date()) return reply(false);
  const verified = await db.$transaction(async tx => {
    if (!(await lockActiveAccount(tx, record.userId))) return false;
    const now = new Date();
    const claim = await tx.emailVerificationToken.updateMany({ where: { id: record.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
    if (!claim.count) return false;
    await tx.user.updateMany({ where: { id: record.userId, emailVerifiedAt: null }, data: { emailVerifiedAt: now } });
    await tx.emailVerificationToken.updateMany({ where: { userId: record.userId, usedAt: null }, data: { usedAt: now } });
    return true;
  });
  const response = reply(verified);
  response.headers.set("referrer-policy", "no-referrer");
  return response;
}
