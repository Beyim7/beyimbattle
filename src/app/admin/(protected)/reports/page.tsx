import { createClient } from "@/lib/supabase/server";
import { formatPkr, getTournamentStatusLabel } from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";

export const metadata = {
  title: "Admin Reports",
};

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  const supabase = await createClient();

  const [{ data: transactions }, { data: tournaments }] = await Promise.all([
    supabase
      .from("wallet_transactions")
      .select("transaction_type, amount, status")
      .eq("status", "completed"),
    supabase
      .from("tournaments")
      .select("id, title, tournament_type, entry_fee, prize_pool, registered_slots, total_slots, status")
      .order("tournament_starts_at", { ascending: false }),
  ]);

  const sumType = (type: string) =>
    (transactions ?? [])
      .filter((t) => t.transaction_type === type)
      .reduce((s, t) => s + t.amount, 0);

  const depositsTotal = sumType("deposit");
  const withdrawalsTotal = sumType("withdrawal");
  const entriesTotal = sumType("tournament_entry");
  const refundsTotal = sumType("refund");
  const prizesTotal = sumType("prize");
  const netRevenue = Math.max(0, entriesTotal - refundsTotal - prizesTotal);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Financial &amp; Tournament Reports
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Aggregated PKR cashflow summary across verified ledger entries and tournament slot utilization.
        </p>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="arena-panel rounded p-5">
          <p className="text-[11px] font-bold uppercase text-arena-muted">Total Credited Deposits</p>
          <p className="mt-1 font-display text-3xl font-black text-brand">{formatPkr(depositsTotal)}</p>
        </div>
        <div className="arena-panel rounded p-5">
          <p className="text-[11px] font-bold uppercase text-arena-muted">Total Paid Withdrawals</p>
          <p className="mt-1 font-display text-3xl font-black text-arena-text">{formatPkr(withdrawalsTotal)}</p>
        </div>
        <div className="arena-panel rounded p-5">
          <p className="text-[11px] font-bold uppercase text-arena-muted">Entry Fees Collected</p>
          <p className="mt-1 font-display text-3xl font-black text-arena-text">{formatPkr(entriesTotal)}</p>
        </div>
        <div className="arena-panel rounded p-5">
          <p className="text-[11px] font-bold uppercase text-arena-muted">Refunds Issued</p>
          <p className="mt-1 font-display text-3xl font-black text-amber-300">{formatPkr(refundsTotal)}</p>
        </div>
        <div className="arena-panel rounded p-5">
          <p className="text-[11px] font-bold uppercase text-arena-muted">Prizes Distributed</p>
          <p className="mt-1 font-display text-3xl font-black text-arena-text">{formatPkr(prizesTotal)}</p>
        </div>
        <div className="arena-panel rounded p-5">
          <p className="text-[11px] font-bold uppercase text-arena-muted">Net Tournament Revenue</p>
          <p className="mt-1 font-display text-3xl font-black text-brand">{formatPkr(netRevenue)}</p>
        </div>
      </section>

      <section className="arena-panel overflow-x-auto rounded p-5">
        <h2 className="mb-3 font-display text-2xl font-bold uppercase">
          Tournament Fill &amp; Prize Report
        </h2>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-arena-border uppercase tracking-wider text-arena-muted">
            <tr>
              <th scope="col" className="px-3 py-2.5">Tournament</th>
              <th scope="col" className="px-3 py-2.5">Format</th>
              <th scope="col" className="px-3 py-2.5">Status</th>
              <th scope="col" className="px-3 py-2.5 text-right">Fill</th>
              <th scope="col" className="px-3 py-2.5 text-right">Entry</th>
              <th scope="col" className="px-3 py-2.5 text-right">Prize Pool</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-arena-border">
            {(tournaments ?? []).map((t) => (
              <tr key={t.id}>
                <td className="px-3 py-2.5 font-bold">{t.title}</td>
                <td className="px-3 py-2.5 font-mono uppercase">{t.tournament_type}</td>
                <td className="px-3 py-2.5">
                  <Badge tone={statusToTone(t.status)}>
                    {getTournamentStatusLabel(t.status)}
                  </Badge>
                </td>
                <td className="px-3 py-2.5 text-right font-mono">
                  {t.registered_slots}/{t.total_slots}
                </td>
                <td className="px-3 py-2.5 text-right font-mono">
                  {formatPkr(t.entry_fee)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-brand">
                  {formatPkr(t.prize_pool)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
