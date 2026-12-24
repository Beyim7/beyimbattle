"use client";
import { requestError } from "@/lib/query-status";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";

interface Entry {
  id: string;
  tournament_id: string;
  tournamentTitle: string;
  display_name: string;
  mode: string;
  matches_played: number;
  wins: number;
  kills: number;
  total_points: number;
  achievements: unknown;
}

export function LeaderboardAdminClient({
  tournaments,
  entries,
}: {
  tournaments: { id: string; title: string }[];
  entries: Entry[];
}) {
  const supabase = createClient();
  const router = useRouter();
  const [selectedTourId, setSelectedTourId] = useState(tournaments[0]?.id ?? "");
  const [achInputs, setAchInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleRecalculate() {
    if (!selectedTourId) return;
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc(
        "recalculate_tournament_leaderboard",
        { p_tournament_id: selectedTourId }
      );
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setMessage("Leaderboard recalculated from verified match results.");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveAchievements(entryId: string) {
    const raw = achInputs[entryId] ?? "";
    const list = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc(
        "admin_update_leaderboard_achievement",
        { p_entry_id: entryId, p_achievements: list }
      );
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setMessage("Achievements updated.");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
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

      <div className="arena-panel flex flex-wrap items-end gap-3 rounded p-5">
        <div className="flex-1 min-w-[240px]">
          <label
            htmlFor="recalc-tour"
            className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-arena-muted"
          >
            Recalculate Tournament Standings
          </label>
          <Select
            id="recalc-tour"
            value={selectedTourId}
            onChange={(e) => setSelectedTourId(e.target.value)}
          >
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </Select>
        </div>
        <Button
          variant="primary"
          onClick={handleRecalculate}
          disabled={loading || !selectedTourId} loading={loading}
        >
          Recalculate Now
        </Button>
      </div>

      <div className="hidden overflow-x-auto arena-panel rounded lg:block">
        <table className="min-w-[900px] w-full text-left text-sm">
          <thead className="border-b border-arena-border uppercase tracking-wider text-arena-muted">
            <tr>
              <th scope="col" className="px-4 py-3">Competitor</th>
              <th scope="col" className="px-4 py-3">Tournament</th>
              <th scope="col" className="px-4 py-3 text-right">Pts</th>
              <th scope="col" className="px-4 py-3">Achievements (comma-separated)</th>
              <th scope="col" className="px-4 py-3">Save</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-arena-border">
            {entries.map((row) => {
              const currentAch = Array.isArray(row.achievements)
                ? (row.achievements as string[])
                : [];
              return (
                <tr key={row.id}>
                  <td className="px-4 py-3 font-bold text-arena-text">
                    {row.display_name}
                    <div className="mt-1 flex flex-wrap gap-1">
                      {currentAch.map((a, i) => (
                        <Badge key={i} tone="brand">
                          {a}
                        </Badge>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-arena-muted">
                    {row.tournamentTitle} ({row.mode})
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-brand">
                    {row.total_points}
                  </td>
                  <td className="px-4 py-3">
                    <Input
                      value={achInputs[row.id] ?? currentAch.join(", ")}
                      onChange={(e) =>
                        setAchInputs((prev) => ({
                          ...prev,
                          [row.id]: e.target.value,
                        }))
                      }
                      placeholder="Champion, MVP, Top Fragger"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={loading} loading={loading}
                      onClick={() => handleSaveAchievements(row.id)}
                    >
                      Save
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 lg:hidden">
        {entries.map((row) => {
          const currentAch = Array.isArray(row.achievements)
            ? (row.achievements as string[])
            : [];
          return (
            <article key={`mobile-${row.id}`} className="arena-panel p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="break-words font-semibold text-arena-text">{row.display_name}</h3>
                  <p className="mt-1 text-sm text-arena-muted">{row.tournamentTitle} · {row.mode}</p>
                </div>
                <p className="shrink-0 font-mono text-lg font-semibold text-brand">{row.total_points}<span className="ml-1 text-xs font-normal text-arena-muted">pts</span></p>
              </div>
              {currentAch.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {currentAch.map((achievement, index) => <Badge key={index} tone="brand">{achievement}</Badge>)}
                </div>
              )}
              <div className="mt-4 grid grid-cols-[1fr_auto] gap-2 border-t border-arena-border pt-3">
                <Input
                  aria-label={`Achievements for ${row.display_name}`}
                  value={achInputs[row.id] ?? currentAch.join(", ")}
                  onChange={(event) => setAchInputs((prev) => ({ ...prev, [row.id]: event.target.value }))}
                  placeholder="Champion, MVP, Top Fragger"
                />
                <Button size="sm" variant="secondary" disabled={loading} loading={loading} onClick={() => handleSaveAchievements(row.id)}>Save</Button>
              </div>
              <p className="mt-2 text-xs text-arena-muted">{row.matches_played} matches · {row.wins} wins · {row.kills} kills</p>
            </article>
          );
        })}
        {entries.length === 0 && <p className="arena-panel p-6 text-center text-sm text-arena-muted">No leaderboard entries for this selection.</p>}
      </div>
    </div>
  );
}
