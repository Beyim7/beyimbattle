import type { MetadataRoute } from "next";
import { origin } from "@/lib/site-metadata";

export default function robots(): MetadataRoute.Robots {
  // Keep HTML crawlable so crawlers can read noindex. Access stays server-enforced.
  return {
    rules: [
      { userAgent: ["*", "Googlebot", "Bingbot", "OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"],
        allow: "/", disallow: ["/api/", "/auth/"] },
      { userAgent: ["GPTBot", "ClaudeBot"], disallow: "/" },
    ],
    sitemap: origin + "/sitemap.xml",
  };
}
