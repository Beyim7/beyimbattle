import { ledgerTotals } from "@/lib/ledger-totals";
import { requireAdminContext } from "@/lib/auth";
import { LocalTime } from "@/components/ui/local-time";
import { failed } from "@/lib/query-status";
import Link from "@/components/ui/app-link";
import { createClient } from "@/lib/supabase/server";
import { formatPkr } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

export const metadata = {
  title: "Admin Overview",
};

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  await requireAdminContext();
  const supabase = await createClient();
  const [
    { entriesTotal, refundsTotal, prizesTotal },
    { data: statsJson, error: statsJsonError },
    { data: recentLogs, error: recentLogsError },
    players, squads, completed,
  ] = await Promise.all([
    ledgerTotals(supabase, false),
    supabase.rpc("admin_get_dashboard_stats"),
    supabase
      .from("audit_logs")
      .select("id, action, target_type, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    supabase.from("public_profiles").select("id", { count: "exact", head: true }),
    supabase.from("public_team_count").select("team_count").single(),
    supabase.from("public_match_schedule").select("id", { count: "exact", head: true }).eq("status", "completed"),
  ]);
  if (failed("(protected) read", statsJsonError || recentLogsError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  const stats = (statsJson ?? {}) as {
    total_users?: number;
    active_players?: number;
    total_tournaments?: number;
    upcoming_tournaments?: number;
    live_tournaments?: number;
    total_deposits_pkr?: number;
    pending_deposits?: number;
    pending_withdrawals?: number;
    entry_fees_collected_pkr?: number;
    platform_revenue_pkr?: number;
  };

  const kpis = [
    { label: "Total Users", value: String(stats.total_users ?? 0) },
    { label: "Active Players (UID)", value: String(stats.active_players ?? 0) },
    { label: "Total Tournaments", value: String(stats.total_tournaments ?? 0) },
    { label: "Upcoming Tournaments", value: String(stats.upcoming_tournaments ?? 0) },
    { label: "Live Tournaments", value: String(stats.live_tournaments ?? 0), highlight: true },
    { label: "Approved Deposits", value: formatPkr(stats.total_deposits_pkr ?? 0) },
    { label: "Pending Deposits", value: String(stats.pending_deposits ?? 0), warn: (stats.pending_deposits ?? 0) > 0 },
    { label: "Pending Withdrawals", value: String(stats.pending_withdrawals ?? 0), warn: (stats.pending_withdrawals ?? 0) > 0 },
    { label: "Net Tournament Revenue", value: formatPkr(entriesTotal - refundsTotal - prizesTotal), highlight: true },
    { label: "Registered Players", value: players.count ?? "Unavailable", href: "/admin/users" },
    { label: "Competing Squads", value: squads.data?.team_count ?? "Unavailable", href: "/admin/users" },
    { label: "Completed Matches", value: completed.count ?? "Unavailable", href: "/admin/matches" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-black uppercase tracking-tight">
            Admin Overview
          </h1>
          <p className="mt-1 text-sm text-arena-muted">
            Real-time operational metrics enforced by AAL2 database authorization.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/admin/tournaments" className={buttonVariants({ variant: "primary", size: "sm" })}>
              Manage Tournaments
            </Link>
          <Link href="/admin/finance" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Review Payments
            </Link>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="arena-panel rounded p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-arena-muted">
              {kpi.href ? <Link href={kpi.href} className="hover:text-brand hover:underline">{kpi.label}</Link> : kpi.label}
            </p>
            <p
              className={`mt-1 font-display text-3xl font-black ${
                kpi.warn
                  ? "text-arena-muted"
                  : kpi.highlight
                    ? "text-brand"
                    : "text-arena-text"
              }`}
            >
              {kpi.value}
            </p>
          </div>
        ))}
      </section>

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

        {!recentLogs || recentLogs.length === 0 ? (
          <p className="text-xs text-arena-muted">No audit events recorded yet.</p>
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
    </div>
  );
}
