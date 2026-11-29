import { getSessionUser } from "@/lib/auth";
import { PremiumLanding } from "@/components/landing/premium-v2/premium-landing";

export async function LandingPage() {
  const signedIn = Boolean(await getSessionUser());
  return <PremiumLanding signedIn={signedIn} />;
}
