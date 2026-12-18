import { createClient } from "@/lib/supabase/server";
import { TournamentsAdminClient } from "@/components/admin/tournaments-admin-client";

export const metadata = {
  title: "Admin Tournaments",
};

export const dynamic = "force-dynamic";

export default async function AdminTournamentsPage() {
  const supabase = await createClient();

  const [{ data: tournaments }, { data: regs }] = await Promise.all([
    supabase
      .from("tournaments")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("tournament_registrations")
      .select("id, tournament_id, user_id, team_id, registration_status, slot_number, teams(name)")
      .in("registration_status", ["pending", "confirmed"]),
  ]);

  const userIds = Array.from(new Set((regs ?? []).map((r) => r.user_id)));
  const { data: profiles } =
    userIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, username, pubg_player_name")
          .in("id", userIds)
      : { data: [] };

  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));

  const confirmedByTournament: Record<string, { userId: string; label: string }[]> = {};
  const slotRegistrationsByTournament: Record<string, { registrationId: string; label: string; registrationStatus: string; slotNumber: number | null }[]> = {};

  for (const r of regs ?? []) {
    const p = profileMap.get(r.user_id);
    const tm = r.teams as unknown as { name: string } | null;
    const label = tm
      ? `${tm.name} (Capt: @${p?.username ?? r.user_id.slice(0, 6)})`
      : `${p?.pubg_player_name || p?.username || r.user_id.slice(0, 6)}`;
    slotRegistrationsByTournament[r.tournament_id] ??= [];
    slotRegistrationsByTournament[r.tournament_id].push({ registrationId: r.id, label, registrationStatus: r.registration_status, slotNumber: r.slot_number });
    if (r.registration_status === "confirmed") {
      confirmedByTournament[r.tournament_id] ??= [];
      confirmedByTournament[r.tournament_id].push({ userId: r.user_id, label });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Tournament Management
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Create lobbies, control registration windows, upload banners, cancel with refunds, and distribute PKR prizes.
        </p>
      </div>

      <TournamentsAdminClient
        tournaments={tournaments ?? []}
        confirmedByTournament={confirmedByTournament}
        slotRegistrationsByTournament={slotRegistrationsByTournament}
      />
    </div>
  );
}
