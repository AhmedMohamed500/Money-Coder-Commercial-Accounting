import type { Metadata } from "next";
import { LightPremiumLanding } from "@/components/landing/light-v3/landing";

export const metadata: Metadata = {
  title: { absolute: "Money Coder | معاينة العميل" },
  description: "جولة تفاعلية في Money Coder وتقاريره المالية باستخدام بيانات افتراضية.",
  robots: { index: false, follow: false },
};

export default function PreviewLandingPage() {
  return <LightPremiumLanding signedIn={false} preview />;
}
