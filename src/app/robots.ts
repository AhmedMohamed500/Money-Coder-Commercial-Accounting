import type { MetadataRoute } from "next";
import { publicSiteUrl } from "@/components/landing/site-metadata";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/auth/", "/dashboard", "/company/", "/office/", "/demo"] },
    sitemap: `${publicSiteUrl}/sitemap.xml`,
  };
}
