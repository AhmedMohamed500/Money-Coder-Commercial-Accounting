"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import "./pilot-workspace.css";

function TeamForm({ url, method, name, children, payload }: {
  url: string; method: "POST" | "PATCH"; name: string; children: React.ReactNode; payload: (values: FormData) => object;
}) {
  const router = useRouter();
  const pending = useRef(false);
  const [state, setState] = useState<"idle" | "pending" | "saved" | "error">("idle");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setState("pending");
    try {
      const response = await fetch(url, { method, headers: { "content-type": "application/json" },
        body: JSON.stringify(payload(new FormData(event.currentTarget))) });
      if (!response.ok) throw new Error("Save failed");
      setState("saved");
      router.refresh();
    } catch { setState("error"); }
    finally { pending.current = false; }
  }
  return <form className="pilot-fields" onSubmit={event => void submit(event)}>{children}
    <button disabled={state === "pending"}>{name}</button>
    {state === "saved" && <p role="status">تم الحفظ.</p>}{state === "error" && <p role="alert">تعذر الحفظ. راجع صلاحياتك وحالة الطلب.</p>}
  </form>;
}

export function PilotCompanyTeam({ organizationId, engagements, invite }: {
  organizationId: string; engagements: Array<{ id: string; name: string; review: boolean; view: boolean }>; invite: boolean;
}) {
  return <section className="pilot mt-6"><section className="pilot-card"><h2>المحاسبون وتفويض المكاتب</h2>
    {invite && <TeamForm url={`/api/organizations/${organizationId}/invitations`} method="POST" name="دعوة عضو للشركة" payload={values => Object.fromEntries(values)}>
      <label>بريد المدعو<input type="email" name="email" required /></label>
      <label>الدور<select name="role"><option value="COMPANY_ACCOUNTANT">محاسب شركة</option><option value="REVIEWER">مراجع</option><option value="COMPANY_MANAGER">مدير مالي</option></select></label>
    </TeamForm>}
    {engagements.map(engagement => <div className="pilot-card" key={engagement.id}>
      <h3>{engagement.name}</h3>
      <TeamForm url={`/api/engagements/${engagement.id}`} method="PATCH" name="حفظ نطاق محاسبة المكتب" payload={values => ({
        action: "PILOT_SCOPE", permissions: values.get("scope") === "review" ? ["accounting:view", "accounting:review"]
          : values.get("scope") === "view" ? ["accounting:view"] : [],
      })}>
        <label>نطاق المحاسبة<select name="scope" defaultValue={engagement.review ? "review" : engagement.view ? "view" : "off"}>
          <option value="off">بدون وصول محاسبي</option><option value="view">عرض فقط</option><option value="review">عرض ومراجعة</option>
        </select></label>
      </TeamForm>
    </div>)}
  </section></section>;
}

export function PilotOfficeTeam({ clients, staff, assigned }: {
  clients: Array<{ id: string; name: string; review: boolean }>;
  staff: Array<{ id: string; displayName: string }>; assigned: Array<{ id: string; name: string }>;
}) {
  return <section className="pilot mt-6"><section className="pilot-card"><h2>ملفات المحاسبة المعيّنة</h2>
    {assigned.length ? <ul className="pilot-list">{assigned.map(company => <li key={company.id}>
      <a href={`/company/${company.id}/accounting`}>{company.name}</a></li>)}</ul> : <p>لا توجد شركات معيّنة لك بصلاحية محاسبية.</p>}
    {staff.length > 0 && clients.map(client => <div className="pilot-card" key={client.id}><h3>{client.name}</h3>
      <TeamForm url={`/api/engagements/${client.id}/staff`} method="POST" name="تعيين صلاحيات المحاسبة" payload={values => ({
        mode: "ADD_ACCOUNTING", membershipId: values.get("pilotMembership"), permissions: values.get("scope") === "review"
          ? ["accounting:view", "accounting:review"] : ["accounting:view"],
      })}>
        <label>المراجع<select name="pilotMembership" required>{staff.map(member => <option key={member.id} value={member.id}>{member.displayName}</option>)}</select></label>
        <label>النطاق<select name="scope"><option value="view">عرض فقط</option>{client.review && <option value="review">عرض ومراجعة</option>}</select></label>
      </TeamForm>
    </div>)}
  </section></section>;
}
