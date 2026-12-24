import { failed } from "@/lib/query-status";
import { createClient } from "@/lib/supabase/server";
import { LeaderboardAdminClient } from "@/components/admin/leaderboard-admin-client";

export const metadata = {
  title: "Admin Leaderboard",
};

export const dynamic = "force-dynamic";

export default async function AdminLeaderboardPage() {
  const supabase = await createClient();
  const [{ data: tournaments, error: tournamentsError }, { data: entries, error: entriesError }] = await Promise.all([
    supabase
      .from("tournaments")
      .select("id, title, season, tournament_type")
      .order("created_at", { ascending: false }),
    supabase
      .from("leaderboard_entries")
      .select("*, tournaments(title)")
      .order("total_points", { ascending: false })
      .limit(100),
  ]);
  if (failed("leaderboard read", tournamentsError || entriesError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Leaderboard Management
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Recalculate tournament standings from verified results and award official tournament achievement badges.
        </p>
      </div>

      <LeaderboardAdminClient
        tournaments={tournaments ?? []}
        entries={(entries ?? []).map((e) => ({
          ...e,
          tournamentTitle:
            (e.tournaments as unknown as { title: string } | null)?.title ??
            "Tournament",
        }))}
      />
    </div>
  );
}
