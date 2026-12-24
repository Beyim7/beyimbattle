import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
      },
    ],
  },
  async headers() {
    const privateRoutes = ["admin", "dashboard", "api", "auth", "players", "teams", "onboarding",
      "login", "register", "forgot-password", "reset-password"];
    return [
      ...privateRoutes.map(route => ({
        source: "/" + route + "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

// A running dev server must not overwrite the production route manifests during a build.
export default function config(phase: string): NextConfig {
  if (phase !== PHASE_DEVELOPMENT_SERVER) return nextConfig;
  // The floating Next.js development badge otherwise covers the Home tab on phones.
  return { ...nextConfig, distDir: ".next-dev", devIndicators: false };
}
