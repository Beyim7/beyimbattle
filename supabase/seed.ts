/**
 * BEYIM BATTLE ZONE - Idempotent Database Seed Script
 *
 * Usage (requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local or env):
 *   npm run db:seed
 *
 * This script never deletes existing data. It only seeds initial sample tournaments
 * and matches if the tournaments table is currently empty.
 */
import { createClient } from "@supabase/supabase-js";
import * as fs from "node:fs";
import * as path from "node:path";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    console.error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY. Add SUPABASE_SECRET_KEY to .env.local locally before running seed."
    );
    process.exit(1);
  }

  const supabase = createClient(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { count } = await supabase
    .from("tournaments")
    .select("id", { count: "exact", head: true });

  if ((count ?? 0) > 0) {
    console.log(`Tournaments already present (${count}). Skipping seed.`);
    return;
  }

  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("id")
    .limit(1)
    .maybeSingle();

  if (!existingProfile) {
    console.log(
      "No user profiles exist yet. Register at least one user first, then run db:seed."
    );
    return;
  }

  const now = Date.now();
  const hours = (h: number) => new Date(now + h * 3600_000).toISOString();

  const sampleTournaments = [
    {
      title: "Islamabad Squad Showdown S1",
      slug: "islamabad-squad-showdown-s1",
      description:
        "Flagship 64-player Erangel squad tournament for Pakistani PUBG Mobile rosters. Verified scoring and PKR prize payouts.",
      tournament_type: "squad",
      entry_fee: 0,
      prize_pool: 25000,
      total_slots: 64,
      map_name: "Erangel",
      match_type: "TPP",
      registration_opens_at: hours(-1),
      registration_closes_at: hours(48),
      tournament_starts_at: hours(50),
      status: "registration_open",
      registration_status: "open",
      is_featured: true,
      season: "Season 1",
      prize_distribution: [
        { rank: "1st Place", amount: 15000 },
        { rank: "2nd Place", amount: 7000 },
        { rank: "3rd Place", amount: 3000 },
      ],
      rules:
        "Mobile devices only. All 4 squad members must have verified PUBG Mobile UIDs.",
      created_by: existingProfile.id,
    },
    {
      title: "Karachi Solo Rush Cup",
      slug: "karachi-solo-rush-cup",
      description:
        "High-intensity solo classic lobby on Miramar. Prove individual gunskill and zone rotation mastery.",
      tournament_type: "solo",
      entry_fee: 200,
      prize_pool: 12000,
      total_slots: 64,
      map_name: "Miramar",
      match_type: "TPP",
      registration_opens_at: hours(-1),
      registration_closes_at: hours(72),
      tournament_starts_at: hours(74),
      status: "registration_open",
      registration_status: "open",
      is_featured: true,
      season: "Season 1",
      prize_distribution: [
        { rank: "1st Place", amount: 7000 },
        { rank: "2nd Place", amount: 3500 },
        { rank: "3rd Place", amount: 1500 },
      ],
      rules: "No teaming in solo lobbies. Screen recording required for top 3.",
      created_by: existingProfile.id,
    },
  ];

  const { data: inserted, error } = await supabase
    .from("tournaments")
    .insert(sampleTournaments)
    .select("id, title, map_name, tournament_starts_at");

  if (error) {
    console.error("Failed to seed tournaments:", error.message);
    process.exit(1);
  }

  for (const t of inserted ?? []) {
    const startMs = new Date(t.tournament_starts_at).getTime();
    await supabase.from("matches").insert({
      tournament_id: t.id,
      match_number: 1,
      title: "Match 1 - Opening Drop",
      map_name: t.map_name,
      scheduled_at: t.tournament_starts_at,
      credentials_release_at: new Date(startMs - 15 * 60_000).toISOString(),
      status: "scheduled",
    });
  }

  console.log(`Seeded ${inserted?.length ?? 0} sample tournaments and matches.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
