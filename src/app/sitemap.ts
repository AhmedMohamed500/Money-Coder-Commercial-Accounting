import type { MetadataRoute } from "next";
import { publicSiteUrl } from "@/components/landing/site-metadata";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${publicSiteUrl}/` }];
}
