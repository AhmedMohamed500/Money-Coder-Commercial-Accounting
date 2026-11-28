import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/landing-page";
import { landingDescription, landingTitle, publicSiteUrl } from "@/components/landing/site-metadata";

export const metadata: Metadata = {
  metadataBase: new URL(publicSiteUrl),
  title: { absolute: landingTitle },
  description: landingDescription,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "ar_EG",
    url: "/",
    siteName: "Money Coder",
    title: landingTitle,
    description: landingDescription,
    images: [{ url: "/landing/financial-twin-hero-devices-v1.png", width: 1774, height: 887, alt: "عرض Money Coder المالي ببيانات افتراضية" }],
  },
};

export default function Home() {
  return <LandingPage />;
}
