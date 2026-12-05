import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authorizeOrganization, getSessionUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { z } from "zod";
import { pilotEnabled } from "@/lib/pilot-access";
const schema=z.object({action:z.enum(["ACCEPT","REJECT","REVOKE","PILOT_SCOPE"]),permissions:z.array(z.enum(["organization:view","organization:edit","documents:view","documents:manage","audit:view","accounting:view","accounting:review"])).optional()});
export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}) {
  const user=await getSessionUser(); const {id}=await params;
  const engagement=await db.officeCompanyEngagement.findUnique({where:{id}});
  if(!user||!engagement||!(await authorizeOrganization(user.id,engagement.companyOrganizationId,"engagements:manage"))) return NextResponse.json({error:"غير مصرح."},{status:403});
  const parsed=schema.safeParse(await request.json().catch(()=>null));
  if(!parsed.success) return NextResponse.json({error:"الإجراء غير صالح."},{status:400});
  const pilotScope = parsed.data.permissions?.filter(permission => permission.startsWith("accounting:")) ?? [];
  if ((pilotScope.length || parsed.data.action === "PILOT_SCOPE") && !pilotEnabled()) return NextResponse.json({ error: "الميزة غير متاحة." }, { status: 404 });
  if (pilotScope.includes("accounting:review") && !pilotScope.includes("accounting:view")) return NextResponse.json({ error: "صلاحية المراجعة تتطلب صلاحية العرض." }, { status: 400 });
  if (parsed.data.action === "PILOT_SCOPE") {
    if (parsed.data.permissions?.some(permission => !permission.startsWith("accounting:"))) return NextResponse.json({ error: "النطاق غير صالح." }, { status: 400 });
    const updated = await db.$transaction(async tx => {
      const [active] = await tx.$queryRaw<Array<{ permissions: unknown }>>`SELECT permissions FROM "OfficeCompanyEngagement" WHERE id=${id}::uuid AND status='ACTIVE' AND "revokedAt" IS NULL FOR UPDATE`;
      if (!active || !(await authorizeOrganization(user.id, engagement.companyOrganizationId, "engagements:manage", tx))) return null;
      const existing = Array.isArray(active.permissions) ? active.permissions.filter((permission): permission is string => typeof permission === "string" && !permission.startsWith("accounting:")) : [];
      const result = await tx.officeCompanyEngagement.update({ where: { id }, data: { permissions: [...existing, ...pilotScope] } });
      await writeAudit({ organizationId: engagement.companyOrganizationId, actorUserId: user.id, action: "PILOT_OFFICE_SCOPE",
        entityType: "OfficeCompanyEngagement", entityId: id, metadata: { view: pilotScope.includes("accounting:view"), review: pilotScope.includes("accounting:review") }, request, client: tx });
      return result;
    });
    return updated ? NextResponse.json(updated) : NextResponse.json({ error: "التفويض غير نشط." }, { status: 409 });
  }
  const allowed=parsed.data.action==="REVOKE"?engagement.status==="ACTIVE":engagement.status==="PENDING";
  if(!allowed) return NextResponse.json({error:"انتقال حالة التفويض غير مسموح."},{status:409});
  const status=parsed.data.action==="ACCEPT"?"ACTIVE":parsed.data.action==="REJECT"?"REJECTED":"REVOKED";
  const existingPermissions=Array.isArray(engagement.permissions)?engagement.permissions.filter((item):item is string=>typeof item==="string"):[];
  const updated=await db.$transaction(async tx=>{
    const changed=await tx.officeCompanyEngagement.updateMany({where:{id,status:engagement.status,revokedAt:null},data:{status,permissions:parsed.data.permissions??existingPermissions,acceptedAt:status==="ACTIVE"?new Date():engagement.acceptedAt,revokedAt:status==="REVOKED"?new Date():null}});
    if (!changed.count) return null;
    if(status==="REVOKED") await tx.engagementStaff.deleteMany({where:{engagementId:id}});
    return tx.officeCompanyEngagement.findUniqueOrThrow({where:{id}});
  });
  if (!updated) return NextResponse.json({error:"تم تغيير حالة التفويض. حدّث الصفحة وأعد المحاولة."},{status:409});
  await writeAudit({organizationId:engagement.companyOrganizationId,actorUserId:user.id,action:`ENGAGEMENT_${status}`,entityType:"OfficeCompanyEngagement",entityId:id,request});
  return NextResponse.json(updated);
}
