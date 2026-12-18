"use client";

import { useState } from "react";
import { KeyRound, Lock } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatDatePkt } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge, statusToTone } from "@/components/ui/badge";

interface Props {
  match: {
    id: string;
    match_number: number;
    title: string;
    map_name: string;
    scheduled_at: string;
    credentials_release_at: string;
    status: string;
  };
  result: {
    placement: number;
    kills: number;
    total_points: number;
  } | null;
}

export function MatchCredentialsCard({ match, result }: Props) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [creds, setCreds] = useState<{
    room_id: string | null;
    room_password: string | null;
    released: boolean;
  } | null>(null);

  async function revealCredentials() {
    setError("");
    setLoading(true);
    try {
      const { data, error: rpcErr } = await supabase.rpc(
        "get_match_room_credentials",
        { p_match_id: match.id }
      );
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      const row = Array.isArray(data) ? data[0] : data;
      setCreds(
        row
          ? {
              room_id: row.room_id,
              room_password: row.room_password,
              released: row.released,
            }
          : null
      );
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded border border-arena-border bg-arena-bg p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-bold uppercase text-brand">
          Match #{match.match_number} · {match.map_name}
        </span>
        <Badge tone={statusToTone(match.status)}>{match.status}</Badge>
      </div>
      <p className="mt-1 font-bold text-arena-text">{match.title}</p>
      <p className="text-xs text-arena-muted">
        Start: {formatDatePkt(match.scheduled_at)}
      </p>
      <p className="text-xs text-arena-muted">
        Room Release: {formatDatePkt(match.credentials_release_at)}
      </p>

      {error && (
        <p role="alert" className="mt-2 text-xs text-arena-text">
          {error}
        </p>
      )}

      {creds ? (
        creds.released && creds.room_id ? (
          <div className="mt-3 rounded border border-brand/40 bg-brand/10 p-3 font-mono text-xs">
            <p className="text-brand">
              ROOM ID: <strong className="select-all text-arena-text">{creds.room_id}</strong>
            </p>
            <p className="mt-1 text-brand">
              PASSWORD:{" "}
              <strong className="select-all text-arena-text">{creds.room_password}</strong>
            </p>
          </div>
        ) : creds.released ? (
          <p className="mt-3 text-xs text-arena-muted">
            Room credentials have not been entered by admins yet. Check again shortly.
          </p>
        ) : (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-arena-muted">
            <Lock className="h-3.5 w-3.5" /> Locked until{" "}
            {formatDatePkt(match.credentials_release_at)}.
          </p>
        )
      ) : (
        <Button
          variant="secondary"
          size="sm"
          className="mt-3 w-full"
          onClick={revealCredentials}
          disabled={loading} loading={loading}
        >
          <KeyRound className="h-3.5 w-3.5" />
          {loading ? "Checking..." : "Reveal Room Credentials"}
        </Button>
      )}

      {result && (
        <div className="mt-3 flex items-center justify-between border-t border-arena-border pt-2 font-mono text-xs">
          <span className="text-arena-muted">
            Placement #{result.placement} · {result.kills} Kills
          </span>
          <span className="font-bold text-brand">{result.total_points} pts</span>
        </div>
      )}
    </div>
  );
}
