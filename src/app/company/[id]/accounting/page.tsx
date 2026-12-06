import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard-shell";
import { PilotWorkspace } from "@/components/pilot-workspace";
import { readPilotWorkspace } from "@/lib/pilot-reporting";
import { PilotError, pilotEnabled } from "@/lib/pilot-access";
import { reportFilters } from "@/application/pilot/contracts";
import { pilotFinanceEnabled } from "@/lib/pilot-finance-access";

export default async function PilotPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!pilotEnabled()) notFound();
  const [user, { id }, query] = await Promise.all([requireUser(), params, searchParams]);
  if (!user.emailVerifiedAt || !z.uuid().safeParse(id).success) notFound();
  const parsed = reportFilters.safeParse({ period: query.period, account: query.account, report: query.report, journal: query.journal, after: query.after });
  if (!parsed.success) notFound();
  const data = await readPilotWorkspace(user.id, id, parsed.data).catch((error: unknown) => {
    if (error instanceof PilotError && error.status === 404) notFound();
    if (error instanceof PilotError && error.code === "WAREHOUSE_VIEW_RESTRICTED") return null;
    throw error;
  });
  if (!data) return <DashboardShell user={user}><section>
    <h1>{query.lang === "en" ? "Warehouse scope required" : "عرض الأستاذ يتطلب صلاحيات المخزون المناسبة"}</h1>
    <a href={`/company/${id}/accounting/commercial?lang=${query.lang === "en" ? "en" : "ar"}`}>
      {query.lang === "en" ? "View assigned warehouses" : "عرض المستودعات المصرح بها"}</a>
  </section></DashboardShell>;
  return <DashboardShell user={user}>
    {pilotFinanceEnabled()&&<a className="btn-secondary" href={`/company/${id}/accounting/advanced?lang=${query.lang==="en"?"en":"ar"}`}>
      {query.lang==="en"?"Advanced financial management":"الإدارة المالية المتقدمة"}</a>}
    <PilotWorkspace key={`${id}:${query.lang}:${query.report}:${query.period}:${query.account}:${query.journal}:${query.after}`}
      data={data} filter={parsed.data} english={query.lang === "en"} />
  </DashboardShell>;
}
