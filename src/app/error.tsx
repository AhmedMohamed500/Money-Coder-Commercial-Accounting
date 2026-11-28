"use client";

import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";

export default function Error({ retry }: { retry: () => void }) {
  return (
    <AuthShell title="تعذّر عرض الصفحة" subtitle="حاول تحميل الصفحة مرة أخرى. إذا استمرت المشكلة، ارجع إلى الصفحة الرئيسية.">
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-primary" onClick={retry}>إعادة المحاولة</button>
        <Link className="btn-secondary" href="/">الصفحة الرئيسية</Link>
      </div>
    </AuthShell>
  );
}
