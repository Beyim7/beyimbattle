import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { failed } from "./query-status";

type Page = {
  data: { transaction_type: string; amount: number; reference?: string }[] | null;
  error: { code?: string } | null;
  count: number | null;
};

// Preserve ledger order and arithmetic. Retain only one page, even when
// PostgREST caps responses below our requested range.
export async function sumLedgerPages(read: (from: number, to: number) => PromiseLike<Page>) {
  const totals = { entriesTotal: 0, refundsTotal: 0, prizesTotal: 0, depositsTotal: 0, withdrawalsTotal: 0 };
  let offset = 0;
  for (;;) {
    const { data, error, count } = await read(offset, offset + 999);
    if (failed("report ledger", error) || !data || count === null || (!data.length && offset < count)) {
      throw new Error("Ledger unavailable");
    }
    for (const row of data) {
      switch (row.transaction_type) {
        case "tournament_entry": totals.entriesTotal += row.amount; break;
        case "refund": totals.refundsTotal += row.amount; break;
        case "prize":
          // Preserve every legacy category. Single Match expenses have their own report.
          if (!row.reference?.startsWith("single:")) totals.prizesTotal += row.amount;
          break;
        case "deposit": totals.depositsTotal += row.amount; break;
        case "withdrawal": totals.withdrawalsTotal += row.amount; break;
      }
    }
    offset += data.length;
    if (offset >= count) return totals;
  }
}

export function ledgerTotals(db: SupabaseClient<Database>, includeTransfers: boolean) {
  const types = ["tournament_entry", "refund", "prize"];
  if (includeTransfers) types.push("deposit", "withdrawal");
  return sumLedgerPages((from, to) => db.from("wallet_transactions")
    .select("transaction_type, amount, reference", { count: "exact" })
    .eq("status", "completed").in("transaction_type", types)
    .order("created_at").order("id").range(from, to));
}
