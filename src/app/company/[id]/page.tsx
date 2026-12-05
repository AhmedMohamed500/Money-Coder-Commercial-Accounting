import { notFound } from "next/navigation";
import Link from "next/link";
import { DashboardShell, StatusPill } from "@/components/dashboard-shell";
import { CompanyWorkspace } from "@/components/company-workspace";
import { privateStorageAvailability } from "@/lib/storage";
import { organizationGrants, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { documentUploadsAllowed } from "@/lib/document-files";
import { pilotEnabled } from "@/lib/pilot-access";
import { validPermissions } from "@/lib/permissions";
import { PilotCompanyTeam } from "@/components/pilot-team";

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const grants = await organizationGrants(user.id, id);
  if (!grants.has("organization:view")) notFound();
  const editable = grants.has("organization:edit");
  const organization = await db.organization.findFirst({ where: { id, type: "COMMERCIAL_COMPANY", deletedAt: null }, select: {
    id: true, legalName: true, tradeName: true, englishName: true, onboardingStatus: true,
    profile: editable, legalDetails: editable, addresses: editable, contacts: editable,
    accountingSettings: grants.has("settings:view"),
    fiscalYears: grants.has("settings:view") && { orderBy: { startsAt: "desc" } },
    bankAccounts: grants.has("banking:view") && { where: { deletedAt: null }, orderBy: { createdAt: "desc" } },
  } });
  if (!organization) notFound();
  const [documents, companyEngagements, canUpload] = await Promise.all([
    grants.has("documents:view") ? db.companyDocument.findMany({ where: { organizationId: id, deletedAt: null, fileAsset: { organizationId: id, deletedAt: null } },
      orderBy: { createdAt: "desc" }, select: { id: true, title: true, category: true, createdAt: true, fileAsset: { select: { originalName: true, sizeBytes: true } } } }) : [],
    grants.has("engagements:view") ? db.officeCompanyEngagement.findMany({ where: { companyOrganizationId: id, office: { deletedAt: null } },
      orderBy: { createdAt: "desc" }, select: { id: true, status: true, permissions: true, office: { select: { legalName: true, tradeName: true } } } }) : [],
    grants.has("documents:manage") && documentUploadsAllowed() ? privateStorageAvailability().then(storage => storage.available) : false,
  ]);
  return <DashboardShell user={user}>
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div><p className="font-bold text-teal-700">شركة تجارية</p><h1 className="mt-1 text-3xl font-black">{organization.tradeName || organization.legalName}</h1><p className="muted mt-2">أكمل الملف على ست خطوات واحفظ كل خطوة بصورة مستقلة.</p></div>
      <div className="flex flex-wrap gap-2">
        <StatusPill complete={organization.onboardingStatus === "COMPLETE"} />
        {pilotEnabled() && grants.has("accounting:view") && <Link className="btn-secondary" href={`/company/${id}/accounting`}>فتح المحاسبة والتقارير</Link>}
        {pilotEnabled() && grants.has("accounting:view") && <Link className="btn-secondary" href={`/company/${id}/accounting/commercial`}>فتح الدفتر التجاري</Link>}
      </div>
    </div>
    <CompanyWorkspace organization={{ ...organization, profile: organization.profile ?? null, legalDetails: organization.legalDetails ?? null,
      addresses: organization.addresses ?? [], contacts: organization.contacts ?? [], accountingSettings: organization.accountingSettings ?? null,
      fiscalYears: organization.fiscalYears ?? [], bankAccounts: organization.bankAccounts ?? [], documents, companyEngagements }}
      canEdit={editable} canEditSettings={grants.has("settings:manage")} canEditBanking={grants.has("banking:manage")}
      canSeeBanking={grants.has("banking:view")} canDocuments={grants.has("documents:manage")} canEngagements={grants.has("engagements:manage")} storageReady={canUpload} />
    {pilotEnabled() && (grants.has("members:manage") || grants.has("engagements:manage")) &&
      <PilotCompanyTeam organizationId={id} invite={grants.has("members:manage")} engagements={grants.has("engagements:manage")
        ? companyEngagements.filter(item => item.status === "ACTIVE").map(item => {
          const scope = validPermissions(item.permissions);
          return { id: item.id, name: item.office.tradeName || item.office.legalName, view: scope.includes("accounting:view"), review: scope.includes("accounting:review") };
        }) : []} />}
  </DashboardShell>;
}
