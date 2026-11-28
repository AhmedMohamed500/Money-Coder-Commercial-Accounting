import { notFound } from "next/navigation";
import { DashboardShell, StatusPill } from "@/components/dashboard-shell";
import { OfficeWorkspace } from "@/components/office-workspace";
import { organizationGrants, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

export default async function OfficePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const grants = await organizationGrants(user.id, id);
  if (!grants.has("organization:view")) notFound();
  const office = await db.organization.findFirst({ where: { id, type: "ACCOUNTING_OFFICE", deletedAt: null }, select: {
    id: true, legalName: true, tradeName: true, englishName: true, onboardingStatus: true,
    profile: grants.has("organization:edit"), addresses: grants.has("organization:edit"),
    auditEvents: grants.has("audit:view") && {
      orderBy: { createdAt: "desc" }, take: 15, select: { id: true, action: true, createdAt: true, entityType: true },
    },
  } });
  if (!office) notFound();
  const [memberships, officeEngagements] = await Promise.all([
    grants.has("members:view") ? db.organizationMembership.findMany({ where: { organizationId: id, deletedAt: null }, orderBy: { createdAt: "asc" },
      select: { id: true, userId: true, role: true, status: true, user: { select: { displayName: true, email: true } } } }) : [],
    grants.has("engagements:view") ? db.officeCompanyEngagement.findMany({ where: { officeOrganizationId: id, company: { deletedAt: null } },
      orderBy: { createdAt: "desc" }, select: { id: true, status: true, createdAt: true, company: { select: { id: true, legalName: true, tradeName: true } } } }) : [],
  ]);
  return <DashboardShell user={user}>
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div><p className="font-bold text-blue-700">مكتب محاسبة</p><h1 className="mt-1 text-3xl font-black">{office.tradeName || office.legalName}</h1><p className="muted mt-2">إدارة ملف المكتب والفريق وعلاقات العملاء.</p></div>
      <StatusPill complete={office.onboardingStatus === "COMPLETE"} />
    </div>
    <OfficeWorkspace office={{ ...office, profile: office.profile ?? null, addresses: office.addresses ?? [], memberships,
      officeEngagements, auditEvents: office.auditEvents ?? [] }} currentUserId={user.id}
      canEdit={grants.has("organization:edit")} canMembers={grants.has("members:manage")} canEngagements={grants.has("engagements:manage")} />
  </DashboardShell>;
}
