import Link from "next/link";
import { requirePlayerContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDatePkt, formatPkr, getTournamentStatusLabel } from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { MatchCredentialsCard } from "@/components/dashboard/match-credentials-card";

export const metadata = {
  title: "My Tournaments & Rooms",
};

export const dynamic = "force-dynamic";

export default async function DashboardTournamentsPage() {
  const viewer = await requirePlayerContext();
  const supabase = await createClient();

  const { data: registrations } = await supabase
    .from("tournament_registrations")
    .select(
      "*, teams(name), tournaments(id, title, slug, status, tournament_type, map_name, entry_fee, prize_pool, tournament_starts_at)"
    )
    .order("registered_at", { ascending: false });

  const tournamentIds = Array.from(
    new Set((registrations ?? []).map((r) => r.tournament_id))
  );

  const [{ data: matches }, { data: myResults }] = await Promise.all([
    tournamentIds.length > 0
      ? supabase
          .from("matches")
          .select("*")
          .in("tournament_id", tournamentIds)
          .order("scheduled_at", { ascending: true })
      : { data: [] },
    supabase
      .from("match_results")
      .select("*, matches(title, match_number, tournament_id)")
      .eq("is_verified", true)
      .in("match_id", (await supabase.from("matches").select("id").in("tournament_id", tournamentIds.length > 0 ? tournamentIds : ["00000000-0000-0000-0000-000000000000"])).data?.map((m) => m.id) ?? []),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          My Tournaments &amp; Room Credentials
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Track your Solo and Squad entries, reveal Room IDs/Passwords when released, and review verified match scores.
        </p>
      </div>

      {!registrations || registrations.length === 0 ? (
        <div className="arena-panel rounded p-10 text-center">
          <p className="text-sm text-arena-muted">
            You have no tournament registrations yet.
          </p>
          <Link
            href="/tournaments"
            className="mt-3 inline-block text-xs font-bold uppercase text-brand hover:underline"
          >
            Browse open tournaments →
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {registrations.map((reg) => {
            const t = reg.tournaments as unknown as {
              id: string;
              title: string;
              slug: string;
              status: string;
              tournament_type: string;
              map_name: string;
              entry_fee: number;
              prize_pool: number;
              tournament_starts_at: string;
            } | null;
            const team = reg.teams as unknown as { name: string } | null;
            const tMatches = (matches ?? []).filter(
              (m) => m.tournament_id === reg.tournament_id
            );

            return (
              <section key={reg.id} className="arena-panel rounded p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-arena-border pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={statusToTone(reg.registration_status)}>
                        Reg: {reg.registration_status}
                      </Badge>
                      {t && (
                        <Badge tone={statusToTone(t.status)}>
                          {getTournamentStatusLabel(t.status)}
                        </Badge>
                      )}
                      {team && (
                        <span className="font-mono text-xs text-brand">
                          Team: {team.name}
                        </span>
                      )}
                      {reg.slot_number !== null && (
                        <span className="rounded border border-brand/40 bg-brand/10 px-2 py-1 font-mono text-xs font-bold text-brand">Lobby Slot #{reg.slot_number}</span>
                      )}
                    </div>
                    <h2 className="mt-2 font-display text-2xl font-bold uppercase">
                      {t ? (
                        <Link
                          href={`/tournaments/${t.slug}`}
                          className="hover:text-brand"
                        >
                          {t.title}
                        </Link>
                      ) : (
                        "Tournament"
                      )}
                    </h2>
                    {t && (
                      <p className="text-xs text-arena-muted">
                        {t.tournament_type.toUpperCase()} · {t.map_name} ·{" "}
                        {formatDatePkt(t.tournament_starts_at)} · Paid:{" "}
                        {reg.paid_amount > 0 ? formatPkr(reg.paid_amount) : "FREE"}
                      </p>
                    )}
                  </div>
                </div>

                {reg.registration_status === "confirmed" && tMatches.length > 0 && (
                  <div className="mt-4 space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-arena-muted">
                      Scheduled Matches &amp; Room Credentials
                    </h3>
                    <div className="grid gap-3 md:grid-cols-2">
                      {tMatches.map((m) => {
                        const result = (myResults ?? []).find(
                          (mr) =>
                            mr.match_id === m.id &&
                            (mr.user_id === viewer.user.id ||
                              (reg.team_id && mr.team_id === reg.team_id))
                        );
                        return (
                          <MatchCredentialsCard
                            key={m.id}
                            match={m}
                            result={result ?? null}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
