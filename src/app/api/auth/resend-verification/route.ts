import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { databaseConfigured, emailConfigured } from "@/lib/config";
import { emailSchema } from "@/lib/schemas";
import { randomToken, sha256 } from "@/lib/security";
import { sendTransactionalEmail } from "@/lib/email";
import { enforceRateLimit } from "@/lib/rate-limit";
import { accountEmailOrigin } from "@/lib/request-security";
import { lockActiveAccount } from "@/lib/auth";
import { reportDegradedDependency } from "@/lib/operational-log";

export async function POST(request: Request) {
  if (!databaseConfigured()) return NextResponse.json({ error: "خدمة التأكيد غير مهيأة." }, { status: 503 });
  if (process.env.NODE_ENV === "production" && !emailConfigured()) return NextResponse.json({ error: "خدمة التأكيد معطلة حتى تهيئة البريد الإنتاجي." }, { status: 503 });
  const origin = accountEmailOrigin(request);
  if (!origin) return NextResponse.json({ error: "خدمة التأكيد غير مهيأة." }, { status: 503 });
  const parsed = emailSchema.safeParse((await request.json().catch(() => null))?.email);
  const limited = await enforceRateLimit(request, "resend", { limit: 8, windowMs: 15 * 60_000, identity: parsed.data, identityLimit: 4 });
  if (limited) return limited;
  if (!parsed.success) return NextResponse.json({ error: "بريد غير صالح." }, { status: 400 });

  const user = await db.user.findUnique({ where: { email: parsed.data } });
  let devVerificationUrl: string | undefined;
  if (user && !user.deletedAt && !user.emailVerifiedAt) {
    const token = randomToken();
    const row = await db.$transaction(async (tx) => {
      if (!(await lockActiveAccount(tx, user.id))) return null;
      const current = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { emailVerifiedAt: true } });
      if (current.emailVerifiedAt) return null;
      await tx.emailVerificationToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
      return tx.emailVerificationToken.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 24 * 60 * 60_000) } });
    });
    if (row) {
      const verificationUrl = `${origin}/api/auth/verify?token=${encodeURIComponent(token)}`;
      if (process.env.NODE_ENV !== "production") devVerificationUrl = verificationUrl;
      else try {
        await sendTransactionalEmail({ to: user.email, subject: "إعادة إرسال تأكيد بريد Money Coder", text: `أكد بريدك عبر الرابط: ${verificationUrl}`, html: `<p dir="rtl"><a href="${verificationUrl}">تأكيد البريد الإلكتروني</a></p>` });
      } catch {
        reportDegradedDependency("mail_delivery_failed", request);
        await db.emailVerificationToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }).catch(() => undefined);
      }
    }
  }
  return NextResponse.json({ message: "إن كان الحساب موجودًا وغير مؤكد فسيصل رابط جديد.", ...(devVerificationUrl ? { devVerificationUrl } : {}) });
}
