import { requireAdminContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";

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
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          User Coins
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Wallet coin balances for every player account. One coin equals one PKR.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-3" aria-label="Wallet totals">
        <SummaryCard label="Users" value={formatCoins(users.length)} />
        <SummaryCard label="Total Coins" value={formatCoins(totalCoins)} highlight />
        <SummaryCard label="Available Coins" value={formatCoins(totalAvailable)} />
      </section>

      <section className="arena-panel overflow-x-auto rounded p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold uppercase">All User Wallets</h2>
            <p className="mt-1 text-xs text-arena-muted">
              Reserved coins are included in the total balance but are not currently available to spend.
            </p>
          </div>
          <p className="font-mono text-xs text-arena-muted">
            {formatCoins(totalReserved)} coins reserved
          </p>
        </div>

        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-arena-border uppercase tracking-wider text-arena-muted">
            <tr>
              <th scope="col" className="px-3 py-2.5">User</th>
              <th scope="col" className="px-3 py-2.5">PUBG Name</th>
              <th scope="col" className="px-3 py-2.5 text-right">Total Coins</th>
              <th scope="col" className="px-3 py-2.5 text-right">Reserved</th>
              <th scope="col" className="px-3 py-2.5 text-right">Available</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-arena-border">
            {users.map((user) => (
              <tr key={user.id}>
                <td className="px-3 py-3">
                  <p className="font-bold">{user.username || user.full_name || "Unnamed user"}</p>
                  <p className="mt-0.5 font-mono text-[10px] text-arena-muted">
                    {user.id}
                  </p>
                </td>
                <td className="px-3 py-3 text-arena-muted">
                  {user.pubg_player_name || "—"}
                </td>
                <td className="px-3 py-3 text-right font-mono font-bold text-brand">
                  {formatCoins(user.balance)}
                </td>
                <td className="px-3 py-3 text-right font-mono text-arena-muted">
                  {formatCoins(user.reserved)}
                </td>
                <td className="px-3 py-3 text-right font-mono">
                  {formatCoins(user.available)}
                </td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-arena-muted">
                  No user profiles found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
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
