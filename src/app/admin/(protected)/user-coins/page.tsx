import { requireAdminContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import { UserCoinsTable } from "@/components/admin/user-coins-table";

export const metadata = {
  title: "Admin User Coins",
};

export const dynamic = "force-dynamic";

const PAGE_SIZE = 1000;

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

  // Read in pages so this screen can include users beyond the API's default row limit.
  const profiles: ProfileRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, username, full_name, pubg_player_name")
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      return <LoadError />;
    }

    profiles.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE_SIZE) break;
  }

  const wallets: WalletRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("wallets")
      .select("user_id, balance, reserved_balance")
      .order("user_id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      return <LoadError />;
    }

    wallets.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE_SIZE) break;
  }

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
    <div className="admin-page space-y-6">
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
    <div className="arena-panel rounded border border-red-500/30 p-5 text-sm text-red-300">
      User coin balances could not be loaded. Please try again later.
    </div>
  );
}
