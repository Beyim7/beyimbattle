"use client";

import { epoch } from "@/lib/timezone";
import { LocalTime } from "@/components/ui/local-time";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { LocalDateTimeInput } from "@/components/ui/local-date-time-input";
import { requestError } from "@/lib/query-status";
import { createClient } from "@/lib/supabase/client";
import type { Database, Tables } from "@/types/database";

type Match = Pick<Tables<"matches">, "id" | "title" | "scheduled_at" | "match_number" | "status">;
type Manage = Database["public"]["Functions"]["admin_manage_room"];
type Room = Manage["Returns"][number];
type Action = Exclude<Manage["Args"]["p_action"], "inspect">;

export function TournamentRooms({ tournamentId, parentStatus }: { tournamentId: string; parentStatus: string }) {

  const [matches, setMatches] = useState<Match[]>();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await createClient().from("matches")
          .select("id,title,scheduled_at,match_number,status").eq("tournament_id", tournamentId)
          .order("match_number");
        if (!active) return;
        if (error) return setError(requestError(error));
        setMatches(data);

      } catch {
        if (active) setError("Could not load matches. Close and reopen to retry.");
      }
    }
    void load();
    return () => { active = false; };
  }, [tournamentId]);
  if (error) return <p role="alert">{error}</p>;
  if (!matches) return <p role="status">Loading matches...</p>;
  return <section className="space-y-3">
    <h4 className="font-display text-xl uppercase text-brand">Select a match</h4>
    {!matches.length && <p>No matches yet. Schedule a match first, then return here to add its Room ID and password.</p>}
    {matches.map(match => <RoomEditor key={match.id} match={match} parentStatus={parentStatus} />)}
    <Link className="inline-block text-sm font-bold text-brand underline" href={"/admin/matches?tournament="+tournamentId}>Schedule a match &rarr;</Link>
  </section>;
}

export function RoomEditor({ match, parentStatus }: { match: Match; parentStatus: string | undefined }) {
  const id = useId();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<"draft"|"publish"|"schedule">("draft");
  const [room, setRoom] = useState<Room>();
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState<Action>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await createClient().rpc("admin_manage_room", {
          p_match_id: match.id, p_action: "inspect",
        }).select("version,state,release_at,reminder").single();
        if (!active) return;
        if (error || !data) return setError(error ? requestError(error) : "No status returned.");
        setRoom({...data,room_id:null,room_password:null});
        setTime(data.release_at ?? "");
      } catch {
        if (active) setError("Room status unavailable. Please retry.");
      }
    }
    void load();
    return () => { active = false; };
  }, [match.id, reload]);

  // Recheck cancellation and publication without overwriting unsaved fields.
  const [stale, setStale] = useState(false);
  useEffect(() => {
    if (!room || busy) return;
    let active = true;
    let pending = false;
    async function refresh() {
      if (!active || pending || document.hidden || !room) return;
      pending = true;
      try {
        const { data, error } = await createClient().rpc("admin_manage_room", {
          p_match_id: match.id, p_action: "inspect",
        }).select("state,version").abortSignal(AbortSignal.timeout(8000)).single();
        if (!active) return;
        if (error || !data || data.version !== room.version) {
          setStale(true);
          setError("Room changed or unavailable. Reload before saving.");
        } else if (data.state !== room.state) {
          setNotice("");
          setRoom(prev => prev?.version === data.version ? { ...prev, state: data.state } : prev);
        }
      } catch {
        if (active) {
          setStale(true);
          setError("Status update failed. Reload to retry.");
        }
      } finally { pending = false; }
    }
    const timer = setInterval(refresh, 10000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [match.id, room, busy]);

  async function startEdit() {
    if (!room || busy || stale) return;
    setError(""); setNotice(""); setBusy("draft");
    try {
      const { data, error } = await createClient().rpc("admin_manage_room", { p_match_id:match.id, p_action:"inspect" }).single();
      if (error || !data || data.version !== room.version || data.state === "Unavailable") {
        setStale(true); setError("Room changed or unavailable. Reload before editing."); return;
      }
      setRoom({...data,room_id:null,room_password:null});
      setCode(data.room_id ?? ""); setPassword(data.room_password ?? "");
      setTime(data.release_at ?? "");
      setMode(data.state === "Scheduled" ? "schedule" : data.state === "Published" ? "publish" : "draft");
      setEditing(true);
    } catch {setError("Unable to load room. Please retry.");}
    finally {setBusy(undefined);}
  }
  function closeEdit() {
    setEditing(false); setCode(""); setPassword("");
  }

  async function save(action: Action) {
    if (!room || busy || stale) return;
    setNotice("");
    setError("");
    const edit = action !== "reminder" && action !== "revoke";
    if (edit && (!code.trim() || !password.trim())) return setError("Enter both Room ID and Password.");
    const release = Number.isFinite(epoch(time)) ? time : "";
    if (action === "schedule" && (!release || Date.parse(release) <= Date.now() || Date.parse(release) > Date.parse(match.scheduled_at))) {
      return setError("Choose a future local time no later than match start.");
    }
    const target = "#" + match.match_number + " " + match.title;
    if (action === "publish" && !window.confirm("Publish credentials for " + target + " now and notify eligible players?")) return;
    if (action === "revoke" && !window.confirm("Revoke " + target + "? Players will lose app access. Already copied credentials cannot be recalled. Rotate the game password.")) return;
    if (room.state === "Published" && edit && action !== "publish" && !window.confirm("Withdraw current player access to " + target + "?")) return;
    setBusy(action);
    try {
      const { data, error } = await createClient().rpc("admin_manage_room", {
        p_match_id: match.id, p_action: action, p_version: room.version,
        ...(edit && { p_room_id: code.trim(), p_password: password.trim() }),
        ...(action === "schedule" && { p_release: release }),
        ...(action === "reminder" && { p_reminder: !room.reminder }),
      }).single();
      if (error || !data) {
        if (error?.code !== "22023" || error.message === "Match unavailable") setStale(true);
        return setError(error?.code === "40001" ? "Another change was saved. Reload before editing."
          : error ? requestError(error) : "No confirmation received. Reload to check.");
      }
      setRoom({...data,room_id:null,room_password:null});
      if (action !== "reminder") closeEdit();
      setNotice(action === "reminder" ? "Reminder settings saved." : action === "revoke" ? "Revoked. Players cannot retrieve these credentials again. Rotate the game password to invalidate copies." : "Room settings saved.");
      router.refresh();
    } catch { setStale(true); setError("Could not confirm this change. Reload to check."); }
    finally { setBusy(undefined); }
  }

  const status = stale ? "Reload required" : match.status === "cancelled" || parentStatus === "cancelled" ? "Unavailable" : room?.state;
  const inactive = stale || status === "Unavailable" || parentStatus === "completed" || match.status === "completed";
  return (
    <section className="room-editor mt-3 w-full min-w-0 space-y-3 rounded border border-arena-border bg-arena-bg p-4">
      <h3 className="font-display text-lg font-bold uppercase text-brand">Match #{match.match_number} &middot; {match.title}</h3>
      {!room && !error && <p role="status">Loading room...</p>}
      {error && <div role="alert">{error} <Button size="sm" variant="secondary" disabled={!!busy}
        onClick={() => {closeEdit(); setError(""); setNotice(""); setRoom(undefined); setStale(false); setReload(n => n + 1);}}>Reload</Button></div>}
      {notice && <p role="status" className="text-brand">{notice}</p>}
      {room && <>
        <p className="room-summary text-sm"><strong className={status === "Published" ? "text-brand" : "text-arena-text"}>{status === "Not configured" ? "No Room Scheduled" : status}</strong> <span>Match starts <LocalTime value={match.scheduled_at} /></span>
          {(status === "Scheduled" || status === "Published") && <span> Release <LocalTime value={room.release_at} /></span>}</p>
        {status === "Not configured" && <p className="text-sm text-arena-muted">No room scheduled for this match yet.</p>}
        {status === "Revoked" && <p className="text-sm text-arena-muted">Player access is revoked. Already copied details cannot be recalled. Rotate the game password before republishing.</p>}
        {!editing && !inactive && <Button size="sm" disabled={!!busy} onClick={startEdit}>
          {status === "Not configured" ? "Create Room Schedule" : status === "Scheduled" ? "Edit Room / Reschedule" : "Edit Room"}
        </Button>}
        {editing && !inactive && <form className="space-y-4" onSubmit={e=>{e.preventDefault();void save(mode);}}>
          <p className="text-sm text-arena-muted">Only eligible confirmed players can reveal published details in Player Hub. Drafts are private. Scheduling replaces current access.</p>
          <fieldset disabled={!!busy} className="grid min-w-0 gap-4 md:grid-cols-2">
            <div><Label htmlFor={id+"-id"}>Room ID *</Label>
              <Input required id={id+"-id"} maxLength={64} autoComplete="off" value={code} onChange={e=>setCode(e.target.value)} /></div>
            <div><Label htmlFor={id+"-pw"}>Room password *</Label>
              <Input required id={id+"-pw"} type="password" maxLength={64} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} /></div>
            <div><Label htmlFor={id+"-mode"}>Publication mode</Label>
              <Select id={id+"-mode"} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}>
                <option value="draft">Save as Draft</option>
                <option value="schedule">Schedule Publication</option>
                <option value="publish" disabled={parentStatus==="draft"}>Publish Now</option>
              </Select>
              {parentStatus==="draft" && <p className="text-xs text-arena-muted">Publish the tournament before releasing credentials.</p>}
            </div>
            {mode==="schedule" && <LocalDateTimeInput id={id+"-time"} label="Scheduled publication *" value={time} onChange={setTime} />}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!!busy} loading={!!busy}>{mode==="draft"?"Save Draft":mode==="publish"?"Publish Now":status==="Scheduled"?"Reschedule":"Schedule"}</Button>
            <Button variant="secondary" disabled={!!busy} onClick={()=>{closeEdit();setError("");}}>Cancel</Button>
          </div>
        </form>}
        {!editing && <div className="flex flex-wrap gap-2">
          {!inactive && <Button size="sm" variant="secondary" disabled={!!busy}
            onClick={() => save("reminder")}>{room.reminder ? "Disable" : "Enable"} 15-minute reminder</Button>}
          {!stale && !["Not configured","Revoked"].includes(room.state) && <Button size="sm" variant="danger" disabled={!!busy} onClick={()=>save("revoke")}>Revoke Room</Button>}
        </div>}
      </>}
    </section>
  );
}
