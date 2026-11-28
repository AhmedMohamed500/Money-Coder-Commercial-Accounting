import type { NextConfig } from "next";

const demoOnly = process.env.DEMO_ONLY_DEPLOYMENT === "1";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(demoOnly ? { pageExtensions: ["demo.tsx", "demo.ts"], distDir: ".next-demo" } : {}),
  ...(demoOnly ? { typescript: { tsconfigPath: "tsconfig.demo.json" } } : {}),
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }
        ]
      }
    ];
  }
};

export default nextConfig;
