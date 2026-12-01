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
    images: [{ url: "/landing/light-v3-architecture.webp", width: 2021, height: 778, alt: "واجهة Money Coder المعمارية" }],
  },
};

export default function Home() {
  return <LandingPage />;
}
