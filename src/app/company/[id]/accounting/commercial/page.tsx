import { notFound } from "next/navigation";
import { z } from "zod";
import { DashboardShell } from "@/components/dashboard-shell";
import { PilotCommercialWorkspace } from "@/components/pilot-commercial-workspace";
import { requireUser } from "@/lib/auth";
import { PilotError, pilotEnabled } from "@/lib/pilot-access";
import { readCommercialPilot, readWarehouseMenu, readWarehouseStock } from "@/lib/pilot-commercial";
import { decimal } from "@/application/public-trial/ledger";
import Link from "next/link";

export default async function CommercialPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ lang?: string; document?: string; warehouse?: string; panel?: string }> }) {
  if (!pilotEnabled()) notFound();
  const [user, { id }, query] = await Promise.all([requireUser(), params, searchParams]);
  if (!user.emailVerifiedAt || !z.uuid().safeParse(id).success || (query.document && !z.uuid().safeParse(query.document).success)) notFound();
  const data = await readCommercialPilot(user.id, id).catch((cause: unknown) => {
    if (cause instanceof PilotError && cause.status === 404) notFound();
    if (cause instanceof PilotError && cause.code === "COMMERCIAL_EGP_ONLY") return null;
    if (cause instanceof PilotError && cause.code === "WAREHOUSE_VIEW_RESTRICTED") return "warehouse-only" as const;
    throw cause;
  });
  if (data === "warehouse-only") {
    const english = query.lang === "en";
    const t = (ar: string, en: string) => english ? en : ar;
    const menu = await readWarehouseMenu(user.id, id);
    const warehouse = query.warehouse ? menu.find(row => row.id === query.warehouse) : menu[0];
    if (query.warehouse && !warehouse) notFound();
    const stock = warehouse && await readWarehouseStock(user.id, id, warehouse.id).catch((cause: unknown) => {
      if (cause instanceof PilotError && cause.status === 404) notFound();
      throw cause;
    });
    return <DashboardShell user={user}><section className="pilot-commercial" dir={english ? "ltr" : "rtl"} lang={english ? "en" : "ar"}>
      <header className="trial-card"><h1>{t("المستودعات المصرح بها", "Authorized warehouses")}</h1></header>
      <nav className="trial-actions" aria-label={t("اختر مستودعًا", "Choose a warehouse")}>{menu.map(row =>
        <Link className="trial-secondary" key={row.id} aria-current={warehouse?.id === row.id ? "page" : undefined}
          href={`/company/${id}/accounting/commercial?lang=${english ? "en" : "ar"}&warehouse=${row.id}`}>{row.name}</Link>)}</nav>
      <section className="trial-card"><h2>{warehouse?.name ?? t("لا يوجد مستودع مصرح لك بعرضه", "No warehouse assigned for viewing")}</h2>
        {stock && <ul className="trial-list">{stock.items.map(row => <li key={row.itemId}><span>{row.name}</span>
          <bdi>{row.quantity / 1000}{row.valueMinor !== undefined ? " · " + decimal(row.valueMinor) + " EGP" : ""}</bdi></li>)}</ul>}
      </section>
    </section></DashboardShell>;
  }
  return <DashboardShell user={user}>{data ? <PilotCommercialWorkspace key={`${id}:${query.lang}:${query.document}:${query.panel}`} initial={data}
    id={id} english={query.lang === "en"} focusDocument={query.document} openImports={query.panel === "imports"}/> :
    <section><h1>{query.lang === "en" ? "The commercial pilot currently uses EGP" : "الدفتر التجاري التجريبي يدعم الجنيه المصري حاليًا"}</h1>
      <Link href={`/company/${id}/accounting`}>الأستاذ والتقارير / Ledger and reports</Link></section>}</DashboardShell>;
}
