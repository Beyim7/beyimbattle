import { allRows } from "@/lib/pages";
import { failed } from "@/lib/query-status";
import { createClient } from "@/lib/supabase/server";
import { MatchesAdminClient } from "@/components/admin/matches-admin-client";

export const metadata = {
  title: "Admin Matches & Results",
};

export const dynamic = "force-dynamic";

export default async function AdminMatchesPage({searchParams}: {searchParams:Promise<{tournament?:string}>}) {
  const {tournament} = await searchParams;
  const supabase = await createClient();

  const [{ data: tournaments, error: tournamentsError }, { data: matches, error: matchesError }, { data: confirmedRegs, error: confirmedRegsError }, { data: existingResults, error: existingResultsError }] =
    await Promise.all([
      supabase
        .from("tournaments")
        .select("id, title, map_name, status")
        .order("created_at", { ascending: false }),
      allRows((from,to) => supabase
        .from("matches")
        .select("*, tournaments(title)", {count:"exact"})
        .order("scheduled_at", { ascending: false })
        .order("id").range(from,to)),
      supabase
        .from("tournament_registrations")
        .select("id, tournament_id, user_id, team_id, teams(name)")
        .eq("registration_status", "confirmed"),
      supabase
        .from("match_results")
        .select("match_id, registration_id, placement, kills, total_points, is_verified"),
    ]);
  if (failed("matches read", tournamentsError || matchesError || confirmedRegsError || existingResultsError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  const userIds = Array.from(new Set((confirmedRegs ?? []).map((r) => r.user_id)));
  const { data: profiles, error: profilesError } =
    userIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, username, pubg_player_name")
          .in("id", userIds)
      : { data: [], error: null };
  if (failed("matches read", profilesError)) {
    throw new Error("Could not load this section. Please retry.");
  }
  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));

  const regsByTournament: Record<
    string,
    { registrationId: string; label: string }[]
  > = {};
  for (const r of confirmedRegs ?? []) {
    const tm = r.teams as unknown as { name: string } | null;
    const p = profileMap.get(r.user_id);
    regsByTournament[r.tournament_id] ??= [];
    regsByTournament[r.tournament_id].push({
      registrationId: r.id,
      label: tm
        ? `${tm.name} (@${p?.username ?? "captain"})`
        : p?.pubg_player_name || `@${p?.username ?? r.user_id.slice(0, 6)}`,
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Match &amp; Results Management
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Schedule matches, set time-gated Room ID/Password credentials, assign lobby slots, and publish verified scores.
        </p>
      </div>

      <MatchesAdminClient key={tournament} initialTournament={tournament}
        tournaments={tournaments ?? []}
        matches={(matches ?? []).map((m) => ({
          ...m,
          tournamentTitle:
            (m.tournaments as unknown as { title: string } | null)?.title ??
            "Tournament",
        }))}
        regsByTournament={regsByTournament}
        existingResults={existingResults ?? []}
      />
    </div>
  );
}
