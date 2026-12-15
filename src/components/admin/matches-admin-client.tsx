"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatDatePkt, PUBG_MAPS } from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";

interface MatchRow {
  id: string;
  tournament_id: string;
  match_number: number;
  title: string;
  map_name: string;
  scheduled_at: string;
  credentials_release_at: string;
  status: string;
  tournamentTitle: string;
}

interface ResultRow {
  match_id: string;
  registration_id: string;
  placement: number;
  kills: number;
  total_points: number;
  is_verified: boolean;
}

function toLocalInput(iso?: string, addMinutes = 0) {
  const d = iso ? new Date(iso) : new Date(Date.now() + addMinutes * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function MatchesAdminClient({
  tournaments,
  matches,
  regsByTournament,
  existingResults,
}: {
  tournaments: { id: string; title: string; map_name: string; status: string }[];
  matches: MatchRow[];
  regsByTournament: Record<string, { registrationId: string; label: string }[]>;
  existingResults: ResultRow[];
}) {
  const supabase = createClient();
  const router = useRouter();

  const [tournamentId, setTournamentId] = useState(tournaments[0]?.id ?? "");
  const [matchNumber, setMatchNumber] = useState("1");
  const [title, setTitle] = useState("Lobby Match 1");
  const [mapName, setMapName] = useState(tournaments[0]?.map_name ?? "Erangel");
  const [scheduledAt, setScheduledAt] = useState(toLocalInput(undefined, 120));
  const [releaseAt, setReleaseAt] = useState(toLocalInput(undefined, 105));
  const [matchStatus, setMatchStatus] = useState("scheduled");

  // Room credentials panel
  const [credMatchId, setCredMatchId] = useState<string | null>(null);
  const [roomId, setRoomId] = useState("");
  const [roomPassword, setRoomPassword] = useState("");
  const [notifyPlayers, setNotifyPlayers] = useState(true);

  // Results panel
  const [resultsMatch, setResultsMatch] = useState<MatchRow | null>(null);
  const [scores, setScores] = useState<
    Record<string, { placement: string; kills: string }>
  >({});

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function handleSaveMatch(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_save_match", {
        p_match_id: null as unknown as string,
        p_tournament_id: tournamentId,
        p_match_number: Math.trunc(Number(matchNumber) || 1),
        p_title: title.trim(),
        p_map_name: mapName,
        p_scheduled_at: new Date(scheduledAt).toISOString(),
        p_credentials_release_at: new Date(releaseAt).toISOString(),
        p_status: matchStatus,
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setMessage("Match scheduled!");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSetCreds(e: React.FormEvent) {
    e.preventDefault();
    if (!credMatchId) return;
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_set_match_credentials", {
        p_match_id: credMatchId,
        p_room_id: roomId.trim(),
        p_room_password: roomPassword.trim(),
        p_notify: notifyPlayers,
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setMessage("Room credentials saved.");
      setCredMatchId(null);
      setRoomId("");
      setRoomPassword("");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function handleAssignParticipants(matchId: string) {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { data, error: rpcErr } = await supabase.rpc(
        "admin_assign_match_participants",
        { p_match_id: matchId }
      );
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setMessage(`Assigned ${data ?? 0} confirmed participants to match slots.`);
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  function openResultsPanel(m: MatchRow) {
    setResultsMatch(m);
    const participants = regsByTournament[m.tournament_id] ?? [];
    const init: Record<string, { placement: string; kills: string }> = {};
    participants.forEach((p, idx) => {
      const prev = existingResults.find(
        (er) => er.match_id === m.id && er.registration_id === p.registrationId
      );
      init[p.registrationId] = {
        placement: String(prev?.placement ?? idx + 1),
        kills: String(prev?.kills ?? 0),
      };
    });
    setScores(init);
  }

  async function handleSubmitResults(publish: boolean) {
    if (!resultsMatch) return;
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const payload = Object.entries(scores).map(([registrationId, val]) => ({
        registration_id: registrationId,
        placement: Math.max(1, Math.trunc(Number(val.placement) || 1)),
        kills: Math.max(0, Math.trunc(Number(val.kills) || 0)),
      }));

      const { error: rpcErr } = await supabase.rpc("admin_submit_match_results", {
        p_match_id: resultsMatch.id,
        p_results: payload,
        p_publish: publish,
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setMessage(
        publish
          ? "Match results published and leaderboard recalculated!"
          : "Draft match results saved."
      );
      setResultsMatch(null);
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

      {/* Create Match */}
      <form onSubmit={handleSaveMatch} className="arena-panel space-y-4 rounded p-6">
        <h2 className="font-display text-2xl font-bold uppercase">
          Schedule New Match
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <Label htmlFor="m-tour">Tournament</Label>
            <Select
              id="m-tour"
              required
              value={tournamentId}
              onChange={(e) => setTournamentId(e.target.value)}
            >
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="m-num">Match #</Label>
            <Input
              id="m-num"
              type="number"
              min={1}
              required
              value={matchNumber}
              onChange={(e) => setMatchNumber(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="m-map">Map</Label>
            <Select id="m-map" value={mapName} onChange={(e) => setMapName(e.target.value)}>
              {PUBG_MAPS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor="m-title">Match Title</Label>
            <Input
              id="m-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="m-sched">Match Start</Label>
            <Input
              id="m-sched"
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="m-rel">Room Credentials Release</Label>
            <Input
              id="m-rel"
              type="datetime-local"
              required
              value={releaseAt}
              onChange={(e) => setReleaseAt(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="m-st">Status</Label>
            <Select
              id="m-st"
              value={matchStatus}
              onChange={(e) => setMatchStatus(e.target.value)}
            >
              <option value="scheduled">Scheduled</option>
              <option value="live">Live</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </div>
        </div>

        <Button type="submit" variant="primary" disabled={loading || !tournamentId} loading={loading}>
          Schedule Match
        </Button>
      </form>

      {/* Room Credentials Editor */}
      {credMatchId && (
        <form onSubmit={handleSetCreds} className="arena-panel space-y-4 rounded border-brand/50 p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold uppercase text-brand">
              Set Room ID &amp; Password
            </h2>
            <Button type="button" size="sm" variant="ghost" onClick={() => setCredMatchId(null)}>
              Close
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="cred-id">PUBG Room ID</Label>
              <Input
                id="cred-id"
                required
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                placeholder="8472910"
              />
            </div>
            <div>
              <Label htmlFor="cred-pw">Room Password</Label>
              <Input
                id="cred-pw"
                required
                value={roomPassword}
                onChange={(e) => setRoomPassword(e.target.value)}
                placeholder="BEYIM2026"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={notifyPlayers}
              onChange={(e) => setNotifyPlayers(e.target.checked)}
            />
            Send in-app notification to confirmed participants
          </label>
          <div>
            <Button type="submit" variant="primary" disabled={loading} loading={loading}>
              Save Room Credentials
            </Button>
          </div>
        </form>
      )}

      {/* Results Submission */}
      {resultsMatch && (
        <section className="arena-panel space-y-4 rounded border-brand/50 p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-bold uppercase text-brand">
                Submit Results: {resultsMatch.tournamentTitle} — {resultsMatch.title}
              </h2>
              <p className="text-xs text-arena-muted">
                Enter placement rank and eliminations. Points and leaderboards compute automatically on the server.
              </p>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => setResultsMatch(null)}>
              Close
            </Button>
          </div>

          {(regsByTournament[resultsMatch.tournament_id] ?? []).length === 0 ? (
            <p className="text-xs text-arena-muted">
              No confirmed participants found for this tournament yet.
            </p>
          ) : (
            <>
              <div className="space-y-2">
                {(regsByTournament[resultsMatch.tournament_id] ?? []).map((p) => (
                  <div
                    key={p.registrationId}
                    className="grid items-center gap-3 rounded border border-arena-border bg-arena-bg px-3 py-2.5 sm:grid-cols-3"
                  >
                    <span className="text-sm font-bold">{p.label}</span>
                    <div className="flex items-center gap-2">
                      <Label htmlFor={`pl-${p.registrationId}`} className="mb-0 w-24">
                        Rank #
                      </Label>
                      <Input
                        id={`pl-${p.registrationId}`}
                        type="number"
                        min={1}
                        value={scores[p.registrationId]?.placement ?? "1"}
                        onChange={(e) =>
                          setScores((prev) => ({
                            ...prev,
                            [p.registrationId]: {
                              placement: e.target.value,
                              kills: prev[p.registrationId]?.kills ?? "0",
                            },
                          }))
                        }
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Label htmlFor={`kl-${p.registrationId}`} className="mb-0 w-20">
                        Kills
                      </Label>
                      <Input
                        id={`kl-${p.registrationId}`}
                        type="number"
                        min={0}
                        value={scores[p.registrationId]?.kills ?? "0"}
                        onChange={(e) =>
                          setScores((prev) => ({
                            ...prev,
                            [p.registrationId]: {
                              placement: prev[p.registrationId]?.placement ?? "1",
                              kills: e.target.value,
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  variant="primary"
                  disabled={loading} loading={loading}
                  onClick={() => handleSubmitResults(true)}
                >
                  Verify &amp; Publish to Leaderboard
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={loading} loading={loading}
                  onClick={() => handleSubmitResults(false)}
                >
                  Save Draft
                </Button>
              </div>
            </>
          )}
        </section>
      )}

      {/* Matches List */}
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-bold uppercase">
          Scheduled Matches ({matches.length})
        </h2>
        {matches.map((m) => (
          <div
            key={m.id}
            className="arena-panel flex flex-wrap items-center justify-between gap-4 rounded p-4"
          >
            <div>
              <div className="flex items-center gap-2">
                <Badge tone={statusToTone(m.status)}>{m.status}</Badge>
                <span className="font-mono text-xs text-brand">
                  {m.tournamentTitle} · Match #{m.match_number}
                </span>
              </div>
              <h3 className="mt-1 font-display text-xl font-bold uppercase">
                {m.title} ({m.map_name})
              </h3>
              <p className="text-xs text-arena-muted">
                Start: {formatDatePkt(m.scheduled_at)} · Cred Release:{" "}
                {formatDatePkt(m.credentials_release_at)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={loading} loading={loading}
                onClick={() => handleAssignParticipants(m.id)}
              >
                Assign Slots
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setCredMatchId(m.id)}
              >
                Room ID/Pass
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => openResultsPanel(m)}
              >
                Enter Results
              </Button>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
