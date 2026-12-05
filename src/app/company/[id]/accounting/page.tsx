import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard-shell";
import { PilotWorkspace } from "@/components/pilot-workspace";
import { readPilotWorkspace } from "@/lib/pilot-reporting";
import { PilotError, pilotEnabled } from "@/lib/pilot-access";
import { reportFilters } from "@/application/pilot/contracts";

export default async function PilotPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!pilotEnabled()) notFound();
  const [user, { id }, query] = await Promise.all([requireUser(), params, searchParams]);
  if (!user.emailVerifiedAt || !z.uuid().safeParse(id).success) notFound();
  const parsed = reportFilters.safeParse({ period: query.period, account: query.account, report: query.report, journal: query.journal });
  if (!parsed.success) notFound();
  const data = await readPilotWorkspace(user.id, id, parsed.data).catch((error: unknown) => {
    if (error instanceof PilotError && error.status === 404) notFound();
    throw error;
  });
  return <DashboardShell user={user}>
    <PilotWorkspace key={`${id}:${query.lang}:${query.report}:${query.period}:${query.account}:${query.journal}`}
      data={data} filter={parsed.data} english={query.lang === "en"} />
  </DashboardShell>;
}
