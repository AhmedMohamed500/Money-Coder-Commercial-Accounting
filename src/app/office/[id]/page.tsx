import { notFound } from "next/navigation";
import { DashboardShell, StatusPill } from "@/components/dashboard-shell";
import { OfficeWorkspace } from "@/components/office-workspace";
import { organizationGrants, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { pilotEnabled } from "@/lib/pilot-access";
import { intersectPermissions, mergePermissions, validPermissions } from "@/lib/permissions";
import { PilotOfficeTeam } from "@/components/pilot-team";
import Link from "next/link";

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
  const pilot = pilotEnabled();
  const canAssign = grants.has("engagements:manage");
  const [memberships, officeEngagements, assignments] = await Promise.all([
    grants.has("members:view") ? db.organizationMembership.findMany({ where: { organizationId: id, deletedAt: null }, orderBy: { createdAt: "asc" },
      select: { id: true, userId: true, role: true, status: true, user: { select: { displayName: true, email: true } } } }) : [],
    grants.has("engagements:view") ? db.officeCompanyEngagement.findMany({ where: { officeOrganizationId: id, company: { deletedAt: null },
      ...(pilot && !canAssign ? { status: "ACTIVE" as const, revokedAt: null,
        staff: { some: { userId: user.id, membership: { organizationId: id, userId: user.id, status: "ACTIVE", deletedAt: null } } } } : {}) },
      orderBy: { createdAt: "desc" }, select: { id: true, status: true, permissions: true, createdAt: true, company: { select: { id: true, legalName: true, tradeName: true } } } }) : [],
    pilot ? db.engagementStaff.findMany({ where: { userId: user.id, membership: { organizationId: id, userId: user.id, status: "ACTIVE", deletedAt: null },
      engagement: { officeOrganizationId: id, status: "ACTIVE", revokedAt: null, company: { deletedAt: null } } },
      select: { permissions: true, membership: { select: { role: true, permissions: true } }, engagement: {
        select: { permissions: true, company: { select: { id: true, legalName: true, tradeName: true } } } } } }) : [],
  ]);
  const assigned = assignments.filter(item => intersectPermissions(
    intersectPermissions(item.permissions, item.engagement.permissions), mergePermissions(item.membership.role, item.membership.permissions),
  ).includes("accounting:view")).map(({ engagement: { company } }) => ({ id: company.id, name: company.tradeName || company.legalName }));
  return <DashboardShell user={user}>
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div><p className="font-bold text-blue-700">مكتب محاسبة</p><h1 className="mt-1 text-3xl font-black">{office.tradeName || office.legalName}</h1><p className="muted mt-2">إدارة ملف المكتب والفريق وعلاقات العملاء.</p></div>
      <StatusPill complete={office.onboardingStatus === "COMPLETE"} />
      {pilot && <Link className="btn-secondary" href={`/office/${id}/commercial`}>مراجعة عملاء المكتب</Link>}
    </div>
    <OfficeWorkspace office={{ ...office, profile: office.profile ?? null, addresses: office.addresses ?? [], memberships,
      officeEngagements, auditEvents: office.auditEvents ?? [] }} currentUserId={user.id}
      canEdit={grants.has("organization:edit")} canMembers={grants.has("members:manage")} canEngagements={grants.has("engagements:manage")} />
    {pilot && <PilotOfficeTeam assigned={assigned} staff={canAssign ? memberships.filter(member => member.status === "ACTIVE" && member.role !== "VIEWER")
      .map(member => ({ id: member.id, displayName: member.user.displayName })) : []}
      clients={canAssign ? officeEngagements.filter(item => item.status === "ACTIVE" && validPermissions(item.permissions).includes("accounting:view"))
        .map(item => ({ id: item.id, name: item.company.tradeName || item.company.legalName,
          review: validPermissions(item.permissions).includes("accounting:review") })) : []} />}
  </DashboardShell>;
}
