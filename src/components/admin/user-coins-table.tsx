"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

const PAGE_SIZE = 20;

const formatCoins = (amount: number) =>
  new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 }).format(amount);

type UserCoinRow = {
  id: string;
  username: string | null;
  full_name: string | null;
  pubg_player_name: string | null;
  balance: number;
  reserved: number;
  available: number;
};

export function UserCoinsTable({ users }: { users: UserCoinRow[] }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const filteredUsers = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return users;
    return users.filter((user) =>
      [user.username, user.full_name, user.pubg_player_name, user.id]
        .some((value) => value?.toLowerCase().includes(normalized))
    );
  }, [query, users]);
  const pageCount = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageUsers = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredUsers.slice(start, start + PAGE_SIZE);
  }, [currentPage, filteredUsers]);
  const firstVisible = filteredUsers.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastVisible = Math.min(currentPage * PAGE_SIZE, filteredUsers.length);

  return (
    <section className="admin-user-coins-list arena-panel rounded p-5" aria-labelledby="user-coins-list-title">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="user-coins-list-title" className="font-display text-xl font-semibold tracking-tight">
            All user wallets
          </h2>
          <p className="mt-1 text-sm text-arena-muted">
            Reserved coins count toward total balance, but are not currently available to spend.
          </p>
        </div>
        <p className="shrink-0 text-sm text-arena-muted">
          {formatCoins(filteredUsers.length)} of {formatCoins(users.length)} accounts
        </p>
      </div>

      <label className="relative mb-4 block">
        <span className="sr-only">Find a user by name, PUBG name, or account ID</span>
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-arena-subtle" />
        <Input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
          placeholder="Find a user by username, PUBG name, or account ID"
          className="pl-10"
          type="search"
        />
      </label>

      {filteredUsers.length === 0 ? (
        <p className="rounded-control border border-dashed border-arena-border px-4 py-8 text-center text-sm text-arena-muted">
          {users.length === 0 ? "No user profiles found." : "No accounts match that search."}
        </p>
      ) : (
        <>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[680px] text-left text-sm">
              <caption className="sr-only">Wallet coin balances by user account</caption>
              <thead className="border-b border-arena-border text-xs font-medium text-arena-muted">
                <tr>
                  <th scope="col" className="px-3 py-3">Account</th>
                  <th scope="col" className="px-3 py-3">PUBG name</th>
                  <th scope="col" className="px-3 py-3 text-right">Total</th>
                  <th scope="col" className="px-3 py-3 text-right">Reserved</th>
                  <th scope="col" className="px-3 py-3 text-right">Available</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-arena-border">
                {pageUsers.map((user) => (
                  <tr key={user.id} className="transition-colors hover:bg-arena-elevated/50">
                    <td className="max-w-64 px-3 py-3">
                      <p className="truncate font-medium text-arena-text">
                        {user.full_name || user.username || "Unnamed user"}
                        {user.username && user.full_name && <span className="ml-2 text-arena-muted">@{user.username}</span>}
                      </p>
                      <p className="mt-0.5 break-all font-mono text-xs text-arena-subtle">{user.id}</p>
                    </td>
                    <td className="px-3 py-3 text-arena-muted">{user.pubg_player_name || "Not set"}</td>
                    <td className="px-3 py-3 text-right font-mono font-semibold text-arena-text">{formatCoins(user.balance)}</td>
                    <td className="px-3 py-3 text-right font-mono text-arena-muted">{formatCoins(user.reserved)}</td>
                    <td className="px-3 py-3 text-right font-mono font-semibold text-brand">{formatCoins(user.available)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="grid gap-3 lg:hidden">
            {pageUsers.map((user) => (
              <li key={user.id} className="rounded-panel border border-arena-border bg-arena-bg p-4">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-arena-text">
                      {user.full_name || user.username || "Unnamed user"}
                    </p>
                    {user.username && <p className="text-sm text-arena-muted">@{user.username}</p>}
                    <p className="mt-1 break-all font-mono text-[11px] text-arena-subtle">Account · {user.id}</p>
                    <p className="mt-2 text-sm text-arena-muted">PUBG · {user.pubg_player_name || "Not set"}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs text-arena-muted">Total coins</p>
                    <p className="font-mono text-lg font-semibold text-arena-text">{formatCoins(user.balance)}</p>
                  </div>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-arena-border pt-3 text-sm">
                  <div>
                    <dt className="text-xs text-arena-muted">Reserved</dt>
                    <dd className="mt-0.5 font-mono text-arena-text">{formatCoins(user.reserved)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-arena-muted">Available</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-brand">{formatCoins(user.available)}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-col gap-3 border-t border-arena-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p role="status" aria-live="polite" className="text-sm text-arena-muted">
              Showing {formatCoins(firstVisible)}–{formatCoins(lastVisible)} of {formatCoins(filteredUsers.length)} accounts
            </p>
            <nav aria-label="User wallet pages" className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage(currentPage - 1)}
                disabled={currentPage <= 1}
                aria-label="Previous page"
                className="min-h-11 rounded-control border border-arena-border bg-arena-surface px-4 text-sm font-medium text-arena-text transition-colors hover:border-brand/50 hover:bg-arena-elevated disabled:cursor-not-allowed disabled:opacity-45"
              >
                Previous
              </button>
              <span aria-current="page" className="min-w-20 text-center text-sm font-medium text-arena-text">
                {currentPage} / {pageCount}
              </span>
              <button
                type="button"
                onClick={() => setPage(currentPage + 1)}
                disabled={currentPage >= pageCount}
                aria-label="Next page"
                className="min-h-11 rounded-control border border-arena-border bg-arena-surface px-4 text-sm font-medium text-arena-text transition-colors hover:border-brand/50 hover:bg-arena-elevated disabled:cursor-not-allowed disabled:opacity-45"
              >
                Next
              </button>
            </nav>
          </div>
        </>
      )}
    </section>
  );
}
