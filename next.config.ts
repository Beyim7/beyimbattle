import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const nextConfig: NextConfig = {
  // Keep metadata in the initial head for crawlers, including link previews.
  // This option replaces the Next.js default, so retain its non-bot UA names too.
  htmlLimitedBots: /bot|spider|crawler|[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|yandex|sogou|tumblr|vkShare|quora link preview|ia_archiver|BingPreview|facebookexternalhit|facebookcatalog|WhatsApp|SkypeUriPreview|Yeti|googleweblight|ChatGPT-User|Claude-User|Perplexity-User/i,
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
