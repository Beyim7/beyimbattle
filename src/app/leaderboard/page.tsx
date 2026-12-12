import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "Leaderboard",
};

export const dynamic = "force-dynamic";

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tournament?: string; mode?: string; season?: string }>;
}) {
  const params = await searchParams;
  const tournamentFilter = params.tournament ?? "";
  const modeFilter = params.mode ?? "";
  const seasonFilter = params.season ?? "";

  const supabase = await createClient();

  const [{ data: tournaments }, { data: entries }] = await Promise.all([
    supabase
      .from("tournaments")
      .select("id, title, slug, season, tournament_type")
      .neq("status", "draft")
      .order("tournament_starts_at", { ascending: false }),
    (() => {
      let q = supabase
        .from("leaderboard_entries")
        .select(
          "*, tournaments(title, slug), public_profiles:user_id(username, pubg_player_name), teams:team_id(name)"
        )
        .order("total_points", { ascending: false })
        .order("wins", { ascending: false })
        .order("kills", { ascending: false });

      if (tournamentFilter) q = q.eq("tournament_id", tournamentFilter);
      if (modeFilter && ["solo", "duo", "squad"].includes(modeFilter)) {
        q = q.eq("mode", modeFilter);
      }
      if (seasonFilter) q = q.eq("season", seasonFilter);
      return q.limit(100);
    })(),
  ]);

  const seasons = Array.from(
    new Set((tournaments ?? []).map((t) => t.season).filter(Boolean))
  );

  return (
    <main className="public-page mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
          ● Verified Standings
        </p>
        <h1 className="mt-2 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
          Official Leaderboard
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-arena-muted">
          Rankings calculated automatically from verified PUBG Mobile match placements and eliminations.
        </p>
      </div>

      <form
        method="get"
        className="arena-panel mb-8 grid gap-3 rounded p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <select
          name="tournament"
          defaultValue={tournamentFilter}
          aria-label="Filter by tournament"
          className="min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text focus:border-brand focus:outline-none"
        >
          <option value="">All Tournaments</option>
          {(tournaments ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>

        <select
          name="mode"
          defaultValue={modeFilter}
          aria-label="Filter by mode"
          className="min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text focus:border-brand focus:outline-none"
        >
          <option value="">All Modes (Solo/Duo/Squad)</option>
          <option value="solo">Solo</option>
          <option value="duo">Duo</option>
          <option value="squad">Squad</option>
        </select>

        <select
          name="season"
          defaultValue={seasonFilter}
          aria-label="Filter by season"
          className="min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text focus:border-brand focus:outline-none"
        >
          <option value="">All Seasons</option>
          {seasons.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <Button type="submit" variant="primary" className="flex-1">
            Filter
          </Button>
          <Link href="/leaderboard">
            <Button type="button" variant="secondary">
              Reset
            </Button>
          </Link>
        </div>
      </form>

      {!entries || entries.length === 0 ? (
        <div className="arena-panel rounded p-12 text-center">
          <h2 className="font-display text-2xl font-bold uppercase">
            No verified standings yet
          </h2>
          <p className="mt-2 text-sm text-arena-muted">
            Standings appear here as soon as tournament marshals publish verified match results.
          </p>
        </div>
      ) : (
        <>
        <div className="leaderboard-table arena-panel hidden overflow-x-auto rounded lg:block">
          <table className="min-w-[980px] w-full text-left text-sm">
            <caption className="sr-only">Verified PUBG Mobile tournament leaderboard</caption>
            <thead className="border-b border-arena-border text-[11px] uppercase tracking-wider text-arena-muted">
              <tr>
                <th scope="col" className="px-4 py-3">Rank</th>
                <th scope="col" className="px-4 py-3">Player / Team</th>
                <th scope="col" className="px-4 py-3">Tournament</th>
                <th scope="col" className="px-4 py-3">Mode</th>
                <th scope="col" className="px-4 py-3 text-right">Matches</th>
                <th scope="col" className="px-4 py-3 text-right">Wins</th>
                <th scope="col" className="px-4 py-3 text-right">Kills</th>
                <th scope="col" className="px-4 py-3 text-right">Place Pts</th>
                <th scope="col" className="px-4 py-3 text-right">Total Pts</th>
                <th scope="col" className="px-4 py-3">Achievements</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-arena-border">
              {entries.map((row, idx) => {
                const tour = row.tournaments as unknown as {
                  title: string;
                  slug: string;
                } | null;
                const achievements = Array.isArray(row.achievements)
                  ? (row.achievements as string[])
                  : [];
                return (
                  <tr key={row.id} className="hover:bg-arena-elevated/50">
                    <td className="px-4 py-3 font-mono font-black text-brand">
                      #{idx + 1}
                    </td>
                    <td className="px-4 py-3 font-bold text-arena-text">
                      {row.display_name}
                    </td>
                    <td className="px-4 py-3 text-xs text-arena-muted">
                      {tour ? (
                        <Link
                          href={`/tournaments/${tour.slug}`}
                          className="hover:text-brand hover:underline"
                        >
                          {tour.title}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs uppercase text-arena-muted">
                      {row.mode} · {row.season}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {row.matches_played}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {row.wins}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {row.kills}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {row.placement_points}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-black text-brand">
                      {row.total_points}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {achievements.length === 0 ? (
                          <span className="text-xs text-arena-muted">—</span>
                        ) : (
                          achievements.map((a, i) => (
                            <Badge key={i} tone="brand">
                              {String(a)}
                            </Badge>
                          ))
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="space-y-3 lg:hidden">
          {entries.map((row, idx) => {
            const tour = row.tournaments as unknown as { title: string; slug: string } | null;
            const achievements = Array.isArray(row.achievements)
              ? (row.achievements as string[])
              : [];
            return (
              <article key={`mobile-${row.id}`} className="arena-panel p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-arena-subtle">Rank #{idx + 1}</p>
                    <h2 className="mt-1 truncate font-semibold text-arena-text">{row.display_name}</h2>
                    <p className="mt-1 text-xs text-arena-muted">
                      {row.mode.toUpperCase()} · {row.season}
                    </p>
                  </div>
                  <p className="shrink-0 text-right font-mono text-lg font-semibold text-brand">
                    {row.total_points}<span className="ml-1 text-xs font-normal text-arena-muted">pts</span>
                  </p>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-arena-border pt-3 text-sm">
                  <p><span className="text-arena-muted">Tournament</span><br />{tour ? <Link className="text-arena-text hover:text-brand" href={`/tournaments/${tour.slug}`}>{tour.title}</Link> : "—"}</p>
                  <p><span className="text-arena-muted">Matches / wins</span><br /><span className="font-mono">{row.matches_played} / {row.wins}</span></p>
                  <p><span className="text-arena-muted">Kills</span><br /><span className="font-mono">{row.kills}</span></p>
                  <p><span className="text-arena-muted">Placement points</span><br /><span className="font-mono">{row.placement_points}</span></p>
                </div>
                {achievements.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {achievements.map((item, i) => <Badge key={i} tone="brand">{String(item)}</Badge>)}
                  </div>
                )}
              </article>
            );
          })}
        </div>
        </>
      )}
    </main>
  );
}
