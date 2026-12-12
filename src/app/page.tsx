import Link from "next/link";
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
import {
  formatDatePkt,
  formatPkr,
  getTournamentStatusLabel,
} from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();

  const [
    { data: tournaments },
    { data: upcomingMatches },
    { data: topLeaderboard },
    { data: platformSettings },
    { count: playerCount },
    { count: teamCount },
    { count: completedMatchesCount },
  ] = await Promise.all([
    supabase
      .from("tournaments")
      .select("*")
      .neq("status", "draft")
      .order("is_featured", { ascending: false })
      .order("tournament_starts_at", { ascending: true })
      .limit(12),
    supabase
      .from("matches")
      .select("*, tournaments(title, slug, tournament_type)")
      .in("status", ["scheduled", "live"])
      .order("scheduled_at", { ascending: true })
      .limit(6),
    supabase
      .from("leaderboard_entries")
      .select("*, tournaments(title, slug)")
      .order("total_points", { ascending: false })
      .order("wins", { ascending: false })
      .limit(6),
    supabase.from("platform_settings").select("*").eq("id", true).maybeSingle(),
    supabase
      .from("public_profiles")
      .select("id", { count: "exact", head: true }),
    supabase.from("teams").select("id", { count: "exact", head: true }),
    supabase
      .from("matches")
      .select("id", { count: "exact", head: true })
      .eq("status", "completed"),
  ]);

  const allTournaments = tournaments ?? [];
  const featuredTournaments = allTournaments
    .filter((t) => t.is_featured || t.status === "registration_open")
    .slice(0, 3);
  const liveTournaments = allTournaments.filter((t) => t.status === "ongoing");
  const completedTournaments = allTournaments
    .filter((t) => t.status === "completed")
    .slice(0, 3);

  const totalPrizePool = allTournaments.reduce(
    (sum, t) => sum + Number(t.prize_pool ?? 0),
    0
  );

  return (
    <main className="public-page homepage">
      {platformSettings?.featured_announcement && (
        <div className="border-b border-brand/30 bg-brand/10 px-4 py-2 text-center text-xs font-semibold text-brand">
          {platformSettings.featured_announcement}
        </div>
      )}

      {/* CINEMATIC HERO */}
      <section className="home-hero relative isolate overflow-hidden border-b border-arena-border bg-arena-bg">
        <div className="absolute inset-0 -z-10">
          <Image
            src="/images/hero-arena.jpg"
            alt=""
            fill
            priority
            className="object-cover object-center opacity-75"
          />
          <div className="home-hero-image-overlay absolute inset-0" />
        </div>

        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8 lg:py-28">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.3em] text-brand">
              <span className="h-2 w-2 rounded-full bg-brand" />
              PAKISTAN · PUBG MOBILE ESPORTS
            </p>

            <h1 className="mt-5 font-display text-6xl font-black uppercase leading-[0.88] tracking-tight text-arena-text sm:text-8xl lg:text-9xl">
              DROP IN.
              <br />
              <span className="text-brand">RISE UP.</span>
            </h1>

            <p className="mt-6 max-w-xl text-lg text-arena-text/90 sm:text-xl">
              Find your lobby. Bring your squad. Earn your place.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3 font-mono text-xs font-bold uppercase tracking-[0.25em] text-arena-muted">
              <span>SOLO · DUO · SQUAD</span>
              <span className="text-brand">•</span>
              <span>ISLAMABAD, PAKISTAN</span>
            </div>

            <div className="home-actions mt-8 flex flex-wrap gap-4">
              <Link href="/tournaments">
                <Button variant="primary" size="lg">
                  Find a Tournament <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/register">
                <Button variant="secondary" size="lg">
                  Join the Zone <ArrowUpRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-arena-muted">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-brand" /> Clear event rules
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-brand" /> Verified match results
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-brand" /> PKR wallet via Easypaisa &amp; JazzCash
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* TOURNAMENT STATISTICS BAR */}
      <section className="border-b border-arena-border bg-arena-surface">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-y divide-arena-border sm:grid-cols-4 sm:divide-y-0">
          <div className="px-6 py-5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-arena-muted">
              Active Prize Pools
            </p>
            <p className="mt-1 font-display text-3xl font-black text-brand">
              {formatPkr(totalPrizePool)}
            </p>
          </div>
          <div className="px-6 py-5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-arena-muted">
              Registered Players
            </p>
            <p className="mt-1 font-display text-3xl font-black text-arena-text">
              {playerCount ?? 0}
            </p>
          </div>
          <div className="px-6 py-5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-arena-muted">
              Competing Squads
            </p>
            <p className="mt-1 font-display text-3xl font-black text-arena-text">
              {teamCount ?? 0}
            </p>
          </div>
          <div className="px-6 py-5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-arena-muted">
              Verified Matches
            </p>
            <p className="mt-1 font-display text-3xl font-black text-arena-text">
              {completedMatchesCount ?? 0}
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
              <h2 className="mt-1 font-display text-3xl font-black uppercase tracking-tight">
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

          <div className="grid gap-5 md:grid-cols-3">
            {liveTournaments.map((t) => (
              <Link
                key={t.id}
                href={`/tournaments/${t.slug}`}
                className="arena-panel-interactive flex flex-col justify-between rounded p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="brand">LIVE</Badge>
                    <span className="font-mono text-xs uppercase text-arena-muted">
                      {t.tournament_type} · {t.map_name}
                    </span>
                  </div>
                  <h3 className="mt-3 font-display text-2xl font-bold uppercase text-arena-text">
                    {t.title}
                  </h3>
                  <p className="mt-1 text-xs text-arena-muted">
                    Started {formatDatePkt(t.tournament_starts_at)}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-arena-border pt-3 font-mono text-xs">
                  <span className="text-brand">{formatPkr(t.prize_pool)} Prize</span>
                  <span className="text-arena-muted">
                    {t.registered_slots}/{t.total_slots} slots
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* FEATURED TOURNAMENTS */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
              ● Open Lobbies
            </p>
            <h2 className="mt-1 font-display text-3xl font-black uppercase tracking-tight sm:text-4xl">
              Featured Tournaments
            </h2>
          </div>
          <Link
            href="/tournaments"
            className="text-xs font-bold uppercase tracking-wider text-brand hover:underline"
          >
            Browse all tournaments →
          </Link>
        </div>

        {featuredTournaments.length === 0 ? (
          <div className="arena-panel rounded p-8 text-center">
            <p className="text-sm text-arena-muted">
              No public tournaments scheduled yet. Check back soon or create your squad in the dashboard.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-3">
            {featuredTournaments.map((t) => (
              <div
                key={t.id}
                className="arena-panel-interactive flex flex-col justify-between rounded p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold uppercase text-brand">
                      {t.tournament_type} · {t.map_name} · {t.match_type}
                    </span>
                    <Badge tone={statusToTone(t.status)}>
                      {getTournamentStatusLabel(t.status)}
                    </Badge>
                  </div>
                  <h3 className="mt-3 font-display text-2xl font-bold uppercase text-arena-text">
                    {t.title}
                  </h3>
                  <p className="mt-1 text-xs text-arena-muted">
                    Starts {formatDatePkt(t.tournament_starts_at)}
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-3 border-y border-arena-border py-3 text-xs">
                    <div>
                      <span className="block text-arena-muted">Entry Fee</span>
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
                  </div>
                  <p className="mt-3 font-mono text-xs text-arena-muted">
                    {t.registered_slots} / {t.total_slots} slots filled
                  </p>
                </div>

                <Link href={`/tournaments/${t.slug}`} className="mt-5 block">
                  <Button variant="primary" className="w-full">
                    View Lobby &amp; Register
                  </Button>
                </Link>
              </div>
            ))}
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

            {!upcomingMatches || upcomingMatches.length === 0 ? (
              <div className="arena-panel rounded p-6 text-sm text-arena-muted">
                Scheduled matches will appear here once lobby times are published.
              </div>
            ) : (
              <div className="space-y-3">
                {upcomingMatches.map((m) => {
                  const tour = m.tournaments as unknown as {
                    title: string;
                    slug: string;
                    tournament_type: string;
                  } | null;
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
                          {formatDatePkt(m.scheduled_at)}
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

            {!topLeaderboard || topLeaderboard.length === 0 ? (
              <div className="arena-panel rounded p-6 text-sm text-arena-muted">
                Verified match points and top squads will appear here after the first lobby finishes.
              </div>
            ) : (
              <>
              <div className="arena-panel hidden overflow-x-auto rounded lg:block">
                <table className="min-w-[560px] w-full text-left text-sm">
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
              <div className="space-y-2 lg:hidden">
                {topLeaderboard.map((row, idx) => (
                  <div key={`mobile-${row.id}`} className="arena-panel flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="text-xs text-arena-subtle">#{idx + 1} · {row.mode.toUpperCase()}</p>
                      <p className="truncate text-sm font-medium text-arena-text">{row.display_name}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-sm font-semibold text-brand">{row.total_points} pts</p>
                      <p className="text-xs text-arena-muted">{row.kills} kills</p>
                    </div>
                  </div>
                ))}
              </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* RECENT TOURNAMENT WINNERS */}
      {completedTournaments.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-14 sm:px-6 lg:px-8">
          <div className="mb-6">
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
              ● Hall of Champions
            </p>
            <h2 className="mt-1 font-display text-3xl font-black uppercase tracking-tight">
              Recent Completed Events
            </h2>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            {completedTournaments.map((t) => (
              <Link
                key={t.id}
                href={`/tournaments/${t.slug}`}
                className="arena-panel-interactive rounded p-5"
              >
                <Badge tone="brand">Completed</Badge>
                <h3 className="mt-3 font-display text-xl font-bold uppercase">
                  {t.title}
                </h3>
                <p className="mt-1 text-xs text-arena-muted">
                  {t.tournament_type.toUpperCase()} · {t.map_name} ·{" "}
                  {formatPkr(t.prize_pool)} Pool
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* HOW IT WORKS */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
            ● Competitive Pipeline
          </p>
          <h2 className="mt-1 font-display text-3xl font-black uppercase tracking-tight sm:text-4xl">
            How BEYIM Works
          </h2>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: ShieldCheck,
              step: "01",
              title: "Verify Your PUBG UID",
              desc: "Create your BEYIM account, link your PUBG Mobile Character ID, and assemble your Duo or Squad roster.",
            },
            {
              icon: Wallet,
              step: "02",
              title: "Load PKR Wallet",
              desc: "Deposit via Easypaisa or JazzCash with receipt verification. 1 Coin equals 1 PKR with an immutable ledger.",
            },
            {
              icon: Users,
              step: "03",
              title: "Enter Lobby & Get Room ID",
              desc: "Register before deadline. Room ID and Password unlock securely inside your dashboard at release time.",
            },
            {
              icon: Trophy,
              step: "04",
              title: "Climb Ranks & Cash Out",
              desc: "Admins verify match kills and placements, update official leaderboards, and credit PKR prizes.",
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
              Lock Your Squad Slot Today
            </h2>
            <p className="mt-1 text-sm text-arena-muted">
              Compete in structured Solo, Duo, and Squad tournaments across Pakistan.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/tournaments">
              <Button variant="primary" size="lg">
                Browse Lobbies
              </Button>
            </Link>
            <Link href="/rules">
              <Button variant="secondary" size="lg">
                Read Rules
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
