import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";

export default function NotFound() {
  return (
    <AuthShell title="الصفحة غير موجودة" subtitle="راجع عنوان الصفحة، أو ارجع إلى الصفحة الرئيسية للعثور على ما تحتاجه.">
      <Link className="btn-primary" href="/">الصفحة الرئيسية</Link>
    </AuthShell>
  );
}
