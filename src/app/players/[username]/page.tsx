import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  return {
    title: `@${username} | Player Profile`,
  };
}

export default async function PlayerProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const supabase = await createClient();

  const { data: player } = await supabase
    .from("public_profiles")
    .select("*")
    .eq("username", username.toLowerCase())
    .maybeSingle();

  if (!player) {
    notFound();
  }

  const [{ data: memberships }, { data: leaderboardRows }] = await Promise.all([
    supabase
      .from("team_members")
      .select("member_role, joined_at, teams(id, name)")
      .eq("user_id", player.id),
    supabase
      .from("leaderboard_entries")
      .select("*, tournaments(title, slug)")
      .eq("user_id", player.id)
      .order("total_points", { ascending: false }),
  ]);

  const totalKills = (leaderboardRows ?? []).reduce((s, r) => s + r.kills, 0);
  const totalWins = (leaderboardRows ?? []).reduce((s, r) => s + r.wins, 0);
  const totalPoints = (leaderboardRows ?? []).reduce(
    (s, r) => s + r.total_points,
    0
  );

  return (
    <main className="public-page mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="arena-panel rounded p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="grid h-16 w-16 place-items-center rounded border border-brand bg-brand/10 font-display text-3xl font-black uppercase text-brand">
              {player.username.slice(0, 2)}
            </div>
            <div>
              <p className="font-mono text-xs uppercase tracking-widest text-brand">
                @{player.username}
              </p>
              <h1 className="font-display text-4xl font-black uppercase tracking-tight">
                {player.pubg_player_name || player.username}
              </h1>
              <p className="mt-1 font-mono text-xs text-arena-muted">
                PUBG UID: {player.pubg_uid || "Not set"}
              </p>
            </div>
          </div>
          <Badge tone={player.pubg_uid ? "brand" : "neutral"}>
            {player.pubg_uid ? "Verified UID" : "Pending UID"}
          </Badge>
        </div>

        {player.bio && (
          <p className="mt-5 border-t border-arena-border pt-4 text-sm text-arena-muted">
            {player.bio}
          </p>
        )}

        <div className="mt-6 grid grid-cols-3 gap-4 border-t border-arena-border pt-6">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-arena-muted">
              Verified Wins
            </p>
            <p className="mt-1 font-display text-3xl font-black text-brand">
              {totalWins}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-arena-muted">
              Verified Kills
            </p>
            <p className="mt-1 font-display text-3xl font-black text-arena-text">
              {totalKills}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-arena-muted">
              Career Points
            </p>
            <p className="mt-1 font-display text-3xl font-black text-arena-text">
              {totalPoints}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <section className="arena-panel rounded p-6">
          <h2 className="font-display text-2xl font-bold uppercase">Teams</h2>
          {!memberships || memberships.length === 0 ? (
            <p className="mt-3 text-sm text-arena-muted">
              Not currently on any team roster.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {memberships.map((m, idx) => {
                const tm = m.teams as unknown as { id: string; name: string } | null;
                return (
                  <li
                    key={idx}
                    className="flex items-center justify-between rounded border border-arena-border bg-arena-bg px-4 py-3 text-sm"
                  >
                    <span className="font-bold text-arena-text">
                      {tm?.name ?? "Squad"}
                    </span>
                    <Badge tone={m.member_role === "leader" ? "brand" : "neutral"}>
                      {m.member_role === "leader" ? "Captain" : "Member"}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="arena-panel rounded p-6">
          <h2 className="font-display text-2xl font-bold uppercase">
            Solo Leaderboard History
          </h2>
          {!leaderboardRows || leaderboardRows.length === 0 ? (
            <p className="mt-3 text-sm text-arena-muted">
              No solo tournament results recorded yet.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {leaderboardRows.map((row) => {
                const t = row.tournaments as unknown as {
                  title: string;
                  slug: string;
                } | null;
                return (
                  <li
                    key={row.id}
                    className="flex items-center justify-between rounded border border-arena-border bg-arena-bg px-4 py-3 text-sm"
                  >
                    {t ? (
                      <Link
                        href={`/tournaments/${t.slug}`}
                        className="font-semibold hover:text-brand"
                      >
                        {t.title}
                      </Link>
                    ) : (
                      <span>Tournament</span>
                    )}
                    <span className="font-mono text-xs text-brand">
                      {row.total_points} pts ({row.kills} kills)
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
