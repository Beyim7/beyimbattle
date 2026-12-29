import { createClient } from "@/lib/supabase/server";
import { navigationRead } from "@/lib/navigation-read";
import { formatCoins } from "@/components/prize-table";
import { FilterForm } from "@/components/ui/filter-panel";
import { Button } from "@/components/ui/button";
import Link from "@/components/ui/app-link";
import { LocalTime } from "@/components/ui/local-time";

const root = "/leaderboard?board=single";
const control =
  "mt-1 block w-full min-w-0 rounded border border-arena-border bg-arena-bg px-3 py-3 text-sm text-arena-text focus:border-brand";
const modes = ["Solo", "Duo", "Squad"];

export async function SingleStandingsPanel({
  match,
  mode,
  page,
  search,
}: {
  match?: string;
  mode?: string;
  page?: string;
  search: string;
}) {
  const key =
    typeof match === "string" && /^[a-f0-9]{32}$/.test(match) ? match : "";
  const format = mode && modes.includes(mode) ? mode : "";
  const current =
    typeof page === "string" && /^[1-9]\d{0,7}$/.test(page) ? Number(page) : 1;
  const db = await createClient();
  const result = await navigationRead((signal) =>
    db
      .rpc("single_match_standings", {
        p_match: key || undefined,
        p_mode: format || undefined,
        p_page: current,
        p_search: search || undefined,
      })
      .abortSignal(signal),
  ).catch(() => null);
  const board = result && !result.error ? result.data : null;
  function href(n: number) {
    const params = new URLSearchParams({ board: "single", page: String(n) });
    if (key) params.set("match", key);
    if (format) params.set("mode", format);
    if (search) params.set("q", search);
    return "/leaderboard?" + params;
  }
  return (
    <>
      <p className="arena-kicker">Completed matches / Verified results</p>
      <h1 className="mt-2 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
        Single Match Leaderboard
      </h1>
      <p className="my-4 max-w-3xl text-sm leading-6 text-arena-muted">
        {key
          ? "Rank shows the final placement for this match."
          : "Players rank by confirmed Single Match Coins, then wins and username. Each row shows one placement."}{" "}
        Only the recorded recipient is listed for team results. Tournament
        prizes are separate. Only results approved for public display appear here.
      </p>
      {!board ? (
        <p role="alert" className="arena-panel rounded p-5">
          Single Match results are temporarily unavailable.{" "}
          <Link className="text-brand" href={root}>
            Try again
          </Link>
        </p>
      ) : (
        <>
          <FilterForm
            action="/leaderboard"
            className="arena-panel mb-6 grid items-end gap-3 rounded p-4 text-xs font-semibold text-arena-muted sm:grid-cols-2 lg:grid-cols-[1fr_1fr_9rem_auto]"
          >
            <input name="board" type="hidden" value="single" />
            <label className="min-w-0">
              Player username
              <input
                className={control}
                name="q"
                type="search"
                maxLength={100}
                defaultValue={search}
                placeholder="Search username"
              />
            </label>
            <label className="min-w-0">
              Match
              <select name="match" className={control} defaultValue={key}>
                <option value="">Overall</option>
                {key && !board.matches.some((m) => m.key === key) && (
                  <option value={key}>Unavailable match</option>
                )}
                {board.matches.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.name} · {m.mode}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Format
              <select className={control} name="mode" defaultValue={format}>
                <option value="">All formats</option>
                {modes.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <div className="flex items-center gap-4">
              <Button type="submit" className="flex-1">
                Filter
              </Button>
              <Link
                className="p-2 text-arena-text hover:text-brand"
                href={root}
              >
                Reset
              </Link>
            </div>
          </FilterForm>
          {!board.rows.length ? (
            <p className="arena-panel rounded p-6 text-center text-arena-muted">
              {search || format || key || current > 1
                ? "No verified results match these filters."
                : "No verified Single Match results yet."}
            </p>
          ) : (
            <div className="arena-panel divide-y divide-arena-border rounded">
              <div
                aria-hidden
                className="hidden grid-cols-[4rem_1.2fr_1.5fr_5rem_4rem_1fr_1fr] gap-3 p-4 text-xs font-bold uppercase text-arena-muted lg:grid"
              >
                {[
                  "Rank",
                  "Player",
                  "Match / Completed",
                  "Place",
                  "Kills",
                  "Prize",
                  "Total",
                ].map((x) => (
                  <span key={x}>{x}</span>
                ))}
              </div>
              {board.rows.map((r) => (
                <article
                  key={r.match + ":" + r.position}
                  className="grid grid-cols-4 items-center gap-3 p-4 text-sm lg:grid-cols-[4rem_1.2fr_1.5fr_5rem_4rem_1fr_1fr]"
                >
                  <strong
                    className={
                      r.rank <= 3
                        ? "font-display text-xl text-brand"
                        : "font-display text-xl"
                    }
                  >
                    <span className="sr-only">Rank </span>#{r.rank}
                  </strong>
                  <h2 className="col-span-3 break-all font-semibold lg:col-span-1">
                    @{r.username}
                  </h2>
                  <div className="col-span-full min-w-0 break-words lg:col-span-1">
                    <Link
                      href={root + "&match=" + r.match}
                      className="font-bold hover:text-brand"
                    >
                      {r.name} · {r.mode}
                    </Link>
                    <p className="mt-1 text-xs text-arena-muted">
                      {r.completed ? (
                        <LocalTime value={r.completed} />
                      ) : (
                        "Completion date unavailable"
                      )}
                    </p>
                  </div>
                  <span>
                    <small className="block text-arena-muted lg:sr-only">
                      Place
                    </small>
                    #{r.position}
                  </span>
                  <span>
                    <small className="block text-arena-muted lg:sr-only">
                      Kills
                    </small>
                    {r.kills ?? "—"}
                  </span>
                  <span className="col-span-2 break-words tabular-nums lg:col-span-1">
                    <small className="block text-arena-muted lg:sr-only">
                      Prize
                    </small>
                    {formatCoins(String(r.coins))}
                  </span>
                  <strong className="col-span-full break-words tabular-nums text-brand lg:col-span-1">
                    <small className="mr-2 text-arena-muted lg:sr-only">
                      Total
                    </small>
                    {formatCoins(r.total)}
                  </strong>
                </article>
              ))}
            </div>
          )}
          {(current > 1 || board.more) && (
            <nav
              aria-label="Result pages"
              className="mt-5 flex justify-between text-sm font-bold text-brand"
            >
              {current > 1 && <Link href={href(current - 1)}>← Previous</Link>}
              <span className="text-arena-muted">Page {current}</span>
              {board.more && <Link href={href(current + 1)}>Next →</Link>}
            </nav>
          )}
        </>
      )}
    </>
  );
}
