import { failed } from "@/lib/query-status";
import { createClient } from "@/lib/supabase/server";
import { formatPkr, getTournamentStatusLabel } from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";

export const metadata = {
  title: "Admin Reports",
};

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  const supabase = await createClient();

  const { data: tournaments, error: tournamentError } = await supabase
    .from("tournaments")
    .select("id, title, tournament_type, entry_fee, prize_pool, registered_slots, total_slots, status")
    .order("tournament_starts_at", { ascending: false });
  if (failed("report tournaments", tournamentError)) throw new Error("Report unavailable");

  // A single PostgREST request can truncate the ledger at the server row cap.
  const transactions: { transaction_type: string; amount: number }[] = [];
  for (;;) {
    const offset = transactions.length;
    const { data, error, count } = await supabase.from("wallet_transactions")
      .select("transaction_type, amount", { count: "exact" })
      .eq("status", "completed").order("created_at").order("id").range(offset, offset + 999);
    if (failed("report ledger", error) || !data || count === null || (!data.length && count > offset)) {
      throw new Error("Ledger unavailable");
    }
    transactions.push(...data);
    if (transactions.length >= count) break;
  }

  const sumType = (type: string) =>
    transactions
      .filter((t) => t.transaction_type === type)
      .reduce((s, t) => s + t.amount, 0);

  const depositsTotal = sumType("deposit");
  const withdrawalsTotal = sumType("withdrawal");
  const entriesTotal = sumType("tournament_entry");
  const refundsTotal = sumType("refund");
  const prizesTotal = sumType("prize");
  const netRevenue = entriesTotal - refundsTotal - prizesTotal;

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
          <p className="mt-1 font-display text-3xl font-black text-brand">{formatPkr(refundsTotal)}</p>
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

      <section className="arena-panel rounded p-5">
        <h2 className="mb-3 font-display text-2xl font-bold uppercase">
          Tournament fill &amp; prize report
        </h2>
        <div className="hidden overflow-x-auto lg:block">
        <table className="min-w-[760px] w-full text-left text-sm">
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
        </div>
        <ul className="grid gap-3 lg:hidden">
          {(tournaments ?? []).map((t) => (
            <li key={`mobile-${t.id}`} className="rounded border border-arena-border bg-arena-bg p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words font-medium text-arena-text">{t.title}</p>
                  <p className="mt-1 text-sm text-arena-muted">{t.tournament_type.toUpperCase()}</p>
                </div>
                <Badge tone={statusToTone(t.status)}>{getTournamentStatusLabel(t.status)}</Badge>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-arena-border pt-3 text-sm">
                <div><dt className="text-xs text-arena-muted">Slots</dt><dd className="mt-0.5 font-mono">{t.registered_slots}/{t.total_slots}</dd></div>
                <div><dt className="text-xs text-arena-muted">Entry</dt><dd className="mt-0.5 font-mono">{formatPkr(t.entry_fee)}</dd></div>
                <div><dt className="text-xs text-arena-muted">Prize pool</dt><dd className="mt-0.5 font-mono font-semibold text-brand">{formatPkr(t.prize_pool)}</dd></div>
              </dl>
            </li>
          ))}
          {(tournaments ?? []).length === 0 && <li className="py-6 text-center text-sm text-arena-muted">No tournament report data.</li>}
        </ul>
      </section>
    </div>
  );
}
