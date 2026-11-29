import type { NextConfig } from "next";

// Copied into the isolated deployment source. The local and production Next
// servers keep their existing configurations.
const nextConfig: NextConfig = {
  output: "export",
  pageExtensions: ["demo.tsx", "demo.ts"],
  images: { unoptimized: true },
  typescript: { tsconfigPath: "tsconfig.demo.json" },
  poweredByHeader: false,
};

export default nextConfig;
