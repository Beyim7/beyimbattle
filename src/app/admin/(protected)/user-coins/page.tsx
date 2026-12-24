import { allRows } from "@/lib/pages";
import { requireAdminContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import { UserCoinsTable } from "@/components/admin/user-coins-table";

export const metadata = {
  title: "Admin User Coins",
};

export const dynamic = "force-dynamic";

type ProfileRow = Pick<
  Tables<"profiles">,
  "id" | "username" | "full_name" | "pubg_player_name"
>;

type WalletRow = Pick<Tables<"wallets">, "user_id" | "balance" | "reserved_balance">;

const formatCoins = (amount: number) =>
  new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 }).format(amount);

export default async function AdminUserCoinsPage() {
  await requireAdminContext();
  const supabase = await createClient();

  // Independent lists, each paged to the actual API cap.
  const lists = await Promise.all([
    allRows<ProfileRow>((from, to) => supabase.from("profiles")
      .select("id, username, full_name, pubg_player_name", { count: "exact" })
      .order("id").range(from, to), 1000),
    allRows<WalletRow>((from, to) => supabase.from("wallets")
      .select("user_id, balance, reserved_balance", { count: "exact" })
      .order("user_id").range(from, to), 1000),
  ]).catch(() => null);
  if (!lists) return <LoadError />;
  const [{ data: profiles }, { data: wallets }] = lists;

  const walletByUserId = new Map(wallets.map((wallet) => [wallet.user_id, wallet]));
  const users = profiles.map((profile) => {
    const wallet = walletByUserId.get(profile.id);
    const balance = wallet?.balance ?? 0;
    const reserved = wallet?.reserved_balance ?? 0;

    return {
      ...profile,
      balance,
      reserved,
      available: balance - reserved,
    };
  });

  const totalCoins = users.reduce((total, user) => total + user.balance, 0);
  const totalReserved = users.reduce((total, user) => total + user.reserved, 0);
  const totalAvailable = totalCoins - totalReserved;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          User Coins
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Wallet coin balances for every player account. One coin equals one PKR.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Wallet totals">
        <SummaryCard label="Users" value={formatCoins(users.length)} />
        <SummaryCard label="Total Coins" value={formatCoins(totalCoins)} highlight />
        <SummaryCard label="Reserved Coins" value={formatCoins(totalReserved)} />
        <SummaryCard label="Available Coins" value={formatCoins(totalAvailable)} />
      </section>

      <UserCoinsTable users={users} />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="arena-panel rounded p-5">
      <p className="text-[11px] font-bold uppercase text-arena-muted">{label}</p>
      <p className={`mt-1 font-display text-3xl font-black ${highlight ? "text-brand" : "text-arena-text"}`}>
        {value}
      </p>
    </div>
  );
}

function LoadError() {
  return (
    <div className="arena-panel rounded border border-arena-borderStrong p-5 text-sm text-arena-text">
      User coin balances could not be loaded. Please try again later.
    </div>
  );
}
