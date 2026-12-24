"use client";
import { LocalTime } from "@/components/ui/local-time";
import { requestError } from "@/lib/query-status";

import { useEffect, useRef, useState } from "react";
import { KeyRound, Lock, LockOpen } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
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
  const card = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState<boolean>();
  const [releaseAt, setReleaseAt] = useState(match.credentials_release_at);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [room, setRoom] = useState<{ id: string; password: string } | null>();
  const cancelled = match.status === "cancelled";

  useEffect(() => {
    if (cancelled) return;
    function followLink() {
      if (location.hash === "#room-" + match.id) setOpen(true);
    }
    followLink();
    window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, [match.id, cancelled]);

  useEffect(() => {
    if (cancelled || !card.current) return;
    let visible = false;
    let active = true;
    const client = createClient();
    let pending: AbortController | undefined;
    function invalidate() {
      pending?.abort();
      pending = undefined;
      setAvailable(undefined);
      setRoom(undefined);
      setFeedback("");
    }
    async function check() {
      if (!active || document.hidden || pending || (!open && !visible)) return;
      const request = new AbortController();
      pending = request;
      const deadline = setTimeout(() => {
        if (!active || pending !== request) return;
        invalidate();
        setOpen(false);
        setError("Room check timed out. Please retry.");
      }, 8000);
      try {
        const rpc = client.rpc("get_match_room_credentials", { p_match_id: match.id }).abortSignal(request.signal);
        if (!open) {
          // Keep secrets out of the response unless the player requested them.
          const { data, error } = await rpc.select("released,release_at").single();
          if (active && pending === request) {
            setAvailable(error ? undefined : data?.released);
            if (data) setReleaseAt(data.release_at);
            setError(error || !data ? "Room status unavailable. Try again." : "");
          }
          return;
        }
        const { data, error } = await rpc.single();
        if (!active || pending !== request) return;
        if (error || !data || data.match_id !== match.id) {
          setAvailable(undefined);
          setError(error ? requestError(error) : "Room unavailable.");
          setOpen(false);
          setRoom(undefined);
          return;
        }
        setReleaseAt(data.release_at);
        setError("");
        setAvailable(data.released);
        setRoom(data.released && data.room_id && data.room_password
          ? { id: data.room_id, password: data.room_password } : null);
      } catch {
        if (active && pending === request) {
          setAvailable(undefined);
          setRoom(undefined);
          setOpen(false);
          setError("Could not check access. Please retry.");
        }
      } finally {
        clearTimeout(deadline);
        if (pending === request) pending = undefined;
      }
    }
    function visibility() {
      if (document.hidden) invalidate();
      else void check();
    }
    // Realtime carries no secrets and never grants access. Discard even an
    // in-flight response, then obtain a new authorization decision via M05.
    const channel = open ? client.channel("room-state:" + match.id)
      .on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "matches", filter: "id=eq." + match.id,
      }, () => {
        if (!active) return;
        invalidate();
        void check();
      }).subscribe() : undefined;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !open) void check();
    });
    observer.observe(card.current);
    if (open) void check();
    const timer = setInterval(check, open ? 10000 : 30000);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      pending?.abort();
      if (channel) void client.removeChannel(channel);
      observer.disconnect();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [match.id, open, cancelled]);

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback(label + " copied.");
    } catch {
      setFeedback("Clipboard unavailable. Select the text to copy it manually.");
    }
  }

  return (
    <div ref={card} id={"room-" + match.id} className="room-pass scroll-mt-24 target:border-brand min-w-0 rounded border border-arena-border bg-arena-bg p-4 [overflow-wrap:anywhere]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-bold uppercase text-brand">
          Match #{match.match_number} · {match.map_name}
        </span>
        <Badge tone={statusToTone(match.status)}>{match.status}</Badge>
      </div>
      <p className="mt-1 font-bold text-arena-text">{match.title}</p>
      <p className="text-xs text-arena-muted">
        Start: <LocalTime value={match.scheduled_at} />
      </p>
      {error && <p role="alert" className="mt-2 text-xs">{error}</p>}
      {cancelled ? (
        <p className="mt-3 text-xs text-arena-muted">Room unavailable for this cancelled match.</p>
      ) : (
        <>
          {open && room ? (
            <section className="mt-3 space-y-2 rounded border border-brand/40 bg-brand/10 p-3 text-xs">
              <h4 className="font-bold uppercase text-brand">Room credentials available</h4>
              <p>Room ID: <strong className="select-all font-mono">{room.id}</strong></p>
              <Button size="sm" variant="secondary" onClick={() => copy(room.id, "Room ID")}>Copy ID</Button>
              <p>Password: <strong className="select-all font-mono">{room.password}</strong></p>
              <Button size="sm" variant="secondary" onClick={() => copy(room.password, "Password")}>Copy Password</Button>
              <p role="status">{feedback}</p>
            </section>
          ) : (
            <p className="mt-3 flex items-center gap-2 text-xs text-arena-muted" role="status">
              {available ? <LockOpen className="size-4 shrink-0" /> : <Lock className="size-4 shrink-0" />}
              {open && room === undefined ? "Checking access..." : available ? "Room credentials available"
                : available === false ? (Date.parse(releaseAt) > Date.now() ? "Credentials not available yet" : "Credentials revoked or unavailable") : "Room details"}
              {available === false && Date.parse(releaseAt) > Date.now() && <span><LocalTime value={releaseAt} /></span>}
            </p>
          )}
          <Button variant="secondary" size="sm" className="mt-3 w-full whitespace-normal"
            onClick={() => { setRoom(undefined); setFeedback(""); setError(""); setOpen(!open); }}>
            <KeyRound className="size-4" />
            {open ? "Hide credentials" : "Reveal Room Credentials"}
          </Button>
        </>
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
