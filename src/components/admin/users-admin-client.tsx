"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatPkr } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";

interface UserRow {
  id: string;
  username: string;
  pubg_player_name: string | null;
  pubg_uid: string | null;
  role: string;
  balance: number;
  reserved_balance: number;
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
        setError(rpcErr.message);
        return;
      }
      setMessage("User role updated.");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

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
        setError(rpcErr.message);
        return;
      }
      setMessage("Team member removed.");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      {error && (
        <div role="alert" className="rounded border border-red-500/40 bg-red-950/50 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="rounded border border-brand/40 bg-brand/10 px-4 py-3 text-xs text-brand">
          {message}
        </div>
      )}

      <section className="arena-panel overflow-x-auto rounded p-5">
        <h2 className="mb-3 font-display text-2xl font-bold uppercase">
          Registered Users ({users.length})
        </h2>
        <table className="w-full text-left text-xs">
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
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-3 py-2.5">
                  <p className="font-bold text-arena-text">
                    {u.pubg_player_name || u.username}
                  </p>
                  <p className="font-mono text-arena-muted">@{u.username}</p>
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
                          disabled={loading}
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
          </tbody>
        </table>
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
                        disabled={loading}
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
