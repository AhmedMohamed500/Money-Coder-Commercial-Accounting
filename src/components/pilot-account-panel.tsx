"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import "./pilot-workspace.css";

export function PilotAccountPanel({ displayName, email }: { displayName: string; email: string }) {
  const router = useRouter();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState({ error: false, text: "" });
  async function submit(event: FormEvent<HTMLFormElement>, action: "company" | "profile") {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/pilot/account", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, ...Object.fromEntries(new FormData(event.currentTarget)) }) });
      const data = await response.json();
      if (!response.ok) throw new Error("Save failed");
      if (action === "company" && data.id) { router.push("/company/" + data.id); return; }
      setResult({ error: false, text: "تم تحديث الملف الشخصي." });
      router.refresh();
    } catch { setResult({ error: true, text: "تعذر الحفظ. راجع البيانات أو أعد تسجيل الدخول." }); }
    finally { pending.current = false; setBusy(false); }
  }
  return <section className="pilot mt-6" aria-label="الحساب والشركات">
    <div className="pilot-card"><h2>إضافة شركة</h2>
      <form className="pilot-fields" onSubmit={event => void submit(event, "company")}>
        <label>الاسم القانوني<input name="legalName" required minLength={2} maxLength={180} /></label>
        <label>الاسم التجاري<input name="tradeName" maxLength={180} /></label><button disabled={busy}>إنشاء الشركة</button>
      </form>
    </div>
    <details className="pilot-card"><summary>الملف الشخصي</summary>
      <p dir="ltr">{email}</p><form className="pilot-fields" onSubmit={event => void submit(event, "profile")}>
        <label>اسم العرض<input name="displayName" required minLength={2} maxLength={100} defaultValue={displayName} /></label>
        <button disabled={busy}>حفظ الملف الشخصي</button>
      </form>
    </details>
    {result.text && <p className="pilot-notice" data-error={result.error} role={result.error ? "alert" : "status"}>{result.text}</p>}
  </section>;
}
