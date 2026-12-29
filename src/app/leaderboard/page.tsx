import { Suspense } from "react";
import { SingleStandingsPanel } from "@/components/single-matches/standings";
import { Breadcrumbs } from "@/components/site-schema";
import { listingMetadata } from "@/lib/site-metadata";
import { navigationRead } from "@/lib/navigation-read";
import { FilterForm, FilterPanel } from "@/components/ui/filter-panel";
import { failed } from "@/lib/query-status";
import Link from "@/components/ui/app-link";
import { createClient } from "@/lib/supabase/server";
import { formatCoins, PrizeTable } from "@/components/prize-table";
import { allRows } from "@/lib/pages";
import { Button, buttonVariants } from "@/components/ui/button";

export async function generateMetadata({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return listingMetadata("/leaderboard", await searchParams);
}

export const dynamic = "force-dynamic";

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tournament?: string; q?: string; season?: string; board?: string; mode?: string; match?: string; page?: string }>;
}) {
  const params = await searchParams;
  const single = params.board === "single";
  const tournamentFilter = typeof params.tournament === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(params.tournament) ? params.tournament : "";
  const search = typeof params.q === "string" ? params.q.trim().replace(/^@/, "").slice(0, 100) : "";
  const seasonFilter = typeof params.season === "string" ? params.season : "";

  return (
    <main className="competition-screen mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <Breadcrumbs path="/leaderboard" />
      <nav aria-label="Leaderboard navigation" className="mb-7 grid grid-cols-2 gap-1 rounded-lg border border-arena-border bg-arena-surface p-1 sm:inline-grid">
        {["Tournament Leaderboard","Single Match Leaderboard"].map((label,i)=>(
          <Link key={label} href={i ? "/leaderboard?board=single" : "/leaderboard"}
            aria-current={single===Boolean(i) ? "page":undefined}
            className="grid min-h-11 place-items-center rounded px-3 py-2 text-center text-sm font-bold text-arena-muted hover:text-brand aria-[current=page]:bg-brand aria-[current=page]:text-arena-bg">{label}</Link>
        ))}
      </nav>
      {single ? <Suspense key={JSON.stringify(params)} fallback={<p role="status">Loading Single Match results…</p>}>
        <SingleStandingsPanel search={search} match={params.match} mode={params.mode} page={params.page} />
      </Suspense> : <>
      <div className="mb-8">
        <p className="arena-kicker">Top 100 / Confirmed prizes</p>
        <h1 className="mt-2 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
          PUBG Mobile Prize Leaderboard
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-arena-muted">
          Each tournament with a confirmed prize counts as one win. Higher earnings rank first,
          then more tournaments won, then username. Manual Coins do not count.
        </p>
      </div>

      <Suspense
        key={JSON.stringify([tournamentFilter, search, seasonFilter])}
        fallback={<p role="status" className="min-h-80 py-12 text-center text-arena-muted">Loading standings&hellip;</p>}
      >
        <Standings {...{ tournamentFilter, search, seasonFilter }} />
      </Suspense>
      </>}
    </main>
  );
}

async function Standings({ tournamentFilter, search, seasonFilter }: {
  tournamentFilter: string;
  search: string;
  seasonFilter: string;
}) {
  const supabase = await createClient();

  const [{ data: tournaments, error: filterError }, { data: board, error: rankingError }] = await Promise.all([
    allRows((from, to) => navigationRead(signal => supabase
      .from("tournaments")
      .select("id, title, season", { count: "exact" })
      .neq("status", "draft")
      .order("tournament_starts_at", { ascending: false }).order("id").range(from, to).abortSignal(signal))),
    navigationRead(signal => supabase.rpc("prize_leaderboard", {
      p_tournament: tournamentFilter || undefined,
      p_season: seasonFilter || undefined,
      p_search: search || undefined,
    }).abortSignal(signal)),
  ]);

  if (failed("leaderboard filters", filterError)) throw new Error("Filters unavailable");
  const seasons = Array.from(
    new Set((tournaments ?? []).map((t) => t.season).filter(Boolean))
  );

  return (
    <>
      <FilterForm
        action="/leaderboard"
        key={JSON.stringify([tournamentFilter, search, seasonFilter])}
        className="competition-filters arena-panel mb-8 grid gap-3 rounded p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <input type="search" name="q" aria-label="Search by username" maxLength={100}
          defaultValue={search} placeholder="Search any username"
          className="min-h-11 min-w-0 rounded border border-arena-border bg-arena-bg px-3 text-sm focus:border-brand" />
        <FilterPanel active={[tournamentFilter,seasonFilter].filter(Boolean).length}>
          <select
            name="tournament"
            defaultValue={tournamentFilter}
            aria-label="Filter by tournament"
            className="min-h-10 min-w-0 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text focus:border-brand focus:outline-none"
          >
            <option value="">All Tournaments</option>
            {(tournaments ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>

          <select
            name="season"
            defaultValue={seasonFilter}
            aria-label="Filter by season"
            className="min-h-10 min-w-0 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text focus:border-brand focus:outline-none"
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

      {failed("leaderboard", rankingError) || !board ? (
        <p role="alert">Rankings are temporarily unavailable. Please try again later.</p>
      ) : (
        <>
          {board.mine && (
            <section aria-label="Your standing" className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 rounded border border-brand/40 bg-brand/5 p-4">
              <h2 className="font-bold text-brand">Your rank {board.mine.rank ? "#" + board.mine.rank : "(unranked)"}</h2>
              <span className="break-all">@{board.mine.username}</span>
              <strong className="sm:ml-auto">{formatCoins(board.mine.coins)}</strong>
            </section>
          )}
          {search && <p className="mb-4 break-words text-sm text-arena-muted">Results for @{search}. Ranks reflect the full standings for these filters.</p>}
          {board.entries.length ? <PrizeTable entries={board.entries} /> : (
            <p className="arena-panel rounded p-8 text-center text-arena-muted">
              {search ? "No matches. Try the full username or reset the filters." : "No confirmed prizes for this selection yet."}
            </p>
          )}
        </>
      )}
    </>
  );
}
