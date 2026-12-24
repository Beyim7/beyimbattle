import { Suspense } from "react";
import { Breadcrumbs } from "@/components/site-schema";
import { pageMetadata } from "@/lib/site-metadata";
import { navigationRead } from "@/lib/navigation-read";
import { FilterForm, FilterPanel } from "@/components/ui/filter-panel";
import { failed } from "@/lib/query-status";
import Link from "@/components/ui/app-link";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";

export async function generateMetadata({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return pageMetadata("/leaderboard", Object.keys(await searchParams).length > 0);
}

export const dynamic = "force-dynamic";

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tournament?: string; mode?: string; season?: string }>;
}) {
  const params = await searchParams;
  const tournamentFilter = typeof params.tournament === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(params.tournament) ? params.tournament : "";
  const modeFilter = typeof params.mode === "string" ? params.mode : "";
  const seasonFilter = typeof params.season === "string" ? params.season : "";

  return (
    <main className="competition-screen mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <Breadcrumbs path="/leaderboard" />
      <div className="mb-8">
        <p className="arena-kicker">Verified standings</p>
        <h1 className="mt-2 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
          Official Leaderboard
        </h1>
        <p className="mt-2 hidden max-w-2xl text-sm md:block text-arena-muted">
          Filter by tournament, season or format to compare verified results. Total points decide the order. If points are tied, more wins rank higher, then more eliminations. See the <Link className="text-brand hover:underline" href="/rules">scoring rules</Link>.
        </p>
      </div>

      <Suspense
        key={JSON.stringify([tournamentFilter, modeFilter, seasonFilter])}
        fallback={<p role="status" className="min-h-80 py-12 text-center text-arena-muted">Loading standings&hellip;</p>}
      >
        <Standings {...{ tournamentFilter, modeFilter, seasonFilter }} />
      </Suspense>
    </main>
  );
}

async function Standings({ tournamentFilter, modeFilter, seasonFilter }: {
  tournamentFilter: string;
  modeFilter: string;
  seasonFilter: string;
}) {
  const supabase = await createClient();

  const [{ data: tournaments, error: filterError }, { data: entries, error: rankingError }] = await Promise.all([
    navigationRead(signal => supabase
      .from("tournaments")
      .select("id, title, slug, season, tournament_type")
      .neq("status", "draft")
      .order("tournament_starts_at", { ascending: false }).abortSignal(signal)),
    navigationRead(signal => {
      let q = supabase
        .from("leaderboard_entries")
        .select(
          "id,display_name,mode,season,matches_played,wins,kills,placement_points,total_points,achievements,tournaments!inner(title,slug)"
        )
        .neq("tournaments.status", "draft")
        .order("total_points", { ascending: false })
        .order("wins", { ascending: false })
        .order("kills", { ascending: false })
        .order("id");

      if (tournamentFilter) q = q.eq("tournament_id", tournamentFilter);
      if (modeFilter && ["solo", "duo", "squad"].includes(modeFilter)) {
        q = q.eq("mode", modeFilter);
      }
      if (seasonFilter) q = q.eq("season", seasonFilter);
      return q.limit(100).abortSignal(signal);
    }),
  ]);

  if (failed("leaderboard filters", filterError)) throw new Error("Filters unavailable");
  const seasons = Array.from(
    new Set((tournaments ?? []).map((t) => t.season).filter(Boolean))
  );

  return (
    <>
      <FilterForm
        action="/leaderboard"
        key={JSON.stringify([tournamentFilter,modeFilter,seasonFilter])}
        className="competition-filters arena-panel mb-8 grid gap-3 rounded p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <FilterPanel active={[tournamentFilter,modeFilter,seasonFilter].filter(Boolean).length}>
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
            <option value="">All modes</option>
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
        </FilterPanel>

        <div className="flex gap-2">
          <Button type="submit" variant="primary" className="flex-1">
            Filter
          </Button>
          <Link href="/leaderboard" className={buttonVariants({ variant: "secondary" })}>
              Reset
            </Link>
        </div>
      </FilterForm>

      {failed("leaderboard", rankingError) ? <p role="alert">Rankings are temporarily unavailable. Please try again later.</p> : !entries || entries.length === 0 ? (
        <div className="arena-panel rounded p-12 text-center">
          <h2 className="font-display text-2xl font-bold uppercase">
            No verified standings yet
          </h2>
          <p className="mt-2 text-sm text-arena-muted">
            Standings appear here as soon as tournament marshals publish verified match results.
          </p>
        </div>
      ) : (
        <div className="rankings arena-panel overflow-x-auto rounded">
          <table className="w-full text-left text-sm">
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
                    <td data-label="Played" className="px-4 py-3 text-right font-mono">
                      {row.matches_played}
                    </td>
                    <td data-label="Wins" className="px-4 py-3 text-right font-mono">
                      {row.wins}
                    </td>
                    <td data-label="Kills" className="px-4 py-3 text-right font-mono">
                      {row.kills}
                    </td>
                    <td data-label="Place pts" className="px-4 py-3 text-right font-mono">
                      {row.placement_points}
                    </td>
                    <td data-label="Points" className="px-4 py-3 text-right font-mono font-black text-brand">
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
      )}
    </>
  );
}
