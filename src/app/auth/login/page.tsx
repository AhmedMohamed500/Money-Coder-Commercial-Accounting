import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";
import { loginDestination } from "@/lib/login-destination";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const destination = loginDestination((await searchParams).next);
  return <AuthShell title="مرحبًا بعودتك" subtitle="ادخل إلى الكيانات المصرح لك بها فقط."><AuthForm mode="login" destination={destination} /></AuthShell>;
}
