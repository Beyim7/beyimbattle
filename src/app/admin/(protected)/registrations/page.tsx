import { createClient } from "@/lib/supabase/server";
import { RegistrationsAdminClient } from "@/components/admin/registrations-admin-client";

export const metadata = {
  title: "Admin Registrations",
};

export const dynamic = "force-dynamic";

export default async function AdminRegistrationsPage() {
  const supabase = await createClient();

  const { data: regs } = await supabase
    .from("tournament_registrations")
    .select("*, tournaments(title, slug), teams(name)")
    .order("registered_at", { ascending: false })
    .limit(100);

  const userIds = Array.from(new Set((regs ?? []).map((r) => r.user_id)));
  const { data: profiles } =
    userIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, username, pubg_player_name, pubg_uid")
          .in("id", userIds)
      : { data: [] };

  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));

  return (
    <div className="admin-page space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Registration Management
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Approve pending entries, reject ineligible rosters, or cancel registrations with automatic PKR wallet refunds.
        </p>
      </div>

      <RegistrationsAdminClient
        registrations={(regs ?? []).map((r) => ({
          ...r,
          tournamentTitle:
            (r.tournaments as unknown as { title: string } | null)?.title ??
            "Tournament",
          teamName:
            (r.teams as unknown as { name: string } | null)?.name ?? null,
          player: profileMap.get(r.user_id) ?? null,
        }))}
      />
    </div>
  );
}
