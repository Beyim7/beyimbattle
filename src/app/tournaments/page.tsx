import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import {
  formatDatePkt,
  formatPkr,
  getTournamentStatusLabel,
  PUBG_MAPS,
} from "@/lib/utils";
import { getPublicStorageUrl } from "@/lib/storage";
import { Badge, statusToTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "Tournaments",
};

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
  const q = (params.q ?? "").trim();
  const mode = params.mode ?? "";
  const status = params.status ?? "";
  const mapFilter = params.map ?? "";
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const pageSize = 12;

  const supabase = await createClient();
  let query = supabase
    .from("tournaments")
    .select("*", { count: "exact" })
    .neq("status", "draft");

  if (q) {
    query = query.ilike("title", `%${q}%`);
  }
  if (mode && ["solo", "duo", "squad"].includes(mode)) {
    query = query.eq("tournament_type", mode);
  }
  if (
    status &&
    [
      "published",
      "registration_open",
      "registration_closed",
      "ongoing",
      "completed",
      "cancelled",
    ].includes(status)
  ) {
    query = query.eq("status", status);
  }
  if (mapFilter) {
    query = query.eq("map_name", mapFilter);
  }

  const from = (page - 1) * pageSize;
  const { data: tournaments, count } = await query
    .order("is_featured", { ascending: false })
    .order("tournament_starts_at", { ascending: true })
    .range(from, from + pageSize - 1);

  const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));

  return (
    <main className="public-page mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
          ● Active Competition Circuit
        </p>
        <h1 className="mt-2 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
          PUBG Mobile Tournaments
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-arena-muted">
          Filter upcoming and live Solo, Duo, and Squad tournaments across Erangel, Miramar, Sanhok, and Livik.
        </p>
      </div>

      {/* Filters */}
      <form
        method="get"
        className="arena-panel mb-8 grid gap-3 rounded p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search tournament name..."
          aria-label="Search tournaments"
          className="min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text placeholder:text-arena-muted/60 focus:border-brand focus:outline-none"
        />

        <select
          name="mode"
          defaultValue={mode}
          aria-label="Filter by mode"
          className="min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text focus:border-brand focus:outline-none"
        >
          <option value="">All Formats (Solo/Duo/Squad)</option>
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
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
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

        <div className="flex gap-2">
          <Button type="submit" variant="primary" className="flex-1">
            Apply
          </Button>
          <Link href="/tournaments">
            <Button type="button" variant="secondary">
              Reset
            </Button>
          </Link>
        </div>
      </form>

      {!tournaments || tournaments.length === 0 ? (
        <div className="arena-panel rounded p-12 text-center">
          <h2 className="font-display text-2xl font-bold uppercase text-arena-text">
            No matching tournaments
          </h2>
          <p className="mt-2 text-sm text-arena-muted">
            Adjust your filters or check back later for newly published lobbies.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {tournaments.map((t) => {
              const banner = getPublicStorageUrl("tournament-banners", t.banner_url);
              const slotsLeft = Math.max(0, t.total_slots - t.registered_slots);
              return (
                <article
                  key={t.id}
                  className="arena-panel-interactive flex flex-col overflow-hidden rounded"
                >
                  {banner ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={banner}
                      alt={t.title}
                      className="aspect-video w-full border-b border-arena-border object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[16/7] items-end border-b border-arena-border bg-gradient-to-br from-brand/15 via-arena-surface to-arena-bg p-4">
                      <span className="font-mono text-xs font-bold uppercase tracking-widest text-brand">
                        {t.season} · {t.map_name}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold uppercase text-brand">
                          {t.tournament_type} · {t.map_name} · {t.match_type}
                        </span>
                        <Badge tone={statusToTone(t.status)}>
                          {getTournamentStatusLabel(t.status)}
                        </Badge>
                      </div>

                      <h2 className="mt-2.5 font-display text-2xl font-bold uppercase text-arena-text">
                        {t.title}
                      </h2>

                      <p className="mt-1 text-xs text-arena-muted">
                        Starts {formatDatePkt(t.tournament_starts_at)}
                      </p>

                      <div className="mt-4 grid grid-cols-3 gap-2 border-y border-arena-border py-3 text-xs">
                        <div>
                          <span className="block text-arena-muted">Entry</span>
                          <span className="font-mono font-bold text-arena-text">
                            {Number(t.entry_fee) === 0
                              ? "FREE"
                              : formatPkr(t.entry_fee)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-arena-muted">Prize Pool</span>
                          <span className="font-mono font-bold text-brand">
                            {formatPkr(t.prize_pool)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-arena-muted">Slots Left</span>
                          <span className="font-mono font-bold text-arena-text">
                            {slotsLeft}/{t.total_slots}
                          </span>
                        </div>
                      </div>
                    </div>

                    <Link href={`/tournaments/${t.slug}`} className="mt-5 block">
                      <Button variant="primary" className="w-full">
                        View Tournament Details
                      </Button>
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-3">
              {page > 1 && (
                <Link
                  href={`/tournaments?page=${page - 1}&q=${encodeURIComponent(q)}&mode=${mode}&status=${status}&map=${mapFilter}`}
                >
                  <Button variant="secondary" size="sm">
                    Previous
                  </Button>
                </Link>
              )}
              <span className="font-mono text-xs text-arena-muted">
                Page {page} of {totalPages}
              </span>
              {page < totalPages && (
                <Link
                  href={`/tournaments?page=${page + 1}&q=${encodeURIComponent(q)}&mode=${mode}&status=${status}&map=${mapFilter}`}
                >
                  <Button variant="secondary" size="sm">
                    Next
                  </Button>
                </Link>
              )}
            </div>
          )}
        </>
      )}
    </main>
  );
}
