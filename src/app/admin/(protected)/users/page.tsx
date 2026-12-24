import { failed } from "@/lib/query-status";
import { requireAdminContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { UsersAdminClient } from "@/components/admin/users-admin-client";

export const metadata = {
  title: "Admin Users & Teams",
};

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const viewer = await requireAdminContext();
  const supabase = await createClient();

  const [{ data: profiles, error: profilesError }, { data: roles, error: rolesError }, { data: wallets, error: walletsError }, { data: teams, error: teamsError }, { data: members, error: membersError }] =
    await Promise.all([
      supabase.from("profiles").select("*").order("created_at", { ascending: false }),
      supabase.from("user_roles").select("user_id, role"),
      supabase.from("wallets").select("user_id, balance, reserved_balance"),
      supabase.from("teams").select("*").order("created_at", { ascending: false }),
      supabase.from("team_members").select("team_id, user_id, member_role"),
    ]);
  if (failed("users read", profilesError || rolesError || walletsError || teamsError || membersError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  const roleMap = new Map<string, string>();
  for (const r of roles ?? []) {
    roleMap.set(r.user_id, r.role);
  }
  const walletMap = new Map(
    (wallets ?? []).map((w) => [w.user_id, w])
  );
  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Users &amp; Teams Management
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Inspect player profiles, PKR balances, team rosters, and manage non-super-admin roles (Super Admin only).
        </p>
      </div>

      <UsersAdminClient
        isSuperAdmin={viewer.isSuperAdmin}
        currentUserId={viewer.user.id}
        users={(profiles ?? []).map((p) => {
          const w = walletMap.get(p.id);
          return {
            ...p,
            role: roleMap.get(p.id) ?? "player",
            balance: w?.balance ?? 0,
            reserved_balance: w?.reserved_balance ?? 0,
            teamNames: (teams ?? [])
              .filter((team) => (members ?? []).some((member) => member.team_id === team.id && member.user_id === p.id))
              .map((team) => team.name),
          };
        })}
        teams={(teams ?? []).map((t) => ({
          ...t,
          members: (members ?? [])
            .filter((m) => m.team_id === t.id)
            .map((m) => ({
              userId: m.user_id,
              role: m.member_role,
              username: profileMap.get(m.user_id)?.username ?? m.user_id.slice(0, 8),
            })),
        }))}
      />
    </div>
  );
}
