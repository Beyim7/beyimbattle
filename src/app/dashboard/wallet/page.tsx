import { viewerWallet } from "@/lib/viewer-wallet";
import { paymentInstructions } from "@/lib/validations";
import { failed } from "@/lib/query-status";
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
    { data: wallet, error: walletError },
    { data: instructions, error: instructionsError },
    { data: deposits, error: depositsError },
    { data: withdrawals, error: withdrawalsError },
    { data: transactions, error: transactionsError },
  ] = await Promise.all([
    viewerWallet(viewer.user.id),
    supabase.rpc("get_payment_instructions"),
    supabase
      .from("deposit_requests")
      .select("id,amount,payment_method,status,transaction_reference,created_at,admin_note")
      .eq("user_id", viewer.user.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("withdrawal_requests")
      .select("id,amount,payment_method,status,recipient_account_details,payout_reference,admin_note")
      .eq("user_id", viewer.user.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("wallet_transactions")
      .select("id,transaction_type,amount,status,balance_after,description,created_at")
      .eq("user_id", viewer.user.id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  if (failed("wallet read", walletError || instructionsError || depositsError || withdrawalsError || transactionsError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  const settings = paymentInstructions.safeParse(instructions);
  if (!settings.success || !wallet) throw new Error("Wallet or payment settings unavailable");
  const paymentConfig = settings.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          PKR Wallet &amp; Ledger
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          1 Coin = 1 PKR. Deposit via Easypaisa or JazzCash with receipt verification, or withdraw tournament winnings. Manual review within 24 hours. Withdrawal fee is 0 PKR.
        </p>
      </div>

      <WalletManager
        balance={wallet.balance}
        reservedBalance={wallet.reserved_balance}
        paymentConfig={paymentConfig}
        deposits={deposits ?? []}
        withdrawals={withdrawals ?? []}
        transactions={transactions ?? []}
      />
    </div>
  );
}
