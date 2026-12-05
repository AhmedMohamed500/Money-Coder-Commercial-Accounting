"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { readCommercialPilot } from "@/lib/pilot-commercial";
import { CommercialWorkspace, type CommercialDispatch } from "./public-trial/commercial-workspace";
import { InventoryWorkspace } from "./public-trial/inventory-workspace";
import { PilotExcelBridge } from "./pilot-excel-bridge";
import { inventoryBook, stockGrants } from "@/application/public-trial/inventory";
import { localized, messages } from "./public-trial/labels";
import "./pilot-commercial.css";

type Workspace = Awaited<ReturnType<typeof readCommercialPilot>>;

export function PilotCommercialWorkspace({ initial, id, english, focusDocument, openImports }: { initial: Workspace; id: string; english: boolean; focusDocument?: string; openImports?: boolean }) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [failure, setFailure] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [professional, setProfessional] = useState(false);
  const [inventory, setInventory] = useState(false);
  const [showImport, setShowImport] = useState(initial.syntheticImport && Boolean(openImports));
  const [warehouseMember, selectWarehouseMember] = useState("");
  const [assignedWarehouse, selectAssignedWarehouse] = useState("");
  const pending = useRef(new Map<string, string>());
  const locked = useRef(false);
  const t = (ar: string, en: string) => english ? en : ar;
  const root = `/company/${id}/accounting`;
  const api = `/api/organizations/${id}/commercial`;
  const warehouses = inventoryBook(data.state)?.warehouses ?? [];

  async function refresh() {
    const response = await fetch(api, { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).code ?? "TEMPORARILY_UNAVAILABLE");
    setData(await response.json());
  }

  const dispatch: CommercialDispatch = (command, done) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true); setFailure(""); setSaved(false);
    const fingerprint = JSON.stringify(command);
    const requestId = pending.current.get(fingerprint) ?? crypto.randomUUID();
    if (pending.current.size >= 40) pending.current.clear();
    pending.current.set(fingerprint, requestId);
    void (async () => {
      try {
        const response = await fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ requestId, command }) });
        const body = await response.json();
        if (!response.ok) {
          if (response.status < 500) pending.current.delete(fingerprint);
          if (body.code === "STALE") await refresh();
          throw new Error(body.code ?? "TEMPORARILY_UNAVAILABLE");
        }
        await refresh();
        pending.current.delete(fingerprint);
        setSaved(true);
        done?.(body.id);
      } catch (cause) {
        setFailure(cause instanceof Error ? cause.message : "TEMPORARILY_UNAVAILABLE");
      } finally { locked.current = false; setBusy(false); }
    })();
  };

  return <section className="pilot-commercial" lang={english ? "en" : "ar"} dir={english ? "ltr" : "rtl"}>
    <header className="trial-card"><h1>{t("الفواتير والدفتر التجاري", "Invoices & commercial books")}</h1>
      <div className="trial-actions">
        <button type="button" className="trial-secondary" aria-pressed={!inventory && !showImport} onClick={() => { setInventory(false); setShowImport(false); }}>{t("الدفتر التجاري", "Commercial workspace")}</button>
        <button type="button" className="trial-secondary" aria-pressed={inventory} onClick={() => { setInventory(true); setShowImport(false); }}>{t("المخزون والتكاليف", "Inventory and costs")}</button>
        {data.syntheticImport && <button type="button" className="trial-secondary" aria-pressed={showImport} onClick={() => { setShowImport(true); setInventory(false); }}>
          {t("ترحيل Excel الاختباري", "Synthetic Excel Bridge")}</button>}
        <Link className="trial-secondary" href={`${root}?lang=${english ? "en" : "ar"}`}>{t("الأستاذ والتقارير", "Ledger and reports")}</Link>
        <Link className="trial-secondary" href={`${root}/commercial?lang=${english ? "ar" : "en"}${showImport ? "&panel=imports" : focusDocument ? `&document=${focusDocument}` : ""}`}>{english ? "العربية" : "English"}</Link>
        <button type="button" className="trial-secondary" aria-pressed={!professional} onClick={() => setProfessional(false)}>{t("الوضع المبسط", "Guided mode")}</button>
        <button type="button" className="trial-secondary" aria-pressed={professional} onClick={() => setProfessional(true)}>{t("الوضع الاحترافي", "Professional mode")}</button>
      </div>
    </header>
    {!professional && <aside className="v41-guide"><strong>{t("مساعدك المحاسبي", "Accounting guide")}</strong>
      <p>{showImport ? t("اختر القالب وراجع الأعمدة والصفوف الافتراضية. قدّم الدفعة لمراجع مستقل قبل حفظها في الشركة.", "Select a template and check the fictional rows. Submit the batch for independent review before saving it to the company.") : t("أضف طرفًا، ثم احفظ الفاتورة لعرض القيد. مستخدم آخر مخوّل يعتمد المستند، وبعد الترحيل يظهر الرصيد في التقارير.", "Add a party, then save the invoice to preview its journal. An authorized second person approves it. Posting updates the reports.")}</p></aside>}
    {saved && <p role="status" className="v41-guide">{t("تم الحفظ في دفتر الشركة.", "Saved in the company ledger.")}</p>}
    {failure && <p role="alert" className="v41-error">{messages[failure] ? localized(t, messages[failure]) : t("تعذر تنفيذ العملية. حدّث البيانات وحاول مرة أخرى.", "The action could not finish. Refresh and retry.")}</p>}
    {inventory && data.grants.control && data.warehouseMembers.length > 0 && warehouses.length > 0 && <section className="trial-card">
      <h2>{t("صلاحيات المستودعات", "Warehouse permissions")}</h2>
      <p>{t("تطبيق نطاق على عضو يحصر وصوله إلى المستودعات المحددة له. اترك الصلاحية فارغة لإزالتها من المستودع المختار.",
        "Scoping a member restricts them to their assigned warehouses. Leave permissions unchecked to revoke access to the selected warehouse.")}</p>
      <form className="trial-fields" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        dispatch({ action: "stock-access", userId: warehouseMember, warehouseId: assignedWarehouse, grants: stockGrants.filter(grant => form.has(grant)) });
      }}>
        <label>{t("الموظف", "Member")}<select value={warehouseMember} onChange={event => selectWarehouseMember(event.target.value)} required>
          <option value="">{t("اختر موظفًا", "Choose a member")}</option>{data.warehouseMembers.map(row => <option key={row.userId} value={row.userId}>{row.user.displayName}</option>)}</select></label>
        <label>{t("المستودع المخصص", "Assigned warehouse")}<select value={assignedWarehouse} onChange={event => selectAssignedWarehouse(event.target.value)} required>
          <option value="">{t("اختر مستودعًا", "Choose a warehouse")}</option>{warehouses.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <fieldset key={warehouseMember + ":" + assignedWarehouse + ":" + JSON.stringify(data.warehouseScopes[warehouseMember]?.[assignedWarehouse])}>
          <legend>{t("الصلاحيات", "Permissions")}</legend>
          {stockGrants.map((grant, index) => <label key={grant}><input type="checkbox" name={grant} defaultChecked={data.warehouseScopes[warehouseMember]?.[assignedWarehouse]?.includes(grant)}/>{" "}
            {t(["عرض", "التكلفة", "إنشاء", "استلام", "صرف", "جرد", "تحويل", "مراجعة"][index], ["View", "Costs", "Create", "Receive", "Issue", "Count", "Transfer", "Review"][index])}</label>)}
        </fieldset>
        <button type="submit" disabled={busy}>{t("حفظ صلاحيات المستودع", "Save warehouse permissions")}</button>
      </form>
    </section>}
    {data.ready ? showImport ? <PilotExcelBridge id={id} state={data.state} t={t} refresh={refresh}/>
      : inventory ? <InventoryWorkspace state={data.state} {...{t, busy, dispatch, professional}}
      access={{ ...data.grants, authored: data.authored, authoredOrders: data.authoredOrders }}
      openJournal={journal => router.push(`${root}?journal=${journal}&lang=${english ? "en" : "ar"}`)}/>
      : <CommercialWorkspace state={data.state} {...{t, busy, dispatch, focusDocument}} access={{ ...data.grants, authored: data.authored }}
      openJournal={journal => router.push(`${root}?journal=${journal}&lang=${english ? "en" : "ar"}`)}/>
      : <p>{localized(t, messages.BOOK_REQUIRED)}</p>}
  </section>;
}
