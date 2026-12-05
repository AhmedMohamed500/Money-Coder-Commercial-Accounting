"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { readCommercialOffice } from "@/lib/pilot-commercial-office";
import { decimal } from "@/application/public-trial/ledger";
import { commercialRuleLabel } from "./public-trial/commercial-workspace";
import "./pilot-commercial.css";

type Office = Awaited<ReturnType<typeof readCommercialOffice>>;

export function PilotCommercialOffice({ office, officeId, english }: { office: Office; officeId: string; english: boolean }) {
  const router = useRouter();
  const [companyId, select] = useState(office.clients[0]?.companyId ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"saved" | "failed" | null>(null);
  const pending = useRef<{ key: string; id: string } | null>(null);
  const t = (ar: string, en: string) => english ? en : ar;
  const selected = office.clients.find(item => item.companyId === companyId) ?? office.clients[0];
  const lang = english ? "en" : "ar";

  async function review(event: FormEvent<HTMLFormElement>, documentId: string) {
    event.preventDefault();
    if (!selected || busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = { companyId: selected.companyId, documentId, note: String(data.get("note") ?? "").trim(), done: data.has("done") };
    const key = JSON.stringify(payload);
    const requestId = pending.current?.key === key ? pending.current.id : crypto.randomUUID();
    pending.current = { key, id: requestId };
    setBusy(true); setResult(null);
    try {
      const response = await fetch(`/api/offices/${officeId}/commercial-review`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload, requestId }) });
      if (!response.ok) throw new Error();
      form.reset(); pending.current = null; setResult("saved"); router.refresh();
    } catch { setResult("failed"); }
    finally { setBusy(false); }
  }

  return <section className="pilot-commercial" lang={lang} dir={english ? "ltr" : "rtl"}>
    <header className="trial-card"><h1>{t("مراجعة عملاء المكتب", "Client review workspace")}</h1><p>{office.name}</p>
      <div className="trial-actions"><Link className="trial-secondary" href={`/office/${officeId}`}>{t("ملف المكتب والتعيينات", "Office profile & assignments")}</Link>
        <Link className="trial-secondary" href={`/office/${officeId}/commercial?lang=${english ? "ar" : "en"}`}>{english ? "العربية" : "English"}</Link></div>
      <label>{t("الشركة المفوضة", "Authorized company")}<select value={selected?.companyId ?? ""} onChange={event => { select(event.target.value); setResult(null); }}>
        {!office.clients.length && <option value="">{t("لا توجد شركات مفوضة ومُسندة", "No authorized and assigned companies")}</option>}
        {office.clients.map(item => <option key={item.companyId} value={item.companyId}>{item.name}</option>)}</select></label>
    </header>
    {selected && <>
      <section className="trial-card"><h2>{t("ملخص الشركة", "Company summary")}</h2>
        <p>{t("المحاسبون المعيّنون", "Assigned accountants")} · {selected.staff.join("، ")}</p>
        {selected.currency && <div className="trial-metrics v4-kpis">{[[t("إيرادات", "Revenue"), selected.financial.revenue], [t("مصروفات", "Expenses"), selected.financial.expenses],
          [t("صافي النتيجة", "Net result"), selected.financial.profit], [t("أصول", "Assets"), selected.financial.assets], [t("التزامات", "Liabilities"), selected.financial.liabilities],
          ...(selected.balances ? [[t("مدينون", "Receivables"), decimal(selected.balances.receivable)], [t("دائنون", "Payables"), decimal(selected.balances.payable)]] : [])]
          .map(([label, amount]) => <div key={label}>{label}<strong><bdi>{amount} {selected.currency}</bdi></strong></div>)}</div>}
        {selected.balances?.through && <p>{t("الأرصدة المفتوحة حتى", "Outstanding through")} <bdi>{selected.balances.through}</bdi></p>}
      </section>
      <section className="trial-card"><h2>{t("مهام مراجعة الفواتير والقيود", "Invoice and journal review tasks")}</h2>
        {result && <p role={result === "saved" ? "status" : "alert"}>{result === "saved" ? t("تم تسجيل ملاحظة المكتب.", "Office review note saved.") : t("تعذر تسجيل الملاحظة. تحقق من التفويض وحالة المستند.", "Could not save the note. Check delegation and document status.")}</p>}
        {selected.pending.length ? <ul className="trial-list">{selected.pending.map(item => <li key={item.id}>
          <div><strong>{item.reference}</strong><small><bdi>{item.date}</bdi> · {item.completed ? t("متابعة المكتب مكتملة", "Office review complete") : t("بانتظار متابعة المكتب", "Awaiting office review")}</small>
            {item.missing === true && <small>{t("لا يوجد مرفق مصدر مرتبط", "Source attachment missing")}</small>}</div>
          <Link className="trial-secondary" href={item.commercialId ? `/company/${selected.companyId}/accounting/commercial?lang=${lang}&document=${item.commercialId}`
            : `/company/${selected.companyId}/accounting?lang=${lang}&journal=${item.id}`}>{t("افتح للمراجعة", "Open for review")}</Link>
          {item.commercialId && selected.review && <details><summary>{t("ملاحظة المحاسب", "Accountant note")}</summary>
            <form onSubmit={event => void review(event, item.commercialId!)} className="trial-fields">
              <label>{t("التعليق", "Comment")}<textarea name="note" required maxLength={600}/></label>
              <label><input type="checkbox" name="done" defaultChecked={item.completed}/> {t("متابعة المكتب مكتملة", "Office review complete")}</label>
              <button disabled={busy}>{t("حفظ الملاحظة", "Save note")}</button>
            </form></details>}
        </li>)}</ul> : <p>{t("لا توجد قيود بانتظار المراجعة.", "No journals are awaiting review.")}</p>}
        <p>{t("تعليق المكتب يوثّق المتابعة. الاعتماد والترحيل إجراءات منفصلة حسب الصلاحية.", "Office comments track review. Approval and posting are separate authorized actions.")}</p>
      </section>
      <section className="trial-card"><h2>{t("ملاحظات Guardian", "Guardian findings")}</h2>
        {selected.findings.length ? <ul>{selected.findings.map(item => <li key={item.rule + (item.id ?? item.reference)}>
          {item.id ? <Link href={`/company/${selected.companyId}/accounting/commercial?lang=${lang}&document=${item.id}`}>{item.reference}</Link> : item.reference} · {commercialRuleLabel(item.rule, t)}</li>)}</ul>
          : <p>{t("لا توجد ملاحظات تجارية في التقرير الحالي.", "No commercial findings in the current report.")}</p>}
      </section>
      <section className="trial-card"><h2>{t("سجل مراجعات المكتب", "Office review history")}</h2>
        {selected.history.length ? <ol className="trial-list">{selected.history.map(item => <li key={item.id}><div><strong>{item.reference} · {item.by}</strong><small>{item.note}</small></div>
          <time dateTime={item.at}><bdi>{item.at.slice(0, 10)}</bdi></time></li>)}</ol> : <p>{t("لم تسجل ملاحظات بعد.", "No review notes yet.")}</p>}
      </section>
    </>}
  </section>;
}
