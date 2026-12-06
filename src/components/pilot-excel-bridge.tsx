"use client";

import { useEffect, useState } from "react";
import type { BridgeImport } from "@/application/public-trial/excel-bridge";
import { decimal, type Trial } from "@/application/public-trial/ledger";
import type { readPilotImports } from "@/lib/pilot-excel-bridge";
import { ExcelBridge } from "./public-trial/excel-bridge";
import { localized, messages, type Translate } from "./public-trial/labels";

type History = Awaited<ReturnType<typeof readPilotImports>>;
const statuses: Record<string, readonly [string, string] | undefined> = {
  STAGED: ["بانتظار المراجعة", "Awaiting review"],
  APPROVED: ["معتمدة", "Approved"],
  COMMITTED: ["محفوظة", "Committed"],
  REJECTED: ["مرفوضة", "Rejected"],
} as const;
type Preview = { count: number; drafts: number; debit: number; credit: number; errors: { row: number; code: string }[] };
export function PilotExcelBridge({ id, state, refresh, t }: { id: string; state: Trial; refresh(): Promise<void>; t: Translate }) {
  const url = "/api/organizations/" + id + "/pilot-imports";
  const [data, setData] = useState<History>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState(false);
  const load = async () => {
    const response = await fetch(url, { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.code ?? "TEMPORARILY_UNAVAILABLE");
    return body as History;
  };
  useEffect(() => {
    let alive = true;
    void fetch(url, { cache: "no-store" }).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.code ?? "TEMPORARILY_UNAVAILABLE");
      if (alive) setData(body);
    }).catch(cause => { if (alive) setError(cause.message); });
    return () => { alive = false; };
  }, [url]);

  async function command(input: unknown) {
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.code ?? "TEMPORARILY_UNAVAILABLE");
    return body;
  }
  async function stage(batch: BridgeImport) {
    const result = await command({ action: "stage", batch });
    if (!result.id) throw new Error("BRIDGE_REVALIDATE");
    setData(await load());
    setUpdated(true);
  }
  async function transition(action: "approve" | "commit" | "reject", row: History["batches"][number]) {
    setError(""); setUpdated(false); setBusy(true);
    try {
      await command({ action, id: row.id, version: row.version });
      setData(await load());
      if (action === "commit") await refresh();
      setUpdated(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "TEMPORARILY_UNAVAILABLE"); }
    finally { setBusy(false); }
  }
  return <>
    {data?.grants.draft && <ExcelBridge state={state} t={t} busy={busy}
      remote={{ advanced: data.advanced, preview: async batch => await command({ action: "preview", batch }) as Preview, stage }}/>}
    <section className="trial-card"><h2>{t("دفعات ترحيل Pilot", "Pilot import batches")}</h2>
      {error && <p role="alert">{messages[error] ? localized(t, messages[error]) : error}</p>}
      {updated && <p role="status">{t("تم تحديث الدفعة.", "Import batch updated.")}</p>}
      {error && !data && <button type="button" className="trial-secondary" onClick={() => {
        setError("");
        void load().then(setData).catch(cause => setError(cause.message));
      }}>{t("إعادة المحاولة", "Retry")}</button>}
      {!data ? !error && <p role="status">{t("جارٍ تحميل الدفعات", "Loading import batches")}</p>
        : !data.batches.length ? <p>{t("لا توجد دفعات محفوظة لهذه الشركة.", "No import batches for this company.")}</p> : <ul className="trial-list">{data.batches.map(row => {
        const summary = row.summary as unknown as Partial<Preview>;
        const review = data.grants.review && row.authorId !== data.viewerId;
        return <li key={row.id}><div><strong><bdi>{row.fingerprint.slice(0, 12)}</bdi></strong> · {localized(t, statuses[row.status] ?? ["حالة غير معروفة", "Unknown status"])}
          <small>{summary.count ?? 0} {t("سطر", "rows")} · {summary.drafts ?? 0} {t("مسودة", "drafts")} ·
            <bdi>{decimal(summary.debit ?? 0)} / {decimal(summary.credit ?? 0)} EGP</bdi></small></div>
          <div className="trial-actions">
            {review && row.status === "STAGED" && <button type="button" disabled={busy} onClick={() => void transition("approve", row)}>{t("اعتماد الدفعة", "Approve batch")}</button>}
            {review && (row.status === "STAGED" || row.status === "APPROVED") && <button type="button" className="trial-secondary" disabled={busy}
              onClick={() => void transition("reject", row)}>{t("رفض الدفعة", "Reject batch")}</button>}
            {data.grants.control && row.status === "APPROVED" && <button type="button" disabled={busy} onClick={() => void transition("commit", row)}>{t("حفظ الدفعة المعتمدة", "Commit approved batch")}</button>}
          </div></li>;
      })}</ul>}
    </section>
  </>;
}
