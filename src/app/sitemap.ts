import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { homeTournaments } from "@/lib/home-tournaments";
import type { Database } from "@/types/database";

export const dynamic = "force-dynamic";

const origin = "https://beyimbattle.vercel.app";
const publicPaths = [
  "/", "/tournaments", "/leaderboard", "/rules", "/halal", "/coins",
  "/about", "/contact", "/privacy", "/terms",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Always use anonymous visibility, even when an administrator requests the sitemap.
  const db = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
  const { data } = await homeTournaments(db, new Date().toISOString());
  const urls = new Set(publicPaths.map(path => origin + path));
  for (const { slug } of data) {
    if (slug && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
      urls.add(origin + "/tournaments/" + slug);
    }
  }
  return Array.from(urls, url => ({ url }));
}
