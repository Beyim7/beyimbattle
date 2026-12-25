import { SiteIdentity } from "@/components/site-schema";
import { pageMetadata } from "@/lib/site-metadata";
import { navigationRead } from "@/lib/navigation-read";
import { Suspense } from "react";
import { TournamentCard } from "@/components/tournaments/tournament-card";
import { ListingRefresh } from "@/components/tournaments/listing-refresh";
import { getViewerContext } from "@/lib/auth";
import { LocalTime } from "@/components/ui/local-time";
import { nextListingChange, homeSchedule, homeTournaments } from "@/lib/home-tournaments";
import { failed } from "@/lib/query-status";
import Link from "@/components/ui/app-link";
import Image from "next/image";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Crosshair,
  ShieldCheck,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatPkr } from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

export const metadata = pageMetadata("/");

export const dynamic = "force-dynamic";

// Commit the hero and navigation independently of the live feed. Only the
// current request shares the tournament query between the spotlight and cards.
export default async function HomePage() {
  const supabase = await createClient();

  const now = new Date().toISOString();
  const tournaments = homeTournaments(supabase, now).catch(() => null);

  return (
    <main className="arena-home">
      <SiteIdentity />
      <Suspense fallback={null}><Announcement /></Suspense>
      {/* CINEMATIC HERO */}
      <section className="home-hero relative isolate overflow-hidden border-b border-arena-border bg-arena-bg">
        <div className="arena-hero-art">
          <Image src="/images/hero-arena.jpg" alt="A squad watches players parachute onto the battlefield." fill priority sizes="100vw" className="object-cover" />
        </div>
        <div className="hero-content relative mx-auto flex max-w-7xl flex-col justify-between gap-8 px-4 py-10 sm:px-6 sm:py-16 lg:flex-row lg:items-end lg:px-8 lg:py-20">
          <div>
            <p className="arena-kicker">Pakistan &nbsp;/&nbsp; PUBG Mobile</p>
            <h1 className="arena-headline mt-6 font-display font-black uppercase">
              <span className="sr-only">BEYIM BATTLE ZONE PUBG Mobile tournaments: </span>Drop in.<br /><span className="text-brand">Rise up.</span>
            </h1>
            <p className="mt-5 max-w-sm text-base leading-relaxed text-arena-text sm:text-lg">
              Find PUBG Mobile tournaments in Pakistan. Compare Solo, Duo and Squad events by map, entry fee and start time.
            </p>
            <div className="hero-actions mt-7 flex flex-wrap gap-3">
              <Link href="/tournaments" className={buttonVariants({variant:"primary",size:"lg",className:"max-sm:w-full"})}>
                Find a tournament <ArrowRight className="size-4" />
              </Link>
              <Suspense fallback={<span className="h-12 w-44 max-sm:w-full" />}>
                <AccountAction />
              </Suspense>
            </div>
            <div className="hero-resources mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-arena-text/85">
              <Link href="/rules" className="inline-flex items-center gap-1.5 hover:text-brand">
                <CheckCircle2 className="size-4 text-brand" /> Event rules
              </Link>
              <Link href="/leaderboard" className="inline-flex items-center gap-1.5 hover:text-brand">
                <Trophy className="size-4 text-brand" /> Verified results
              </Link>
              <Link href="/coins" className="inline-flex items-center gap-1.5 hover:text-brand">
                <Wallet className="size-4 text-brand" /> Easypaisa &amp; JazzCash
              </Link>
            </div>
          </div>
          <Suspense fallback={null}>
            <Spotlight request={tournaments} />
          </Suspense>
        </div>
      </section>

      <nav aria-label="Browse formats" className="format-rail md:hidden">
        {["solo", "duo", "squad"].map((mode,i) => (
          <Link key={mode} href={"/tournaments?mode="+mode}>
            <span aria-hidden>{Array.from({length:[1,2,4][i]},(_,n)=><i key={n} />)}</span>
            {mode}
          </Link>
        ))}
      </nav>

      <Suspense fallback={<div className="min-h-screen px-4 py-10 text-center text-sm text-arena-muted" role="status">Loading live events...</div>}>
        <HomeFeed supabase={supabase} now={now} tournamentsRequest={tournaments} />
      </Suspense>
    </main>
  );
}

async function AccountAction() {
  const viewer = await getViewerContext();
  return (
    <Link href={viewer.user ? "/dashboard/tournaments" : "/register"} className={buttonVariants({variant:"secondary",size:"lg",className:"max-sm:w-full"})}>
      {viewer.user ? "My tournaments" : "Join the Zone"} <ArrowUpRight className="size-4" />
    </Link>
  );
}

async function Announcement() {
  const db = await createClient();
  const { data, error } = await navigationRead(signal => db.from("platform_settings")
    .select("featured_announcement").eq("id", true).abortSignal(signal).maybeSingle());
  if (failed("announcement", error) || !data?.featured_announcement) return null;
  return (
    <div className="border-b border-brand/30 bg-brand/10 px-4 py-2 text-center text-xs font-semibold text-brand">
      {data.featured_announcement}
    </div>
  );
}

type Listing = Promise<Awaited<ReturnType<typeof homeTournaments>> | null>;

async function Spotlight({ request }: { request: Listing }) {
  const upcoming = (await request)?.data ?? [];
  const spotlight = upcoming.find(t => t.status === "ongoing") ?? upcoming.reduce<typeof upcoming[number] | undefined>(
    (first, t) => !first || Date.parse(t.tournament_starts_at) < Date.parse(first.tournament_starts_at) ? t : first, undefined
  );
  if (!spotlight) return null;
  return (
    <Link href={"/tournaments/"+spotlight.slug}
      className="spotlight group flex min-w-0 items-center justify-between gap-4 border border-white/20 border-l-2 border-l-brand bg-arena-bg/85 p-4 backdrop-blur-sm transition-colors hover:border-brand sm:max-w-sm lg:w-80">
      <div className="min-w-0">
        <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-brand">
          {spotlight.status === "ongoing" ? "Live now" : "Next up"} &middot; {spotlight.tournament_type}
        </p>
        <p className="mt-1 truncate font-display text-xl font-bold uppercase">{spotlight.title}</p>
        <p className="text-xs text-arena-text/80">
          {spotlight.status === "ongoing" ? "Started " : "Starts "}<LocalTime value={spotlight.tournament_starts_at} />
        </p>
      </div>
      <ArrowUpRight className="size-6 shrink-0 text-brand transition-transform group-hover:-translate-y-1" />
    </Link>
  );
}

async function HomeFeed({ supabase, now, tournamentsRequest }: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  now: string;
  tournamentsRequest: Listing;
}) {
  const [
    active,
    schedule,
    { data: topLeaderboard, error: topLeaderboardError },
    { count: playerCount, error: playerCountError },
    { data: teams, error: teamCountError },
    { count: completedMatchesCount, error: completedMatchesCountError },
  ] = await Promise.all([
    tournamentsRequest,
    homeSchedule(supabase, now).catch(() => null),
    navigationRead(signal => supabase
      .from("leaderboard_entries")
      .select("id,display_name,mode,kills,total_points,tournaments!inner(slug)")
      .neq("tournaments.status", "draft")
      .order("total_points", { ascending: false })
      .order("wins", { ascending: false })
      .order("kills", { ascending: false })
      .order("id")
      .limit(6).abortSignal(signal)),
    navigationRead(signal => supabase
      .from("public_profiles")
      .select("id", { count: "exact", head: true }).abortSignal(signal)),
    navigationRead(signal => supabase.from("public_team_count").select("team_count").abortSignal(signal).single()),
    navigationRead(signal => supabase
      .from("public_match_schedule")
      .select("id", { count: "exact", head: true })
      .eq("status", "completed").abortSignal(signal)),
  ]);

  failed("players", playerCountError);
  failed("team count", teamCountError);
  failed("completed matches", completedMatchesCountError);
  const tournamentsError = active ? null : { code: "unavailable" };
  const upcomingMatchesError = active && schedule ? null : { code: "unavailable" };
  const tournaments = active?.data ?? [];
  const eligible = new Set(tournaments.map(t => t.id));
  const upcomingMatches = schedule?.data.filter(m => eligible.has(m.tournament_id)).slice(0, 6);
  const liveTournaments = tournaments.filter(t => t.status === "ongoing").slice(0, 12);
  const upcoming = tournaments.filter(t => t.status !== "ongoing");
  const featuredTournaments = upcoming.slice(0, 3);
  const rendered = Date.parse(now);
  const totalPrizePool = active?.data.reduce(
    (sum, t) => sum + Number(t.prize_pool ?? 0),
    0
  );

  return (
    <>
      <ListingRefresh rendered={rendered} at={nextListingChange(tournaments, rendered)} />
      {/* TOURNAMENT STATISTICS BAR */}
      <section className="arena-stats border-b border-arena-border bg-arena-surface">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-y divide-arena-border sm:grid-cols-4 sm:divide-y-0">
          <div className="min-w-0 px-4 py-4 sm:px-6 sm:py-5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-arena-muted">
              Active Prize Pools
            </p>
            <p className="mt-1 break-words font-display text-xl font-black sm:text-2xl lg:text-3xl text-brand">
              {totalPrizePool == null ? "Unavailable" : formatPkr(totalPrizePool)}
            </p>
          </div>
          <div className="min-w-0 px-4 py-4 sm:px-6 sm:py-5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-arena-muted">
              Registered Players
            </p>
            <p className="mt-1 break-words font-display text-xl font-black sm:text-2xl lg:text-3xl text-arena-text">
              {playerCount ?? "Unavailable"}
            </p>
          </div>
          <div className="min-w-0 px-4 py-4 sm:px-6 sm:py-5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-arena-muted">
              Competing Squads
            </p>
            <p className="mt-1 break-words font-display text-xl font-black sm:text-2xl lg:text-3xl text-arena-text">
              {teams?.team_count ?? "Unavailable"}
            </p>
          </div>
          <div className="min-w-0 px-4 py-4 sm:px-6 sm:py-5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-arena-muted">
              Completed Matches
            </p>
            <p className="mt-1 break-words font-display text-xl font-black sm:text-2xl lg:text-3xl text-arena-text">
              {completedMatchesCount ?? "Unavailable"}
            </p>
          </div>
        </div>
      </section>

      {/* LIVE TOURNAMENTS (IF ANY) */}
      {liveTournaments.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-14 sm:px-6 lg:px-8">
          <div className="mb-6 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
                ● Live Action
              </p>
              <h2 className="mt-1 break-words font-display text-3xl font-black uppercase tracking-tight">
                Live Tournaments
              </h2>
            </div>
            <Link
              href="/tournaments?status=ongoing"
              className="text-xs font-bold uppercase tracking-wider text-brand hover:underline"
            >
              View all live →
            </Link>
          </div>

          <div className="event-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {liveTournaments.map(t => <TournamentCard key={t.id} event={t} now={rendered} />)}
          </div>
        </section>
      )}

      {/* FEATURED TOURNAMENTS */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
              ● Tournament calendar
            </p>
            <h2 className="mt-1 break-words font-display text-3xl font-black uppercase tracking-tight sm:text-4xl">
              Upcoming Tournaments
            </h2>
          </div>
          <Link
            href="/tournaments"
            className="text-xs font-bold uppercase tracking-wider text-brand hover:underline"
          >
            Browse all tournaments →
          </Link>
        </div>

        {failed("tournaments", tournamentsError) ? <p role="alert">Tournaments are temporarily unavailable.</p> : featuredTournaments.length === 0 ? (
          <div className="arena-panel rounded p-8 text-center">
            <p className="text-sm text-arena-muted">
              No upcoming tournaments right now. Check back soon or create your squad in the dashboard.
            </p>
          </div>
        ) : (
          <div className="event-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {featuredTournaments.map(t => <TournamentCard key={t.id} event={t} now={rendered} />)}
          </div>
        )}
      </section>

      {/* UPCOMING MATCHES & LEADERBOARD PREVIEW */}
      <section className="border-y border-arena-border bg-arena-surface/50 py-14">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          {/* Upcoming Matches */}
          <div>
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
                  ● Match Schedule
                </p>
                <h2 className="mt-1 font-display text-2xl font-black uppercase tracking-tight">
                  Upcoming Matches
                </h2>
              </div>
              <Link
                href="/tournaments"
                className="text-xs font-bold uppercase tracking-wider text-brand hover:underline"
              >
                Lobbies →
              </Link>
            </div>

            {failed("schedule", upcomingMatchesError) ? <p role="alert">Match schedule unavailable. Please try again later.</p> : !upcomingMatches || upcomingMatches.length === 0 ? (
              <div className="arena-panel rounded p-6 text-sm text-arena-muted">
                Scheduled matches will appear here once lobby times are published.
              </div>
            ) : (
              <div className="space-y-3">
                {upcomingMatches.map((m) => {
                  const tour = { slug: m.tournament_slug, title: m.tournament_title };
                  return (
                    <Link
                      key={m.id}
                      href={tour ? `/tournaments/${tour.slug}` : "/tournaments"}
                      className="arena-panel-interactive flex items-center justify-between gap-4 rounded p-4"
                    >
                      <div>
                        <p className="font-mono text-[11px] uppercase text-brand">
                          {tour?.title ?? "Tournament"} · Match #{m.match_number}
                        </p>
                        <p className="mt-0.5 font-bold text-arena-text">
                          {m.title} ({m.map_name})
                        </p>
                        <p className="mt-0.5 text-xs text-arena-muted">
                          <LocalTime value={m.scheduled_at} />
                        </p>
                      </div>
                      <Badge tone={statusToTone(m.status)}>{m.status}</Badge>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* Leaderboard Preview */}
          <div>
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
                  ● Top Performers
                </p>
                <h2 className="mt-1 font-display text-2xl font-black uppercase tracking-tight">
                  Leaderboard Preview
                </h2>
              </div>
              <Link
                href="/leaderboard"
                className="text-xs font-bold uppercase tracking-wider text-brand hover:underline"
              >
                Full rankings →
              </Link>
            </div>

            {failed("rankings", topLeaderboardError) ? <p role="alert">Rankings temporarily unavailable.</p> : !topLeaderboard || topLeaderboard.length === 0 ? (
              <div className="arena-panel rounded p-6 text-sm text-arena-muted">
                Verified match points and top squads will appear here after the first lobby finishes.
              </div>
            ) : (
              <div className="arena-panel overflow-x-auto rounded">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-arena-border text-[11px] uppercase tracking-wider text-arena-muted">
                    <tr>
                      <th scope="col" className="px-4 py-3">#</th>
                      <th scope="col" className="px-4 py-3">Competitor</th>
                      <th scope="col" className="px-4 py-3">Mode</th>
                      <th scope="col" className="px-4 py-3 text-right">Kills</th>
                      <th scope="col" className="px-4 py-3 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-arena-border">
                    {topLeaderboard.map((row, idx) => (
                      <tr key={row.id} className="hover:bg-arena-elevated/60">
                        <td className="px-4 py-3 font-mono font-bold text-brand">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 font-semibold text-arena-text">
                          {row.display_name}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs uppercase text-arena-muted">
                          {row.mode}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          {row.kills}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-brand">
                          {row.total_points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
            ● Getting started
          </p>
          <h2 className="mt-1 break-words font-display text-3xl font-black uppercase tracking-tight sm:text-4xl">
            How BEYIM BATTLE ZONE Works
          </h2>
        </div>

        <div className="steps-rail grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: ShieldCheck,
              step: "01",
              title: "Link Your PUBG UID",
              desc: "Add your PUBG Mobile character ID to your profile. Enter Solo yourself or have your captain register a Duo or Squad.",
            },
            {
              icon: Wallet,
              step: "02",
              title: "Fund paid entries",
              desc: "Free tournaments need no deposit. For paid entries, use Easypaisa or JazzCash and submit your receipt for review. 1 Coin equals 1 PKR.",
            },
            {
              icon: Users,
              step: "03",
              title: "Check Your Entry",
              desc: "Choose a lobby slot before registration closes. Once confirmed, open My Tournaments in Player Hub for your match details at release.",
            },
            {
              icon: Trophy,
              step: "04",
              title: "Follow the Standings",
              desc: "Check your placement and elimination points after results are verified. Read the tournament rules for prize eligibility.",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="arena-panel rounded p-5">
                <div className="flex items-center justify-between">
                  <Icon className="h-5 w-5 text-brand" />
                  <span className="font-mono text-xs font-bold text-arena-muted">
                    STEP {item.step}
                  </span>
                </div>
                <h3 className="mt-4 font-display text-xl font-bold uppercase text-arena-text">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm text-arena-muted">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* FINAL CALL TO ACTION */}
      <section className="border-t border-arena-border bg-arena-surface">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-14 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div>
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.25em] text-brand">
              <Crosshair className="h-4 w-4" /> Ready for Drop
            </p>
            <h2 className="mt-2 font-display text-3xl font-black uppercase tracking-tight sm:text-4xl">
              Ready for Your First Match?
            </h2>
            <p className="mt-1 text-sm text-arena-muted">
              Read the <Link href="/about#player-questions" className="text-brand hover:underline">player FAQ</Link> for help with team entry, lobby slots and room access.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/tournaments" className={buttonVariants({ variant: "primary", size: "lg" })}>
                Browse Lobbies
              </Link>
            <Link href="/rules" className={buttonVariants({ variant: "secondary", size: "lg" })}>
                Read Rules
              </Link>
          </div>
        </div>
      </section>
    </>
  );
}
