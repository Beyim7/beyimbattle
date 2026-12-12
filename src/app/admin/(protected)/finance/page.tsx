import { createClient } from "@/lib/supabase/server";
import { getSignedStorageUrl } from "@/lib/storage";
import { FinanceAdminClient } from "@/components/admin/finance-admin-client";

export const metadata = {
  title: "Admin Deposits & Wallet",
};

export const dynamic = "force-dynamic";

export default async function AdminFinancePage() {
  const supabase = await createClient();

  const [{ data: deposits }, { data: withdrawals }, { data: transactions }, { data: users }] =
    await Promise.all([
      supabase
        .from("deposit_requests")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(60),
      supabase
        .from("withdrawal_requests")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(60),
      supabase
        .from("wallet_transactions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("profiles")
        .select("id, username, pubg_player_name")
        .order("username", { ascending: true }),
    ]);

  const userMap = new Map((users ?? []).map((u) => [u.id, u]));

  const depositsWithUrls = await Promise.all(
    (deposits ?? []).map(async (d) => ({
      ...d,
      username: userMap.get(d.user_id)?.username ?? d.user_id.slice(0, 8),
      receiptSignedUrl: await getSignedStorageUrl("payment-receipts", d.receipt_path, 600),
    }))
  );

  return (
    <div className="admin-page space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Deposits, Withdrawals &amp; Ledger
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Inspect private payment receipts via signed URLs, review Easypaisa/JazzCash requests, record payout references, and perform audited ledger adjustments.
        </p>
      </div>

      <FinanceAdminClient
        deposits={depositsWithUrls}
        withdrawals={(withdrawals ?? []).map((w) => ({
          ...w,
          username: userMap.get(w.user_id)?.username ?? w.user_id.slice(0, 8),
        }))}
        transactions={(transactions ?? []).map((t) => ({
          ...t,
          username: userMap.get(t.user_id)?.username ?? t.user_id.slice(0, 8),
        }))}
        users={users ?? []}
      />
    </div>
  );
}
