import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatDatePkt, formatPkr } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "Admin Overview",
};

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const supabase = await createClient();

  const [{ data: statsJson }, { data: recentLogs }] = await Promise.all([
    supabase.rpc("admin_get_dashboard_stats"),
    supabase
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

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

  const countValue = (value?: number) => value == null ? "—" : String(value);
  const moneyValue = (value?: number) => value == null ? "—" : formatPkr(value);

  const kpis = [
    { group: "People", label: "Total Users", value: countValue(stats.total_users) },
    { group: "People", label: "Active Players · UID linked", value: countValue(stats.active_players) },
    { group: "Competition", label: "Total Tournaments", value: countValue(stats.total_tournaments) },
    { group: "Competition", label: "Upcoming Tournaments", value: countValue(stats.upcoming_tournaments) },
    { group: "Competition", label: "Live Tournaments", value: countValue(stats.live_tournaments), highlight: true },
    { group: "Finance", label: "Approved Deposits", value: moneyValue(stats.total_deposits_pkr) },
    { group: "Finance", label: "Pending Deposits", value: countValue(stats.pending_deposits), warn: (stats.pending_deposits ?? 0) > 0 },
    { group: "Finance", label: "Pending Withdrawals", value: countValue(stats.pending_withdrawals), warn: (stats.pending_withdrawals ?? 0) > 0 },
    { group: "Finance", label: "Platform Revenue", value: moneyValue(stats.platform_revenue_pkr), highlight: true },
  ];

  return (
    <div className="admin-page space-y-6">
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
          <Link href="/admin/tournaments">
            <Button variant="primary" size="sm">
              Manage Tournaments
            </Button>
          </Link>
          <Link href="/admin/finance">
            <Button variant="secondary" size="sm">
              Review Payments
            </Button>
          </Link>
        </div>
      </div>

      <section className="admin-kpi-grid grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="admin-kpi-card arena-panel rounded p-5">
            <p className="text-[11px] font-medium text-arena-subtle">{kpi.group}</p>
            <p className="mt-1 text-sm font-medium text-arena-muted">
              {kpi.label}
            </p>
            <p
              className={`mt-1 font-display text-3xl font-black ${
                kpi.warn
                  ? "text-amber-300"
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
                  {formatDatePkt(log.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
