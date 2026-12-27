import { Breadcrumbs } from "@/components/site-schema";
import { listingMetadata } from "@/lib/site-metadata";
import { Suspense } from "react";
import { navigationRead } from "@/lib/navigation-read";
import { FilterForm, FilterPanel } from "@/components/ui/filter-panel";
import { TournamentCard } from "@/components/tournaments/tournament-card";
import { ListingRefresh } from "@/components/tournaments/listing-refresh";
import { redirect } from "next/navigation";
import { failed } from "@/lib/query-status";
import { nextListingChange, publicTournamentQuery } from "@/lib/home-tournaments";
import Link from "@/components/ui/app-link";
import { createClient } from "@/lib/supabase/server";
import { PUBG_MAPS } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";

export async function generateMetadata({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return listingMetadata("/tournaments", await searchParams);
}

export const dynamic = "force-dynamic";

export default async function TournamentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    mode?: string;
    status?: string;
    map?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;
  const first = (value?: string | string[]) => Array.isArray(value) ? value[0] : value;
  const q = (first(params.q) ?? "").trim();
  const mode = first(params.mode) ?? "";
  const status = first(params.status) ?? "";
  const mapFilter = first(params.map) ?? "";
  const requested = Number(first(params.page));
  const page = Number.isSafeInteger(requested * 12) && Number.isInteger(requested) && requested > 0 ? requested : 1;

  return (
    <main className="competition-screen mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <Breadcrumbs path="/tournaments" page={q || mode || status || mapFilter ? 1 : page} />
      <div className="mb-8">
        <p className="arena-kicker">Competition calendar</p>
        <h1 className="mt-2 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
          PUBG Mobile Tournaments
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-arena-muted">
          Choose Solo, Duo or Squad and check when registration closes in your device’s time zone.
          See the <Link href="/rules" className="text-brand hover:underline">tournament rules</Link> and <Link href="/about#player-questions" className="text-brand hover:underline">registration FAQ</Link>.
        </p>
      </div>

      {/* Filters */}
      <FilterForm
        action="/tournaments"
        key={JSON.stringify([q, mode, status, mapFilter])}
        className="competition-filters arena-panel mb-6 grid gap-3 rounded p-4 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1.25fr_1fr_auto]"
      >
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Find a tournament"
          aria-label="Search tournaments"
          className="min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text placeholder:text-arena-muted focus:border-brand focus:outline-none"
        />

        <FilterPanel active={[mode,status,mapFilter].filter(Boolean).length}>
          <select
            name="mode"
            defaultValue={mode}
            aria-label="Filter by mode"
            className="min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text focus:border-brand focus:outline-none"
          >
            <option value="">All formats</option>
            <option value="solo">Solo</option>
            <option value="duo">Duo</option>
            <option value="squad">Squad</option>
          </select>

          <select
            name="status"
            defaultValue={status}
            aria-label="Filter by status"
            className="min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text focus:border-brand focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="registration_open">Registration Open</option>
            <option value="published">Upcoming</option>
            <option value="ongoing">Live</option>
            <option value="registration_closed">Registration Closed</option>
          </select>

          <select
            name="map"
            defaultValue={mapFilter}
            aria-label="Filter by map"
            className="min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text focus:border-brand focus:outline-none"
          >
            <option value="">All Maps</option>
            {PUBG_MAPS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </FilterPanel>

        <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
          <Button type="submit" variant="primary" className="flex-1">
            Apply
          </Button>
          <Link href="/tournaments" className={buttonVariants({ variant: "secondary" })}>
              Reset
            </Link>
        </div>
      </FilterForm>

      {/* Commit the URL and filter controls independently of the streamed listing. */}
      <Suspense
        key={JSON.stringify([q, mode, status, mapFilter, page])}
        fallback={<p role="status" className="py-12 text-center text-arena-muted">Loading tournaments&hellip;</p>}
      >
        <TournamentResults {...{ q, mode, status, mapFilter, page }} />
      </Suspense>
    </main>
  );
}

async function TournamentResults({ q, mode, status, mapFilter, page }: {
  q: string;
  mode: string;
  status: string;
  mapFilter: string;
  page: number;
}) {
  const pageSize = 12;

  const supabase = await createClient();
  const now = new Date().toISOString();
  let query = publicTournamentQuery(supabase, now, status);

  if (q) {
    query = query.ilike("title", `%${q}%`);
  }
  if (mode && ["solo", "duo", "squad"].includes(mode)) {
    query = query.eq("tournament_type", mode);
  }
  if (mapFilter) {
    query = query.eq("map_name", mapFilter);
  }

  const from = (page - 1) * pageSize;
  const { data: tournaments, error, count } = await navigationRead(signal => query
    .order("is_featured", { ascending: false })
    .order("tournament_starts_at", { ascending: true })
    .order("id")
    .range(from, from + pageSize - 1).abortSignal(signal));

  if (page > 1 && (error?.code === "PGRST103" || (!error && !tournaments?.length))) {
    redirect("/tournaments?" + new URLSearchParams({ q, mode, status, map: mapFilter }));
  }
  if (failed("tournament list", error)) throw new Error("Tournament list unavailable");
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));
  function pageLink(number: number) {
    const params = new URLSearchParams();
    if (number > 1) params.set("page", String(number));
    for (const [key, value] of Object.entries({ q, mode, status, map: mapFilter })) {
      if (value) params.set(key, value);
    }
    return params.size ? "/tournaments?" + params.toString() : "/tournaments";
  }

  return (
    <>
      <ListingRefresh rendered={Date.parse(now)} at={nextListingChange(tournaments ?? [], Date.parse(now))} />
      {!tournaments || tournaments.length === 0 ? (
        <div className="arena-panel rounded p-12 text-center">
          <h2 className="font-display text-2xl font-bold uppercase text-arena-text">
            {q || mode || status || mapFilter ? "No matching tournaments" : "No upcoming or live tournaments"}
          </h2>
          <p className="mt-2 text-sm text-arena-muted">
            {q || mode || status || mapFilter ? (
              <Link href="/tournaments" className="font-bold text-brand underline underline-offset-4">Clear all filters</Link>
            ) : "Check back for newly published lobbies."}
          </p>
        </div>
      ) : (
        <>
          <h2 className="mb-4 font-mono text-xs font-bold uppercase tracking-wider text-arena-muted">
            {count} {count === 1 ? "tournament" : "tournaments"} &middot; Featured first
          </h2>
          <div className="event-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {tournaments.map(t => <TournamentCard key={t.id} event={t} now={Date.parse(now)} />)}
          </div>

          {totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-3">
              {page > 1 && (
                <Link href={pageLink(page - 1)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                    Previous
                  </Link>
              )}
              <span className="font-mono text-xs text-arena-muted">
                Page {page} of {totalPages}
              </span>
              {page < totalPages && (
                <Link href={pageLink(page + 1)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                    Next
                  </Link>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
