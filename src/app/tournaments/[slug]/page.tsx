import { notFound } from "next/navigation";
import { Calendar, Coins, MapPin, Shield, Trophy, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getViewerContext } from "@/lib/auth";
import { getPublicStorageUrl } from "@/lib/storage";
import {
  formatDatePkt,
  formatPkr,
  getTournamentStatusLabel,
} from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { JoinTournamentPanel } from "@/components/tournaments/join-tournament-panel";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("tournaments")
    .select("title")
    .eq("slug", slug)
    .maybeSingle();

  return {
    title: data?.title ?? "Tournament Details",
  };
}

export default async function TournamentDetailsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();
  const viewer = await getViewerContext();

  const { data: tournament } = await supabase
    .from("tournaments")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (!tournament) {
    notFound();
  }

  const [{ data: participants }, { data: matches }, { data: lobbySlots, error: lobbySlotsError }] = await Promise.all([
    supabase.rpc("get_tournament_participants", {
      p_tournament_id: tournament.id,
    }),
    supabase
      .from("matches")
      .select("*")
      .eq("tournament_id", tournament.id)
      .order("match_number", { ascending: true }),
    supabase.rpc("get_tournament_slot_availability", { p_tournament_id: tournament.id }),
  ]);

  let walletBalance = 0;
  let existingReg: {
    id: string;
    registration_status: string;
    team_id: string | null;
    paid_amount: number;
    slot_number: number | null;
  } | null = null;
  let eligibleTeams: {
    id: string;
    name: string;
    memberCount: number;
    missingUidCount: number;
  }[] = [];

  if (viewer.user) {
    const [{ data: wallet }, { data: regs }, { data: myTeams }] =
      await Promise.all([
        supabase
          .from("wallets")
          .select("balance, reserved_balance")
          .eq("user_id", viewer.user.id)
          .maybeSingle(),
        supabase
          .from("tournament_registrations")
          .select("id, registration_status, team_id, paid_amount, slot_number")
          .eq("tournament_id", tournament.id)
          .in("registration_status", ["pending", "confirmed"]),
        supabase
          .from("teams")
          .select("id, name, leader_id, team_members(user_id)")
          .eq("leader_id", viewer.user.id),
      ]);

    walletBalance = Math.max(
      0,
      (wallet?.balance ?? 0) - (wallet?.reserved_balance ?? 0)
    );

    const activeReg = (regs ?? [])[0] ?? null;
    existingReg = activeReg;

    if (myTeams && myTeams.length > 0 && tournament.tournament_type !== "solo") {
      const memberIds = Array.from(
        new Set(
          myTeams.flatMap((tm) =>
            (tm.team_members as { user_id: string }[]).map((m) => m.user_id)
          )
        )
      );
      const { data: memberProfiles } =
        memberIds.length > 0
          ? await supabase
              .from("public_profiles")
              .select("id, pubg_uid")
              .in("id", memberIds)
          : { data: [] };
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
  }

  const banner = getPublicStorageUrl("tournament-banners", tournament.banner_url);
  const prizeDist = Array.isArray(tournament.prize_distribution)
    ? (tournament.prize_distribution as { rank: string; amount: number }[])
    : [];
  const slotsRemaining = Math.max(
    0,
    tournament.total_slots - tournament.registered_slots
  );

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Banner */}
      <div className="arena-panel overflow-hidden rounded">
        {banner ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={banner}
            alt={tournament.title}
            className="max-h-80 w-full object-cover"
          />
        ) : (
          <div className="border-b border-arena-border bg-gradient-to-r from-brand/15 via-arena-surface to-arena-bg px-6 py-10 sm:px-10">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.25em] text-brand">
              {tournament.season} · {tournament.game}
            </p>
          </div>
        )}

        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={statusToTone(tournament.status)}>
              {getTournamentStatusLabel(tournament.status)}
            </Badge>
            <Badge tone={statusToTone(tournament.registration_status)}>
              Registration {tournament.registration_status}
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

          <div className="mt-6 grid grid-cols-2 gap-4 border-t border-arena-border pt-6 sm:grid-cols-3 lg:grid-cols-6">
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
                <span className="block">Opens {formatDatePkt(tournament.registration_opens_at)}</span>
                <span className="mt-1 block">Closes {formatDatePkt(tournament.registration_closes_at)}</span>
              </span>
            </div>
            <div>
              <span className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-arena-muted">
                <Shield className="h-3.5 w-3.5 text-brand" /> Match Start
              </span>
              <span className="mt-1 block text-xs font-semibold text-arena-text">
                {formatDatePkt(tournament.tournament_starts_at)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-3">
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
            {!matches || matches.length === 0 ? (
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
                        Match: {formatDatePkt(m.scheduled_at)} · Room Release:{" "}
                        {formatDatePkt(m.credentials_release_at)}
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
              Registered Participants ({participants?.length ?? 0})
            </h2>
            {!participants || participants.length === 0 ? (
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
        <aside className="space-y-6">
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
              slotsRemaining,
            }}
            lobbySlots={lobbySlots ?? []}
            lobbySlotsError={lobbySlotsError ? "Lobby slot availability is temporarily unavailable. Refresh before registering." : null}
            isAuthenticated={Boolean(viewer.user)}
            hasPubgUid={Boolean(viewer.profile?.pubg_uid?.trim())}
            walletBalance={walletBalance}
            existingReg={existingReg}
            eligibleTeams={eligibleTeams}
          />
        </aside>
      </div>
    </main>
  );
}
