import Link from "next/link";
import { Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getPublicStorageUrl } from "@/lib/storage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "Teams",
};

export const dynamic = "force-dynamic";

export default async function TeamsDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();

  const supabase = await createClient();
  let query = supabase
    .from("teams")
    .select("id, name, description, logo_url, leader_id, created_at")
    .order("created_at", { ascending: false })
    .limit(48);

  if (q) {
    query = query.ilike("name", `%${q}%`);
  }

  const { data: teams } = await query;
  const teamIds = (teams ?? []).map((t) => t.id);

  const { data: members } =
    teamIds.length > 0
      ? await supabase
          .from("team_members")
          .select("team_id, user_id, member_role")
          .in("team_id", teamIds)
      : { data: [] };

  const userIds = Array.from(new Set((members ?? []).map((m) => m.user_id)));
  const { data: profiles } =
    userIds.length > 0
      ? await supabase
          .from("public_profiles")
          .select("id, username, pubg_player_name")
          .in("id", userIds)
      : { data: [] };

  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));

  return (
    <main className="public-page mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
            ● Registered Rosters
          </p>
          <h1 className="mt-2 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
            Competitive Teams
          </h1>
          <p className="mt-2 text-sm text-arena-muted">
            Active Duo and Squad rosters competing across BEYIM Battle Zone.
          </p>
        </div>

        <Link href="/dashboard/teams">
          <Button variant="primary">Create or Manage Team</Button>
        </Link>
      </div>

      <form method="get" className="arena-panel mb-8 flex gap-3 rounded p-4">
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search team name..."
          aria-label="Search teams"
          className="flex-1 min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text placeholder:text-arena-muted/60 focus:border-brand focus:outline-none"
        />
        <Button type="submit" variant="primary">
          Search
        </Button>
      </form>

      {!teams || teams.length === 0 ? (
        <div className="arena-panel rounded p-12 text-center">
          <Users className="mx-auto h-8 w-8 text-arena-muted" />
          <h2 className="mt-3 font-display text-2xl font-bold uppercase">
            No teams found
          </h2>
          <p className="mt-1 text-sm text-arena-muted">
            Create the first squad in your player dashboard.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {teams.map((team) => {
            const roster = (members ?? []).filter((m) => m.team_id === team.id);
            const logo = getPublicStorageUrl("team-logos", team.logo_url);
            return (
              <article key={team.id} className="arena-panel rounded p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={logo}
                        alt={team.name}
                        className="h-11 w-11 rounded border border-arena-border object-cover"
                      />
                    ) : (
                      <div className="grid h-11 w-11 place-items-center rounded border border-brand/40 bg-brand/10 font-display text-lg font-black text-brand">
                        {team.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <h2 className="font-display text-2xl font-bold uppercase text-arena-text">
                        {team.name}
                      </h2>
                      <p className="font-mono text-xs text-arena-muted">
                        {roster.length} / 4 players
                      </p>
                    </div>
                  </div>
                  <Badge tone={roster.length === 4 ? "brand" : "neutral"}>
                    {roster.length === 4
                      ? "Squad Ready"
                      : roster.length === 2
                        ? "Duo Ready"
                        : "Recruiting"}
                  </Badge>
                </div>

                {team.description && (
                  <p className="mt-3 line-clamp-2 text-xs text-arena-muted">
                    {team.description}
                  </p>
                )}

                <div className="mt-4 border-t border-arena-border pt-3">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-arena-muted">
                    Roster
                  </p>
                  <ul className="space-y-1.5 text-xs">
                    {roster.map((m) => {
                      const p = profileMap.get(m.user_id);
                      return (
                        <li
                          key={m.user_id}
                          className="flex items-center justify-between"
                        >
                          {p ? (
                            <Link
                              href={`/players/${p.username}`}
                              className="font-semibold text-arena-text hover:text-brand"
                            >
                              {p.pubg_player_name || `@${p.username}`}
                            </Link>
                          ) : (
                            <span className="text-arena-muted">Player</span>
                          )}
                          <span className="font-mono text-[11px] uppercase text-arena-muted">
                            {m.member_role === "leader" ? "Captain" : "Member"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
