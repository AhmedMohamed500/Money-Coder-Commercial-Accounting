import { notFound } from "next/navigation";
import { z } from "zod";
import { DashboardShell } from "@/components/dashboard-shell";
import { PilotCommercialOffice } from "@/components/pilot-commercial-office";
import { requireUser } from "@/lib/auth";
import { PilotError, pilotEnabled } from "@/lib/pilot-access";
import { readCommercialOffice } from "@/lib/pilot-commercial-office";

export default async function OfficeCommercialPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ lang?: string }> }) {
  if (!pilotEnabled()) notFound();
  const [user, { id }, query] = await Promise.all([requireUser(), params, searchParams]);
  if (!user.emailVerifiedAt || !z.uuid().safeParse(id).success) notFound();
  const office = await readCommercialOffice(user.id, id).catch((error: unknown) => {
    if (error instanceof PilotError && error.status === 404) notFound();
    throw error;
  });
  return <DashboardShell user={user}><PilotCommercialOffice key={`${id}:${query.lang}`} office={office} officeId={id} english={query.lang === "en"}/></DashboardShell>;
}
