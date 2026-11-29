import type { Metadata } from "next";
import { PremiumLanding } from "@/components/landing/premium-v2/premium-landing";

export const metadata: Metadata = {
  title: { absolute: "Money Coder | معاينة العميل" },
  description: "جولة تفاعلية في Money Coder وتقاريره المالية باستخدام بيانات افتراضية.",
  robots: { index: false, follow: false },
};

export default function PreviewLandingPage() {
  return <PremiumLanding signedIn={false} preview />;
}
