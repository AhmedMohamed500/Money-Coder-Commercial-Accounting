import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loginSchema } from "@/lib/schemas";
import { verifyPassword } from "@/lib/security";
import { createSessionRecord, lockActiveAccount, setSessionCookie } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { databaseConfigured } from "@/lib/config";
import { databaseFailureResponse } from "@/lib/api-errors";

// Keeps nonexistent accounts on the same bcrypt cost path as real accounts.
const dummyHash = "$2b$12$DpUt.Yf/VPEassXVxxlKnO/qo9Lk7MMR8eAPPda3YxShRwoXjcZNy";

export async function POST(request: Request) {
  try { return await loginRequest(request); }
  catch (cause) { const response=databaseFailureResponse(cause); if(response) return response; throw cause; }
}

async function loginRequest(request: Request) {
  if (!databaseConfigured()) return NextResponse.json({ error: "خدمة تسجيل الدخول غير مهيأة على هذه البيئة." }, { status: 503 });
  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  const limited = await enforceRateLimit(request, "login", { limit: 30, windowMs: 15 * 60_000, identity: parsed.data?.email, identityLimit: 12 });
  if (limited) return limited;
  if (!parsed.success) return NextResponse.json({ error: "بيانات الدخول غير صالحة." }, { status: 400 });
  const user = await db.user.findUnique({ where: { email: parsed.data.email } });
  const passwordMatches = await verifyPassword(parsed.data.password, user && !user.deletedAt ? user.passwordHash : dummyHash);
  const result = user && !user.deletedAt ? await db.$transaction(async tx => {
    if (!(await lockActiveAccount(tx, user.id))) return null;
    const current = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
    const now = new Date();
    if (current.passwordHash !== user.passwordHash || (current.lockedUntil && current.lockedUntil > now)) return null;
    if (!passwordMatches) {
      const attempts = current.failedLoginAttempts + 1;
      await tx.user.update({ where: { id: user.id }, data: {
        failedLoginAttempts: attempts >= 5 ? 0 : attempts,
        lockedUntil: attempts >= 5 ? new Date(now.getTime() + 15 * 60_000) : null,
      } });
      return null;
    }
    if (!current.emailVerifiedAt) return "unverified" as const;
    await tx.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null } });
    return createSessionRecord(tx, user.id);
  }) : null;

  if (!result) return NextResponse.json({ error: "البريد أو كلمة المرور غير صحيحة." }, { status: 401 });
  if (result === "unverified") return NextResponse.json({ error: "أكد بريدك الإلكتروني قبل تسجيل الدخول." }, { status: 403 });
  await setSessionCookie(result);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
