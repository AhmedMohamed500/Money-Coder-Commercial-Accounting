import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authorizeOrganization, getSessionUser } from "@/lib/auth";
import { emailSchema } from "@/lib/schemas";
import { randomToken, sha256 } from "@/lib/security";
import { z } from "zod";
import { emailConfigured } from "@/lib/config";
import { sendTransactionalEmail } from "@/lib/email";
import { writeAudit } from "@/lib/audit";
import { canManageMembership, roleMatchesOrganization } from "@/lib/permissions";
import { accountEmailOrigin } from "@/lib/request-security";
import { enforceRateLimit } from "@/lib/rate-limit";
const schema=z.object({email:emailSchema,role:z.enum(["OFFICE_MANAGER","OFFICE_ACCOUNTANT","COMPANY_MANAGER","COMPANY_ACCOUNTANT","REVIEWER","VIEWER"])});
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}) {
  const user=await getSessionUser(); const {id}=await params;
  const actor = user ? await authorizeOrganization(user.id, id, "members:manage") : null;
  if (!user || !actor || actor.organizationId !== id) return NextResponse.json({error:"غير مصرح."},{status:403});
  if(process.env.NODE_ENV==="production"&&!emailConfigured()) return NextResponse.json({error:"إرسال الدعوات معطل حتى تهيئة البريد الإنتاجي."},{status:503});
  const parsed=schema.safeParse(await request.json().catch(()=>null));
  const limited = await enforceRateLimit(request, "invite", { limit: 30, windowMs: 15 * 60_000, identity: user.id, identityLimit: 10 });
  if (limited) return limited;
  if(!parsed.success) return NextResponse.json({error:"بيانات الدعوة غير صالحة."},{status:400});
  if (!canManageMembership(actor.role, parsed.data.role)) return NextResponse.json({ error: "لا يمكن دعوة عضو بدور مساوٍ أو أعلى." }, { status: 403 });
  const origin = accountEmailOrigin(request);
  if (!origin) return NextResponse.json({ error: "خدمة الدعوات غير مهيأة." }, { status: 503 });
  const org=await db.organization.findUnique({where:{id}});
  if(!org||org.deletedAt) return NextResponse.json({error:"الكيان غير موجود."},{status:404});
  if(!roleMatchesOrganization(parsed.data.role,org.type)) return NextResponse.json({error:"الدور لا يناسب نوع الكيان."},{status:400});
  const token=randomToken();
  const invite = await db.$transaction(async tx => {
    // Serialize invitations for the same organization, including an identical email on a competing instance.
    const [active] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Organization" WHERE id = ${id}::uuid AND "deletedAt" IS NULL FOR UPDATE`;
    if (!active) return null;
    const [membership, pending] = await Promise.all([
      tx.organizationMembership.findFirst({ where: { organizationId: id, user: { email: parsed.data.email }, deletedAt: null } }),
      tx.invitation.findFirst({ where: { organizationId: id, email: parsed.data.email, status: "PENDING", expiresAt: { gt: new Date() } } }),
    ]);
    if (membership || pending) return null;
    return tx.invitation.create({ data: { organizationId: id, email: parsed.data.email, role: parsed.data.role, tokenHash: sha256(token), invitedById: user.id, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60_000) } });
  });
  if (!invite) return NextResponse.json({ error: "توجد عضوية أو دعوة سارية لهذا البريد، أو الكيان غير متاح." }, { status: 409 });
  const invitationUrl=`${origin}/api/invitations/accept?token=${encodeURIComponent(token)}`;
  if(process.env.NODE_ENV==="production") {
    try {
      await sendTransactionalEmail({to:parsed.data.email,subject:`دعوة للانضمام إلى ${org.legalName}`,text:`تمت دعوتك للانضمام إلى ${org.legalName}. افتح الرابط خلال 7 أيام: ${invitationUrl}`,html:`<p dir="rtl">تمت دعوتك للانضمام إلى Money Coder.</p><p><a href="${invitationUrl}">قبول الدعوة</a></p>`});
    } catch {
      await db.invitation.update({where:{id:invite.id},data:{status:"REVOKED"}});
      return NextResponse.json({error:"تعذر تسليم الدعوة. لم يتم تفعيلها ويمكن إعادة المحاولة."},{status:503});
    }
  }
  await writeAudit({organizationId:id,actorUserId:user.id,action:"INVITATION_CREATED",entityType:"Invitation",entityId:invite.id,request});
  return NextResponse.json({id:invite.id,message:"تم إنشاء الدعوة.",...(process.env.NODE_ENV!=="production"?{devInvitationUrl:invitationUrl}:{})},{status:201});
}
