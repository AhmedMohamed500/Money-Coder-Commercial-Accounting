import { getSessionUser } from "@/lib/auth";
import { LightPremiumLanding } from "@/components/landing/light-v3/landing";

export async function LandingPage() {
  const signedIn = Boolean(await getSessionUser());
  return <LightPremiumLanding signedIn={signedIn} />;
}
