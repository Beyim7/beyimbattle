import { requireAdminContext } from "@/lib/auth";
import { allRows } from "@/lib/pages";
import { failed } from "@/lib/query-status";
import { createClient } from "@/lib/supabase/server";
import { FinanceAdminClient } from "@/components/admin/finance-admin-client";

export const metadata = {
  title: "Admin Deposits & Wallet",
};

export const dynamic = "force-dynamic";

export default async function AdminFinancePage() {
  const viewer = await requireAdminContext();
  const supabase = await createClient();

  const [{ data: deposits, error: depositsError }, { data: withdrawals, error: withdrawalsError }, { data: transactions, error: transactionsError }, { data: users, error: usersError }] =
    await Promise.all([
      allRows((from,to) => supabase
        .from("deposit_requests")
        .select("id,amount,payment_method,status,transaction_reference,created_at,user_id,sender_account_reference,receipt_path", {count:"exact"})
        .order("created_at", { ascending: false })
        .order("id").range(from,to)),
      allRows((from,to) => supabase
        .from("withdrawal_requests")
        .select("id,amount,payment_method,status,recipient_account_details,payout_reference,user_id,created_at", {count:"exact"})
        .order("created_at", { ascending: false })
        .order("id").range(from,to)),
      allRows((from,to) => supabase
        .from("wallet_transactions")
        .select("id,transaction_type,amount,status,balance_after,description,created_at,user_id,reference", {count:"exact"})
        .order("created_at", { ascending: false })
        .order("id").range(from,to)),
      supabase
        .from("profiles")
        .select("id, username, pubg_player_name")
        .order("username", { ascending: true }),
    ]);
  if (failed("finance read", depositsError || withdrawalsError || transactionsError || usersError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  const userMap = new Map((users ?? []).map((u) => [u.id, u]));

  const depositsWithUrls = (deposits ?? []).map(({receipt_path, user_id, ...d}) => ({
    ...d,
    isOwn: user_id === viewer.user.id,
    username: userMap.get(user_id)?.username ?? user_id.slice(0, 8),
    receiptSignedUrl: receipt_path ? "/api/admin/receipt?id=" + encodeURIComponent(d.id) : null,
  }));

  return (
    <div className="space-y-6">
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
        transactions={(transactions ?? []).map(({ reference, ...t }) => ({
          ...t,
          prizeSource: t.transaction_type !== "prize" ? undefined
            : reference.startsWith("single:") ? "Single Match"
            : reference.startsWith("prize:") ? "Tournament"
            : reference.startsWith("tournament-payout:manual-coins:") ? "Manual Coins" : undefined,
          username: userMap.get(t.user_id)?.username ?? t.user_id.slice(0, 8),
        }))}
        users={users ?? []}
      />
    </div>
  );
}
