import { requirePlayerContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { WalletManager } from "@/components/dashboard/wallet-manager";

export const metadata = {
  title: "PKR Wallet",
};

export const dynamic = "force-dynamic";

export default async function DashboardWalletPage() {
  const viewer = await requirePlayerContext();
  const supabase = await createClient();

  const [
    { data: wallet },
    { data: instructions },
    { data: deposits },
    { data: withdrawals },
    { data: transactions },
  ] = await Promise.all([
    supabase
      .from("wallets")
      .select("*")
      .eq("user_id", viewer.user.id)
      .maybeSingle(),
    supabase.rpc("get_payment_instructions"),
    supabase
      .from("deposit_requests")
      .select("*")
      .eq("user_id", viewer.user.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("withdrawal_requests")
      .select("*")
      .eq("user_id", viewer.user.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("wallet_transactions")
      .select("*")
      .eq("user_id", viewer.user.id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const paymentConfig = (instructions ?? {
    easypaisa_title: null,
    easypaisa_account: null,
    jazzcash_title: null,
    jazzcash_account: null,
    min_deposit: 100,
    max_deposit: 1000000,
    min_withdrawal: 100,
    max_withdrawal: 1000000,
    deposits_enabled: false,
    withdrawals_enabled: false,
  }) as {
    easypaisa_title: string | null;
    easypaisa_account: string | null;
    jazzcash_title: string | null;
    jazzcash_account: string | null;
    min_deposit: number;
    max_deposit: number;
    min_withdrawal: number;
    max_withdrawal: number;
    deposits_enabled: boolean;
    withdrawals_enabled: boolean;
  };

  return (
    <div className="player-page space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          PKR Wallet &amp; Ledger
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          1 Coin = 1 PKR. Deposit via Easypaisa or JazzCash with receipt verification, or withdraw tournament winnings.
        </p>
      </div>

      <WalletManager
        balance={wallet?.balance ?? 0}
        reservedBalance={wallet?.reserved_balance ?? 0}
        paymentConfig={paymentConfig}
        deposits={deposits ?? []}
        withdrawals={withdrawals ?? []}
        transactions={transactions ?? []}
      />
    </div>
  );
}
