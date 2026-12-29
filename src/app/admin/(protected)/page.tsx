import { Suspense } from "react";
import { requireAdminContext } from "@/lib/auth";
import { LocalTime } from "@/components/ui/local-time";
import { failed } from "@/lib/query-status";
import Link from "@/components/ui/app-link";
import { createClient } from "@/lib/supabase/server";
import { formatPkr } from "@/lib/utils";
import { formatCoins } from "@/components/prize-table";
import { ArrowUpRight } from "lucide-react";

export const metadata = { title: "Admin Overview" };
export const dynamic = "force-dynamic";
const single = "/admin/single-matches";
const finance = "/admin/finance";
const shortcuts = [
  ["Manage Players", "/admin/users"],
  ["Manage Tournaments", "/admin/tournaments"],
  ["Manage Single Matches", single],
  ["Tournament Leaderboard", "/leaderboard"],
  ["Single Match Leaderboard", "/leaderboard?board=single"],
  ["Deposits", finance + "#deposits"],
  ["Withdrawals", finance + "#withdrawals"],
  ["Notifications", "/admin/inbox"],
  ["Support", "/admin/notifications"],
  ["Reports", "/admin/reports"],
];
const heading = "font-display text-xl font-bold uppercase";
export default async function AdminOverviewPage() {
  await requireAdminContext();
  return (
    <div className="space-y-6">
      <header>
        <p className="arena-kicker">Command center</p>
        <h1 className="mt-1 font-display text-3xl font-black uppercase">
          Admin Overview
        </h1>
      </header>
      <Suspense fallback={<p role="status">Loading operations…</p>}>
        <Overview />
      </Suspense>
    </div>
  );
}
async function Overview() {
  const supabase = await createClient();
  const [
    { data: report, error },
    { data: recentLogs, error: recentLogsError },
    players,
    squads,
    completed,
  ] = await Promise.all([
    supabase.rpc("admin_operations_overview"),
    supabase
      .from("audit_logs")
      .select("id, action, target_type, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("public_profiles")
      .select("id", { count: "exact", head: true }),
    supabase.from("public_team_count").select("team_count").single(),
    supabase
      .from("public_match_schedule")
      .select("id", { count: "exact", head: true })
      .eq("status", "completed"),
  ]);
  if (failed("Admin overview", error) || !report)
    return (
      <p role="alert" className="arena-panel rounded p-5">
        Overview unavailable. Check your Admin session and MFA, then{" "}
        <Link href="/admin" className="text-brand">
          reload
        </Link>
        .
      </p>
    );
  const { stats, matches } = report;
  const tasks: [string, number, string][] = [
    ["Pending deposits", stats.pending_deposits, finance + "#deposits"],
    [
      "Pending withdrawals",
      stats.pending_withdrawals,
      finance + "#withdrawals",
    ],
    ["Single Match fees", report.reviews, single],
    ["Live matches · results", matches.live, single],
    ["Unpaid prizes", report.payouts, single + "?view=history"],
  ];
  const metrics: [string, number | string, string][] = [
    ["Total Players", report.players, "/admin/users"],
    ["Active Players", report.active, "/admin/users"],
    ["Total Tournaments", stats.total_tournaments, "/admin/tournaments"],
    [
      "Active Tournaments",
      stats.upcoming_tournaments + stats.live_tournaments,
      "/admin/tournaments",
    ],
    ["Total Single Matches", matches.total, single],
    ["Upcoming Single Matches", matches.upcoming, single],
    ["Completed Single Matches", matches.completed, single + "?view=history"],
    [
      "Competing Squads",
      squads.data?.team_count ?? "Unavailable",
      "/admin/users",
    ],
    [
      "Tournament prizes · confirmed",
      formatCoins(report.tournament_prizes),
      "/admin/reports",
    ],
    [
      "Single Match prizes · confirmed",
      formatCoins(report.single_prizes),
      "/admin/reports",
    ],
    ["Approved Deposits", formatPkr(stats.total_deposits_pkr), finance],
    [
      "Net Tournament Revenue",
      "PKR " + BigInt(report.net).toLocaleString("en-PK"),
      "/admin/reports",
    ],
  ];
  return (
    <>
      <section className="space-y-3">
        <h2 className={heading}>Pending actions</h2>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
          {tasks.map(([label, count, href]) => (
            <Link
              href={href}
              key={label}
              className={
                "flex flex-col justify-between gap-2 rounded border p-3 hover:border-brand " +
                (count
                  ? "border-brand/40 bg-brand/5"
                  : "border-arena-border bg-arena-surface")
              }
            >
              <span className="flex items-center justify-between gap-1 text-xs font-semibold">
                {label}
                <ArrowUpRight size={15} className="shrink-0" aria-hidden />
              </span>
              <strong
                className={
                  "font-display text-2xl " +
                  (count ? "text-brand" : "text-arena-muted")
                }
              >
                {count}
              </strong>
            </Link>
          ))}
        </div>
        <p className="text-xs text-arena-muted">
          Withdrawals include approved requests awaiting payment. Single Match
          fees require manual review. Unpaid prizes are in History.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className={heading}>Platform summary</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {metrics.map(([label, value, href]) => (
            <Link
              key={label}
              href={href}
              className="arena-panel flex min-w-0 flex-col justify-between gap-2 rounded p-3 hover:border-brand sm:p-4"
            >
              <span className="text-xs font-semibold text-arena-muted">
                {label}
              </span>
              <strong className="break-words font-display text-xl font-black tabular-nums sm:text-2xl">
                {value}
              </strong>
            </Link>
          ))}
        </div>
        <p className="text-xs leading-5 text-arena-muted">
          Active players are eligible Player-only accounts with a completed
          profile and PUBG UID. Active tournaments include upcoming and live
          events.
        </p>
        <details className="arena-panel rounded p-3 text-sm">
          <summary className="cursor-pointer font-bold">
            More platform statistics
          </summary>
          <dl className="mt-3 grid gap-2 sm:grid-cols-2">
            {Object.entries({
              "Total Users": stats.total_users,
              "Active Players (UID)": stats.active_players,
              "Registered Players": players.count ?? "Unavailable",
              "Completed Matches": completed.count ?? "Unavailable",
              "Upcoming Tournaments": stats.upcoming_tournaments,
              "Live Tournaments": stats.live_tournaments,
            }).map(([label, value]) => (
              <div key={label} className="flex justify-between gap-2">
                <dt className="text-arena-muted">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>
      <div className="grid gap-4 xl:grid-cols-[1fr_2fr]">
        <nav
          aria-label="Quick management"
          className="arena-panel self-start rounded p-4"
        >
          <h2 className={heading}>Quick management</h2>
          {shortcuts.map(([name, href]) => (
            <Link
              key={name}
              href={href}
              className="flex min-h-11 items-center justify-between gap-2 border-b border-arena-border py-2 text-sm last:border-0 hover:text-brand"
            >
              {name}
              <ArrowUpRight
                className="shrink-0 text-brand"
                size={15}
                aria-hidden
              />
            </Link>
          ))}
        </nav>
        <section className="arena-panel min-w-0 rounded p-4">
          <h2 className={heading}>Recent activity</h2>
          {!report.activity.length ? (
            <p className="py-4 text-sm text-arena-muted">No recent activity.</p>
          ) : (
            <ol className="mt-2 divide-y divide-arena-border">
              {report.activity.map(({ at, kind, subject }, i) => (
                <li
                  key={at + i}
                  className="flex flex-wrap items-center justify-between gap-1 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <strong>{kind}</strong>
                    {subject && (
                      <p className="break-words text-arena-muted">{subject}</p>
                    )}
                  </div>
                  <span className="text-xs text-arena-muted">
                    <LocalTime value={at} />
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
      <section className="arena-panel rounded p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold uppercase">
            Recent Audit Trail
          </h2>
          <Link
            href="/admin/logs"
            className="text-xs font-semibold text-brand hover:underline"
          >
            Full logs →
          </Link>
        </div>

        {recentLogsError ? (
          <p role="alert">Audit trail unavailable.</p>
        ) : !recentLogs || recentLogs.length === 0 ? (
          <p className="text-xs text-arena-muted">
            No audit events recorded yet.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {recentLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-arena-border bg-arena-bg px-3 py-2.5"
              >
                <div>
                  <span className="font-mono font-bold text-brand">
                    {log.action}
                  </span>
                  <span className="ml-2 text-arena-muted">
                    ({log.target_type})
                  </span>
                </div>
                <span className="font-mono text-arena-muted">
                  <LocalTime value={log.created_at} />
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
