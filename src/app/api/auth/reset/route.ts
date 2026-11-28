import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { passwordSchema } from "@/lib/schemas";
import { hashPassword, sha256 } from "@/lib/security";
import { databaseFailureResponse } from "@/lib/api-errors";
import { lockActiveAccount } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
export async function POST(request: Request) { try { return await resetRequest(request); } catch(cause) { const response=databaseFailureResponse(cause); if(response) return response; throw cause; } }

async function resetRequest(request: Request) {
  const limited = await enforceRateLimit(request, "reset", { limit: 20, windowMs: 15 * 60_000 });
  if (limited) return limited;
  const body = await request.json().catch(() => null);
  const password = passwordSchema.safeParse(body?.password);
  if (!password.success || typeof body?.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.token)) {
    return NextResponse.json({ error: password.error?.issues[0]?.message || "الطلب غير صالح." }, { status: 400 });
  }
  const invalid = () => NextResponse.json({ error: "الرابط غير صالح أو منتهي." }, { status: 400 });
  const record = await db.passwordResetToken.findUnique({ where: { tokenHash: sha256(body.token) } });
  if (!record || record.usedAt || record.expiresAt <= new Date()) return invalid();
  const passwordHash = await hashPassword(password.data);
  const changed = await db.$transaction(async tx => {
    if (!(await lockActiveAccount(tx, record.userId))) return false;
    const now = new Date();
    const claim = await tx.passwordResetToken.updateMany({ where: { id: record.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
    if (!claim.count) return false;
    await tx.user.update({ where: { id: record.userId }, data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null } });
    await tx.passwordResetToken.updateMany({ where: { userId: record.userId, usedAt: null }, data: { usedAt: now } });
    await tx.session.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: now } });
    return true;
  });
  return changed ? NextResponse.json({ ok: true }) : invalid();
}
