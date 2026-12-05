import { notFound } from "next/navigation";
import { z } from "zod";
import { DashboardShell } from "@/components/dashboard-shell";
import { PilotCommercialWorkspace } from "@/components/pilot-commercial-workspace";
import { requireUser } from "@/lib/auth";
import { PilotError, pilotEnabled } from "@/lib/pilot-access";
import { readCommercialPilot } from "@/lib/pilot-commercial";
import Link from "next/link";

export default async function CommercialPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ lang?: string; document?: string }> }) {
  if (!pilotEnabled()) notFound();
  const [user, { id }, query] = await Promise.all([requireUser(), params, searchParams]);
  if (!user.emailVerifiedAt || !z.uuid().safeParse(id).success || (query.document && !z.uuid().safeParse(query.document).success)) notFound();
  const data = await readCommercialPilot(user.id, id).catch((cause: unknown) => {
    if (cause instanceof PilotError && cause.status === 404) notFound();
    if (cause instanceof PilotError && cause.code === "COMMERCIAL_EGP_ONLY") return null;
    throw cause;
  });
  return <DashboardShell user={user}>{data ? <PilotCommercialWorkspace key={`${id}:${query.lang}:${query.document}`} initial={data}
    id={id} english={query.lang === "en"} focusDocument={query.document}/> :
    <section><h1>{query.lang === "en" ? "The commercial pilot currently uses EGP" : "الدفتر التجاري التجريبي يدعم الجنيه المصري حاليًا"}</h1>
      <Link href={`/company/${id}/accounting`}>الأستاذ والتقارير / Ledger and reports</Link></section>}</DashboardShell>;
}
