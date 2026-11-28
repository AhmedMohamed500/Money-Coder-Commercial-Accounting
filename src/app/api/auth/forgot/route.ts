import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { emailSchema } from "@/lib/schemas";
import { randomToken, sha256 } from "@/lib/security";
import { enforceRateLimit } from "@/lib/rate-limit";
import { databaseConfigured, emailConfigured } from "@/lib/config";
import { sendTransactionalEmail } from "@/lib/email";
import { databaseFailureResponse } from "@/lib/api-errors";
import { accountEmailOrigin } from "@/lib/request-security";
import { lockActiveAccount } from "@/lib/auth";
import { reportDegradedDependency } from "@/lib/operational-log";
export async function POST(request: Request) {
  try { return await forgotRequest(request); }
  catch (cause) { const response=databaseFailureResponse(cause); if(response) return response; throw cause; }
}
async function forgotRequest(request: Request) {
  if(!databaseConfigured()) return NextResponse.json({error:"خدمة الاستعادة غير مهيأة على هذه البيئة."},{status:503});
  if(process.env.NODE_ENV==="production"&&!emailConfigured()) return NextResponse.json({error:"خدمة الاستعادة معطلة حتى تهيئة البريد الإنتاجي."},{status:503});
  const origin = accountEmailOrigin(request);
  if (!origin) return NextResponse.json({ error: "خدمة الاستعادة غير مهيأة." }, { status: 503 });
  const email = emailSchema.safeParse((await request.json().catch(()=>null))?.email);
  const limited = await enforceRateLimit(request, "forgot", { limit: 8, windowMs: 15 * 60_000, identity: email.data, identityLimit: 4 });
  if (limited) return limited;
  if (!email.success) return NextResponse.json({ error: "بريد غير صالح." }, { status: 400 });
  const user = await db.user.findUnique({ where: { email: email.data } }); let devResetUrl: string | undefined;
  if (user && !user.deletedAt) {
    const token = randomToken();
    const row = await db.$transaction(async tx => {
      if (!(await lockActiveAccount(tx, user.id))) return null;
      return tx.passwordResetToken.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 30 * 60_000) } });
    });
    if (row) {
      const resetUrl = `${origin}/auth/reset-password?token=${encodeURIComponent(token)}`;
      if (process.env.NODE_ENV !== "production") devResetUrl = resetUrl;
      else try { await sendTransactionalEmail({to:user.email,subject:"استعادة كلمة مرور Money Coder",text:`استخدم رابط الاستعادة خلال 30 دقيقة: ${resetUrl}`,html:`<p dir="rtl">استخدم الرابط التالي خلال 30 دقيقة:</p><p><a href="${resetUrl}">استعادة كلمة المرور</a></p>`}); }
      catch {
        reportDegradedDependency("mail_delivery_failed", request);
        await db.passwordResetToken.delete({ where: { id: row.id } }).catch(() => undefined);
      }
    }
  }
  return NextResponse.json({ message: "إن كان البريد مسجلًا فسيصل رابط الاستعادة.", ...(devResetUrl ? { devResetUrl } : {}) });
}
