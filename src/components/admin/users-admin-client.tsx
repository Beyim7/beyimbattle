"use client";
import { InboxTarget } from "./inbox-provider";
import { requestError } from "@/lib/query-status";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatPkr } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

interface UserRow {
  id: string;
  username: string;
  full_name: string | null;
  pubg_player_name: string | null;
  pubg_uid: string | null;
  role: string;
  balance: number;
  reserved_balance: number;
  teamNames: string[];
}

interface TeamRow {
  id: string;
  name: string;
  members: { userId: string; role: string; username: string }[];
}

export function UsersAdminClient({
  isSuperAdmin,
  currentUserId,
  users,
  teams,
}: {
  isSuperAdmin: boolean;
  currentUserId: string;
  users: UserRow[];
  teams: TeamRow[];
}) {
  const supabase = createClient();
  const router = useRouter();
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function handleRoleSave(userId: string) {
    const newRole = roleDrafts[userId];
    if (!newRole) return;
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("super_admin_set_user_role", {
        p_target_user_id: userId,
        p_role: newRole,
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setMessage("User role updated.");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  const filteredUsers = users.filter((user) => {
    const term = query.trim().toLowerCase();
    return !term || [
      user.username,
      user.full_name,
      user.pubg_player_name,
      user.pubg_uid,
      user.role,
      user.id,
      ...user.teamNames,
    ].some((value) => value?.toLowerCase().includes(term));
  });

  async function handleRemoveTeamMember(teamId: string, userId: string) {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("remove_team_member", {
        p_team_id: teamId,
        p_member_user_id: userId,
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setMessage("Team member removed.");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      {error && (
        <div role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-4 py-3 text-xs text-arena-text">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="rounded border border-brand/40 bg-brand/10 px-4 py-3 text-xs text-brand">
          {message}
        </div>
      )}

      <section className="admin-users-list arena-panel rounded p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase">User accounts</h2>
            <p className="mt-1 text-sm text-arena-muted">{filteredUsers.length} of {users.length} accounts</p>
          </div>
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search username, PUBG name, UID, team, or account ID"
            aria-label="Search user accounts"
            className="sm:max-w-sm"
          />
        </div>
        <div className="hidden overflow-x-auto lg:block">
        <table className="min-w-[900px] w-full text-left text-sm">
          <thead className="border-b border-arena-border uppercase tracking-wider text-arena-muted">
            <tr>
              <th scope="col" className="px-3 py-2.5">Player</th>
              <th scope="col" className="px-3 py-2.5">PUBG UID</th>
              <th scope="col" className="px-3 py-2.5 text-right">Wallet</th>
              <th scope="col" className="px-3 py-2.5">Role</th>
              {isSuperAdmin && <th scope="col" className="px-3 py-2.5">Role Control</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-arena-border">
            {filteredUsers.map((u) => (
              <tr key={u.id}>
                <td className="px-3 py-2.5">
                  <InboxTarget kind="player" id={u.id} />
                  <p className="font-bold text-arena-text">
                    {u.pubg_player_name || u.full_name || u.username}
                  </p>
                  <p className="font-mono text-arena-muted">@{u.username}</p>
                  <p className="mt-0.5 max-w-72 truncate text-xs text-arena-muted">
                    {u.teamNames.length ? `Teams · ${u.teamNames.join(", ")}` : "No team roster"}
                  </p>
                  <p className="mt-0.5 break-all font-mono text-[10px] text-arena-muted">ID · {u.id}</p>
                </td>
                <td className="px-3 py-2.5 font-mono text-arena-muted">
                  {u.pubg_uid ?? "Not set"}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-brand">
                  {formatPkr(u.balance)}
                </td>
                <td className="px-3 py-2.5">
                  <Badge tone={u.role === "player" ? "neutral" : "brand"}>
                    {u.role}
                  </Badge>
                </td>
                {isSuperAdmin && (
                  <td className="px-3 py-2.5">
                    {u.id === currentUserId || u.role === "super_admin" ? (
                      <span className="text-arena-muted">Protected</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Select
                          value={roleDrafts[u.id] ?? u.role}
                          onChange={(e) =>
                            setRoleDrafts((prev) => ({
                              ...prev,
                              [u.id]: e.target.value,
                            }))
                          }
                          className="w-32"
                        >
                          <option value="player">player</option>
                          <option value="moderator">moderator</option>
                          <option value="admin">admin</option>
                        </Select>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={loading} loading={loading}
                          onClick={() => handleRoleSave(u.id)}
                        >
                          Set
                        </Button>
                      </div>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {filteredUsers.length === 0 && (
              <tr><td colSpan={isSuperAdmin ? 5 : 4} className="px-4 py-10 text-center text-arena-muted">No accounts match that search.</td></tr>
            )}
          </tbody>
        </table>
        </div>

        <ul className="grid gap-3 lg:hidden">
          {filteredUsers.map((u) => (
            <li key={`mobile-${u.id}`} className="rounded border border-arena-border bg-arena-bg p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words font-semibold text-arena-text"><InboxTarget kind="player" id={u.id} />{u.pubg_player_name || u.full_name || u.username}</p>
                  <p className="text-sm text-arena-muted">@{u.username}</p>
                  <p className="mt-1 text-xs text-arena-muted">Teams · {u.teamNames.length ? u.teamNames.join(", ") : "None"}</p>
                  <p className="mt-1 break-all font-mono text-[10px] text-arena-muted">{u.id}</p>
                </div>
                <Badge tone={u.role === "player" ? "neutral" : "brand"}>{u.role}</Badge>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-arena-border pt-3 text-sm">
                <div><dt className="text-xs text-arena-muted">PUBG UID</dt><dd className="mt-0.5 break-all font-mono text-arena-text">{u.pubg_uid || "Not set"}</dd></div>
                <div><dt className="text-xs text-arena-muted">Wallet balance</dt><dd className="mt-0.5 font-mono font-semibold text-brand">{formatPkr(u.balance)}</dd></div>
                <div><dt className="text-xs text-arena-muted">Reserved</dt><dd className="mt-0.5 font-mono text-arena-muted">{formatPkr(u.reserved_balance)}</dd></div>
              </dl>
              {isSuperAdmin && (
                <div className="mt-3 border-t border-arena-border pt-3">
                  {u.id === currentUserId || u.role === "super_admin" ? (
                    <p className="text-sm text-arena-muted">Role control · Protected account</p>
                  ) : (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Select
                        aria-label={`Role for @${u.username}`}
                        value={roleDrafts[u.id] ?? u.role}
                        onChange={(e) => setRoleDrafts((prev) => ({ ...prev, [u.id]: e.target.value }))}
                      >
                        <option value="player">Player</option>
                        <option value="moderator">Moderator</option>
                        <option value="admin">Admin</option>
                      </Select>
                      <Button size="sm" variant="secondary" className="sm:shrink-0" disabled={loading} loading={loading} onClick={() => handleRoleSave(u.id)}>Save role</Button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
          {filteredUsers.length === 0 && <li className="py-8 text-center text-sm text-arena-muted">No accounts match that search.</li>}
        </ul>
      </section>

      <section className="arena-panel rounded p-5 space-y-3">
        <h2 className="font-display text-2xl font-bold uppercase">
          Teams ({teams.length})
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {teams.map((tm) => (
            <div
              key={tm.id}
              className="rounded border border-arena-border bg-arena-bg p-4 text-xs space-y-2"
            >
              <p className="font-display text-lg font-bold uppercase text-brand">
                <InboxTarget kind="team" id={tm.id} />
                {tm.name} ({tm.members.length}/4)
              </p>
              <ul className="space-y-1">
                {tm.members.map((m) => (
                  <li key={m.userId} className="flex items-center justify-between">
                    <span>
                      @{m.username} ({m.role})
                    </span>
                    {m.role !== "leader" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={loading} loading={loading}
                        onClick={() => handleRemoveTeamMember(tm.id, m.userId)}
                      >
                        Remove
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
