import { byTeam } from "@/lib/team-index";
import { failed } from "@/lib/query-status";
import { requirePlayerContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { TeamsManager } from "@/components/dashboard/teams-manager";

export const metadata = {
  title: "Teams & Invites",
};

export const dynamic = "force-dynamic";

export default async function DashboardTeamsPage() {
  const viewer = await requirePlayerContext();
  const supabase = await createClient();

  const [{ data: myMemberships, error: myMembershipsError }, { data: incomingInvites, error: incomingInvitesError }] = await Promise.all([
    supabase
      .from("team_members")
      .select("team_id, member_role")
      .eq("user_id", viewer.user.id),
    supabase
      .from("team_invitations")
      .select("id, team_id, created_at, teams(name)")
      .eq("invitee_id", viewer.user.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
  ]);
  if (failed("teams read", myMembershipsError || incomingInvitesError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  const teamIds = (myMemberships ?? []).map((m) => m.team_id);

  const [{ data: teams, error: teamsError }, { data: allMembers, error: allMembersError }, { data: teamRegs, error: teamRegsError }] =
    teamIds.length > 0
      ? await Promise.all([
          supabase.from("teams").select("id, name, description, logo_url, leader_id").in("id", teamIds),
          supabase
            .from("team_members")
            .select("team_id, user_id, member_role, joined_at")
            .in("team_id", teamIds),
          supabase
            .from("tournament_registrations")
            .select("id, team_id, registration_status, registered_at, tournaments(title, slug, status)")
            .in("team_id", teamIds)
            .order("registered_at", { ascending: false }),
        ])
      : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
  if (failed("teams read", teamsError || allMembersError || teamRegsError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  const memberUserIds = Array.from(
    new Set((allMembers ?? []).map((m) => m.user_id))
  );
  const { data: memberProfiles, error: memberProfilesError } =
    memberUserIds.length > 0
      ? await supabase
          .from("public_profiles")
          .select("id, username, pubg_player_name, pubg_uid")
          .in("id", memberUserIds)
      : { data: [], error: null };
  if (failed("teams read", memberProfilesError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  const profileMap = new Map((memberProfiles ?? []).map((p) => [p.id, p]));

  const rosters = byTeam(allMembers ?? []);
  const registrations = byTeam(teamRegs ?? []);
  const hydratedTeams = (teams ?? []).map((tm) => ({
    ...tm,
    members: (rosters.get(tm.id) ?? [])
      .map((m) => ({
        ...m,
        profile: profileMap.get(m.user_id) ?? null,
      })),
    registrations: (registrations.get(tm.id) ?? [])
      .map((r) => ({
        id: r.id,
        registration_status: r.registration_status,
        registered_at: r.registered_at,
        tournament: r.tournaments as unknown as {
          title: string;
          slug: string;
          status: string;
        } | null,
      })),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Team Management
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Build Duo (2) or Squad (4) rosters, invite teammates by username, transfer captaincy, and track team tournament history.
        </p>
      </div>

      <TeamsManager
        currentUserId={viewer.user.id}
        teams={hydratedTeams}
        incomingInvites={(incomingInvites ?? []).map((inv) => ({
          id: inv.id,
          team_id: inv.team_id,
          created_at: inv.created_at,
          teamName:
            (inv.teams as unknown as { name: string } | null)?.name ?? "Team",
        }))}
      />
    </div>
  );
}
