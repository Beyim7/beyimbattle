"use client";
import { InboxTarget } from "./inbox-provider";
import { defaultInstant } from "@/lib/timezone";
import { LocalTime } from "@/components/ui/local-time";
import { requestError } from "@/lib/query-status";

import { RoomEditor } from "./room-management";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isValidMatchEventOrder, PUBG_MAPS } from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { LocalDateTimeInput } from "@/components/ui/local-date-time-input";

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


export function MatchesAdminClient({
  initialTournament,
  tournaments,
  matches,
  regsByTournament,
  existingResults,
}: {
  initialTournament?: string;
  tournaments: { id: string; title: string; map_name: string; status: string }[];
  matches: MatchRow[];
  regsByTournament: Record<string, { registrationId: string; label: string }[]>;
  existingResults: ResultRow[];
}) {
  const supabase = createClient();
  const router = useRouter();

  const selectedTournament = tournaments.find(t=>t.id===initialTournament) ?? tournaments[0];
  const [tournamentId, setTournamentId] = useState(selectedTournament?.id ?? "");
  const [matchNumber, setMatchNumber] = useState("1");
  const [title, setTitle] = useState("Lobby Match 1");
  const [mapName, setMapName] = useState(selectedTournament?.map_name ?? "Erangel");
  const [scheduledAt, setScheduledAt] = useState(defaultInstant(120));
  const [releaseAt, setReleaseAt] = useState(defaultInstant(105));
  const [matchStatus, setMatchStatus] = useState("scheduled");

  // Room credentials panel
  const [credMatchId, setCredMatchId] = useState<string | null>(null);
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
    if (!isValidMatchEventOrder(scheduledAt, releaseAt)) {
      setError("Enter valid local dates and times; room credentials must be released no later than match start.");
      return;
    }
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_save_match", {
        p_match_id: null as unknown as string,
        p_tournament_id: tournamentId,
        p_match_number: Math.trunc(Number(matchNumber) || 1),
        p_title: title.trim(),
        p_map_name: mapName,
        p_scheduled_at: scheduledAt,
        p_credentials_release_at: releaseAt,
        p_status: matchStatus,
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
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
        setError(requestError(rpcErr));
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
    const scoresByRegistration = new Map<string, (typeof existingResults)[number]>();
    for (const result of existingResults) {
      if (result.match_id === m.id && !scoresByRegistration.has(result.registration_id)) {
        scoresByRegistration.set(result.registration_id, result);
      }
    }
    participants.forEach((p) => {
      const prev = scoresByRegistration.get(p.registrationId);
      init[p.registrationId] = {
        placement: String(prev?.placement ?? ""),
        kills: String(prev?.kills ?? ""),
      };
    });
    setScores(init);
  }

  async function handleSubmitResults(publish: boolean) {
    if (!resultsMatch) return;
    if (!publish && (resultsMatch.status === "completed" || existingResults.some(r => r.match_id === resultsMatch.id && r.is_verified))) {
      setError("This match has published results. Use Verify & Publish to correct them.");
      return;
    }
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const valid = (value: string, minimum: number) =>
        /^[0-9]+$/.test(value) && Number(value) >= minimum && Number(value) <= 2147483647;
      if (!Object.keys(scores).length || Object.values(scores).some(
        (score) => !valid(score.placement, 1) || !valid(score.kills, 0)
      )) {
        setError("Enter a whole-number rank and kill count for each participant. Enter 0 for no kills.");
        return;
      }
      const payload = Object.entries(scores).map(([registrationId, val]) => ({
        registration_id: registrationId,
        placement: Number(val.placement),
        kills: Number(val.kills),
      }));

      const { error: rpcErr } = await supabase.rpc("admin_submit_match_results", {
        p_match_id: resultsMatch.id,
        p_results: payload,
        p_publish: publish,
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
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
          <LocalDateTimeInput id="m-sched" label="Match Start" value={scheduledAt} onChange={setScheduledAt} />
          <LocalDateTimeInput id="m-rel" label="Room Credentials Release" value={releaseAt} onChange={setReleaseAt} />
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
                        value={scores[p.registrationId]?.placement ?? ""}
                        onChange={(e) =>
                          setScores((prev) => ({
                            ...prev,
                            [p.registrationId]: {
                              placement: e.target.value,
                              kills: prev[p.registrationId]?.kills ?? "",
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
                        value={scores[p.registrationId]?.kills ?? ""}
                        onChange={(e) =>
                          setScores((prev) => ({
                            ...prev,
                            [p.registrationId]: {
                              placement: prev[p.registrationId]?.placement ?? "",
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
                <InboxTarget kind="match" id={m.id} />
                <Badge tone={statusToTone(m.status)}>{m.status}</Badge>
                <span className="font-mono text-xs text-brand">
                  {m.tournamentTitle} · Match #{m.match_number}
                </span>
              </div>
              <h3 className="mt-1 font-display text-xl font-bold uppercase">
                {m.title} ({m.map_name})
              </h3>
              <p className="text-xs text-arena-muted">
                Start: <LocalTime value={m.scheduled_at} /> · Cred Release:{" "}
                <LocalTime value={m.credentials_release_at} />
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
                onClick={() => setCredMatchId(credMatchId === m.id ? null : m.id)}
              >
                {credMatchId === m.id ? "Close Room" : "Room Management"}
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => openResultsPanel(m)}
              >
                Enter Results
              </Button>
            </div>
            {credMatchId === m.id && <RoomEditor key={m.id} match={m} parentStatus={tournaments.find(t => t.id === m.tournament_id)?.status} />}
          </div>
        ))}
      </section>
    </div>
  );
}
