"use client";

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
        setError(rpcErr.message);
        return;
      }
      setMessage("Leaderboard recalculated from verified match results.");
      router.refresh();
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
        setError(rpcErr.message);
        return;
      }
      setMessage("Achievements updated.");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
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
          disabled={loading || !selectedTourId}
        >
          Recalculate Now
        </Button>
      </div>

      <div className="arena-panel overflow-x-auto rounded">
        <table className="w-full text-left text-xs">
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
                      disabled={loading}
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
    </div>
  );
}
