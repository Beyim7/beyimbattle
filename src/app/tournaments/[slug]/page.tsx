import { Breadcrumbs, JsonLd } from "@/components/site-schema";
import { origin, publicMetadata } from "@/lib/site-metadata";
import Image from "next/image";
import { cache } from "react";
import { viewerWallet } from "@/lib/viewer-wallet";
import { LocalTime } from "@/components/ui/local-time";
import Link from "@/components/ui/app-link";
import { nextListingChange, registrationLabel } from "@/lib/home-tournaments";
import { ListingRefresh } from "@/components/tournaments/listing-refresh";
import { registrationFilter } from "@/lib/my-registrations";
import { failed } from "@/lib/query-status";
import { notFound } from "next/navigation";
import { Calendar, Coins, MapPin, Shield, Trophy, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getViewerContext } from "@/lib/auth";
import { getPublicStorageUrl, isStorageBanner } from "@/lib/storage";
import {
  formatPkr,
  getTournamentStatusLabel,
} from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { JoinTournamentPanel } from "@/components/tournaments/join-tournament-panel";

export const dynamic = "force-dynamic";

// Metadata and the page share this one viewer-scoped read for the current request.
const getTournament = cache(async (slug: string) => {
  const db = await createClient();
  return await db.from("tournaments")
    .select("id,slug,title,description,game,map_name,match_type,status,season,tournament_type,banner_url,registration_status,registration_opens_at,registration_closes_at,tournament_starts_at,entry_fee,prize_pool,prize_distribution,registered_slots,total_slots,rules")
    .eq("slug", slug).maybeSingle();
});

type Tournament = NonNullable<Awaited<ReturnType<typeof getTournament>>["data"]>;

// Mirror publicTournamentQuery: no historical, cancelled or unpublished events.
function isPublicEvent(t: Tournament) {
  const start = Date.parse(t.tournament_starts_at);
  if (!Number.isFinite(start) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.slug)) return false;
  return t.status === "ongoing" ? start <= Date.now()
    : ["published", "registration_open", "registration_closed"].includes(t.status) && start > Date.now();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { data } = await getTournament(slug);

  if (!data || !isPublicEvent(data)) {
    return { title: "Tournament details", robots: { index: false, follow: false } };
  }
  const day = new Date(data.tournament_starts_at).toISOString().slice(0, 10);
  return publicMetadata("/tournaments/" + data.slug,
    data.title + " | " + data.tournament_type.toUpperCase() + " | " + day + " UTC",
    data.title + ": " + data.game + " " + data.tournament_type + " on " + data.map_name +
      ". Review the schedule, entry fee, available slots and tournament rules.");
}

export default async function TournamentDetailsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [supabase, viewer, { data: tournament, error: tournamentError }] = await Promise.all([
    createClient(), getViewerContext(), getTournament(slug),
  ]);

  if (failed("tournament", tournamentError)) throw new Error("Tournament unavailable");
  if (!tournament) {
    notFound();
  }

  const [{ data: participants, error: participantError }, { data: matches, error: scheduleError }, { data: lobbySlots, error: lobbySlotsError }, account] = await Promise.all([
    supabase.rpc("get_tournament_participants", {
      p_tournament_id: tournament.id,
    }),
    supabase
      .from("public_match_schedule")
      .select("*")
      .eq("tournament_id", tournament.id)
      .order("match_number", { ascending: true }),
    supabase.rpc("get_tournament_slot_availability", { p_tournament_id: tournament.id }),
    viewer.user ? registrationContext(viewer.user.id, tournament.id, tournament.tournament_type) : null,
  ]);

  failed("slot availability", lobbySlotsError);
  const { walletBalance, activeOwner, existingReg, eligibleTeams } = account ?? {
    walletBalance: 0, activeOwner: false, existingReg: null, eligibleTeams: [],
  };
  const banner = getPublicStorageUrl("tournament-banners", tournament.banner_url);
  const rendered = Date.now();
  const status = registrationLabel(tournament, rendered);
  const prizeDist = Array.isArray(tournament.prize_distribution)
    ? (tournament.prize_distribution as { rank: string; amount: number }[])
    : [];
  const slotsRemaining = Math.max(
    0,
    tournament.total_slots - tournament.registered_slots
  );

  return (
    <main className="tournament-detail mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {isPublicEvent(tournament) && (
        <>
          <Breadcrumbs path="/tournaments" event={tournament} />
          <JsonLd data={{
            "@type": "SportsEvent",
            name: tournament.title,
            sport: tournament.game,
            startDate: tournament.tournament_starts_at,
            url: origin + "/tournaments/" + tournament.slug,
            eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
          }} />
        </>
      )}
      <ListingRefresh rendered={rendered} at={nextListingChange([tournament], rendered)} />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 text-sm font-bold text-brand">
        <Link href="/tournaments" className="hover:underline">← All tournaments</Link>
        <a href="#registration" className="flex min-h-11 items-center lg:hidden">Go to registration ↓</a>
      </div>
      {/* Banner */}
      <div className="arena-panel overflow-hidden rounded">
        {banner ? (
          <Image
            src={banner}
            priority
            unoptimized={!isStorageBanner(banner)}
            width={1280}
            height={480}
            sizes="(min-width: 1280px) 1280px, 100vw"
            alt={tournament.title + " tournament banner"}
            className="h-auto max-h-80 w-full object-cover"
          />
        ) : (
          <div className="event-cover border-b border-arena-border bg-gradient-to-r from-brand/15 via-arena-surface to-arena-bg px-6 py-10 sm:px-10">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.25em] text-brand">
              {tournament.season} · {tournament.game}
            </p>
          </div>
        )}

        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={statusToTone(status)}>
              {status === "full" ? "Full" : getTournamentStatusLabel(status)}
            </Badge>
            <span className="font-mono text-xs uppercase text-arena-muted">
              {tournament.tournament_type} · {tournament.map_name} ·{" "}
              {tournament.match_type}
            </span>
          </div>

          <h1 className="mt-3 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
            {tournament.title}
          </h1>
          <p className="mt-3 max-w-3xl text-sm text-arena-muted whitespace-pre-line">
            {tournament.description}
          </p>

          <div className="event-facts mt-6 grid grid-cols-2 gap-4 border-t border-arena-border pt-6 sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <span className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-arena-muted">
                <Coins className="h-3.5 w-3.5 text-brand" /> Entry Fee
              </span>
              <span className="mt-1 block font-mono text-base font-bold text-arena-text">
                {Number(tournament.entry_fee) === 0
                  ? "FREE"
                  : formatPkr(tournament.entry_fee)}
              </span>
            </div>
            <div>
              <span className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-arena-muted">
                <Trophy className="h-3.5 w-3.5 text-brand" /> Prize Pool
              </span>
              <span className="mt-1 block font-mono text-base font-bold text-brand">
                {formatPkr(tournament.prize_pool)}
              </span>
            </div>
            <div>
              <span className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-arena-muted">
                <Users className="h-3.5 w-3.5 text-brand" /> Available Slots
              </span>
              <span className="mt-1 block font-mono text-base font-bold text-arena-text">
                {slotsRemaining} / {tournament.total_slots}
              </span>
            </div>
            <div>
              <span className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-arena-muted">
                <MapPin className="h-3.5 w-3.5 text-brand" /> Map &amp; Mode
              </span>
              <span className="mt-1 block font-mono text-sm font-bold text-arena-text">
                {tournament.map_name} ({tournament.match_type})
              </span>
            </div>
            <div>
              <span className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-arena-muted">
                <Calendar className="h-3.5 w-3.5 text-brand" /> Registration Window
              </span>
              <span className="mt-1 block text-xs font-semibold text-arena-text">
                <span className="block">Opens <LocalTime value={tournament.registration_opens_at} /></span>
                <span className="mt-1 block">Closes <LocalTime value={tournament.registration_closes_at} /></span>
              </span>
            </div>
            <div>
              <span className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-arena-muted">
                <Shield className="h-3.5 w-3.5 text-brand" /> Match Start
              </span>
              <span className="mt-1 block text-xs font-semibold text-arena-text">
                <LocalTime value={tournament.tournament_starts_at} />
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="detail-sections mt-8 grid gap-8 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          {/* Prize Distribution */}
          {prizeDist.length > 0 && (
            <section className="arena-panel rounded p-6">
              <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
                Prize Distribution
              </h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {prizeDist.map((item, idx) => (
                  <div
                    key={`${item.rank}-${idx}`}
                    className="rounded border border-arena-border bg-arena-bg p-4"
                  >
                    <p className="text-xs font-bold uppercase text-arena-muted">
                      {item.rank}
                    </p>
                    <p className="mt-1 font-mono text-lg font-bold text-brand">
                      {formatPkr(item.amount)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Rules */}
          <section className="arena-panel rounded p-6">
            <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
              Tournament Rules
            </h2>
            <div className="mt-3 whitespace-pre-line text-sm text-arena-muted">
              {tournament.rules?.trim()
                ? tournament.rules
                : "Standard BEYIM Battle Zone competitive rules apply. No emulators, no hacks, and all players must join the room 10 minutes before start."}
            </div>
          </section>

          {/* Match Schedule */}
          <section className="arena-panel rounded p-6">
            <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
              Lobby Schedule
            </h2>
            {failed("schedule", scheduleError) ? <p role="alert">Schedule temporarily unavailable.</p> : !matches || matches.length === 0 ? (
              <p className="mt-3 text-sm text-arena-muted">
                Match rooms will be scheduled by tournament marshals prior to start time.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {matches.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded border border-arena-border bg-arena-bg p-4"
                  >
                    <div>
                      <p className="font-mono text-xs font-bold uppercase text-brand">
                        Match #{m.match_number} · {m.map_name}
                      </p>
                      <p className="font-semibold text-arena-text">{m.title}</p>
                      <p className="text-xs text-arena-muted">
                        Match: <LocalTime value={m.scheduled_at} /> · Room Release:{" "}
                        <LocalTime value={m.credentials_release_at} />
                      </p>
                    </div>
                    <Badge tone={statusToTone(m.status)}>{m.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Registered Participants */}
          <section className="arena-panel rounded p-6">
            <h2 className="font-display text-2xl font-bold uppercase tracking-tight">
              Registered Participants ({participantError ? "Unavailable" : participants?.length ?? 0})
            </h2>
            {failed("participants", participantError) ? <p role="alert">Participants unavailable.</p> : !participants || participants.length === 0 ? (
              <p className="mt-3 text-sm text-arena-muted">
                No participants have locked a slot yet. Be the first to register!
              </p>
            ) : (
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {participants.map((p, idx) => (
                  <div
                    key={p.registration_id}
                    className="flex items-center justify-between rounded border border-arena-border bg-arena-bg px-4 py-3 text-sm"
                  >
                    <div>
                      <span className="mr-2 font-mono text-xs text-arena-muted">
                        Entry {idx + 1}
                      </span>
                      {p.team_name ? (
                        <span className="font-bold text-arena-text">
                          {p.team_name}
                        </span>
                      ) : (
                        <span className="font-bold text-arena-text">
                          {p.pubg_player_name || p.username}
                        </span>
                      )}
                    </div>
                    <Badge tone={statusToTone(p.registration_status)}>
                      {p.registration_status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Sticky Registration Sidebar */}
        <aside id="registration" tabIndex={-1} className="min-w-0 space-y-6">
          <JoinTournamentPanel
            tournament={{
              id: tournament.id,
              title: tournament.title,
              tournament_type: tournament.tournament_type as "solo" | "duo" | "squad",
              entry_fee: Number(tournament.entry_fee),
              status: tournament.status,
              registration_status: tournament.registration_status,
              registration_opens_at: tournament.registration_opens_at,
              registration_closes_at: tournament.registration_closes_at,
              tournament_starts_at: tournament.tournament_starts_at,
              slotsRemaining,
            }}
            lobbySlots={lobbySlots ?? []}
            lobbySlotsError={lobbySlotsError ? "Lobby slot availability is temporarily unavailable. Refresh before registering." : null}
            isAuthenticated={Boolean(viewer.user)}
            hasPubgUid={Boolean(viewer.profile?.pubg_uid?.trim())}
            walletBalance={walletBalance}
            canManage={activeOwner} existingReg={existingReg}
            eligibleTeams={eligibleTeams}
          />
        </aside>
      </div>
    </main>
  );
}

async function registrationContext(userId: string, id: string, format: string) {
  const supabase = await createClient();
  let eligibleTeams: {
    id: string;
    name: string;
    memberCount: number;
    missingUidCount: number;
  }[] = [];

  const [{ data: wallet, error: walletError }, { data: regs, error: regError }, { data: myTeams, error: teamError }] =
    await Promise.all([
      viewerWallet(userId),
      registrationFilter(supabase, userId).then(filter => supabase
        .from("tournament_registrations")
        .select("id, user_id, registration_status, team_id, paid_amount, slot_number")
        .eq("tournament_id", id)
        .or(filter)
        .in("registration_status", ["pending", "confirmed"])),
      format === "solo" ? { data: [], error: null } : supabase
        .from("teams")
        .select("id, name, leader_id, team_members(user_id)")
        .eq("leader_id", userId),
    ]);

  if (failed("registration context", walletError || regError || teamError)) throw new Error("Registration unavailable");
  const walletBalance = Math.max(
    0,
    (wallet?.balance ?? 0) - (wallet?.reserved_balance ?? 0)
  );

  const activeReg = (regs ?? [])[0] ?? null;
  const activeOwner = activeReg?.user_id === userId;
  const existingReg = activeReg;

  if (myTeams && myTeams.length > 0 && format !== "solo") {
    const memberIds = Array.from(
      new Set(
        myTeams.flatMap((tm) =>
          (tm.team_members as { user_id: string }[]).map((m) => m.user_id)
        )
      )
    );
    const { data: memberProfiles, error: memberError } =
      memberIds.length > 0
        ? await supabase
            .from("public_profiles")
            .select("id, pubg_uid")
            .in("id", memberIds)
        : { data: [], error: null };
    if (failed("team profiles", memberError)) throw new Error("Team profiles unavailable");
    const uidMap = new Map(
      (memberProfiles ?? []).map((p) => [p.id, Boolean(p.pubg_uid?.trim())])
    );

    eligibleTeams = myTeams.map((tm) => {
      const members = tm.team_members as { user_id: string }[];
      const missingUidCount = members.filter(
        (m) => !uidMap.get(m.user_id)
      ).length;
      return {
        id: tm.id,
        name: tm.name,
        memberCount: members.length,
        missingUidCount,
      };
    });
  }
  return { walletBalance, activeOwner, existingReg, eligibleTeams };
}
