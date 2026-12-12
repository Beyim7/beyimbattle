import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "Player Profiles",
};

export const dynamic = "force-dynamic";

export default async function PlayersDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();

  const supabase = await createClient();
  let query = supabase
    .from("public_profiles")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(48);

  if (q) {
    query = query.or(`username.ilike.%${q}%,pubg_player_name.ilike.%${q}%`);
  }

  const { data: players } = await query;

  return (
    <main className="public-page mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
          ● Player Directory
        </p>
        <h1 className="mt-2 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
          Competitor Profiles
        </h1>
        <p className="mt-2 text-sm text-arena-muted">
          Search registered Pakistani PUBG Mobile players by handle or in-game name.
        </p>
      </div>

      <form method="get" className="arena-panel mb-8 flex gap-3 rounded p-4">
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search username or PUBG IGN..."
          aria-label="Search players"
          className="flex-1 min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text placeholder:text-arena-muted/60 focus:border-brand focus:outline-none"
        />
        <Button type="submit" variant="primary">
          Search
        </Button>
      </form>

      {!players || players.length === 0 ? (
        <div className="arena-panel rounded p-12 text-center text-sm text-arena-muted">
          No players matched your search.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {players.map((p) => (
            <Link
              key={p.id}
              href={`/players/${p.username}`}
              className="arena-panel-interactive rounded p-5"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="grid h-11 w-11 place-items-center rounded border border-brand/40 bg-brand/10 font-display text-lg font-black uppercase text-brand">
                    {p.username.slice(0, 2)}
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-bold uppercase text-arena-text">
                      {p.pubg_player_name || p.username}
                    </h2>
                    <p className="font-mono text-xs text-arena-muted">
                      @{p.username}
                    </p>
                  </div>
                </div>
                <Badge tone={p.pubg_uid ? "brand" : "neutral"}>
                  {p.pubg_uid ? "UID Linked" : "Unlinked"}
                </Badge>
              </div>
              {p.bio && (
                <p className="mt-3 line-clamp-2 text-xs text-arena-muted">
                  {p.bio}
                </p>
              )}
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
