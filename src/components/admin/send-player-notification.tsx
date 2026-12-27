"use client";

import { useRef, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { noticePages } from "@/lib/manual-notice";
import { createClient } from "@/lib/supabase/client";

const recipient = z.object({ username: z.string(), binding: z.string().regex(/^[a-f0-9]{64}$/), active: z.boolean() });
const feedback: Record<string,string> = {
  unavailable: "No eligible player found. Check the exact username and try again.",
  inactive: "No active push subscription. Nothing was sent.",
  invalid: "The player or message changed. Check the username and details again.",
  duplicate: "This message was already queued for that player within five minutes.",
  limited: "Sending limit reached. Wait a minute before retrying.",
  paused: "Push delivery is paused. Nothing was sent."
};

export function SendPlayerNotification() {
  const [name,setName] = useState("");
  const [player,setPlayer] = useState<z.infer<typeof recipient>>();
  const [title,setTitle] = useState("");
  const [message,setMessage] = useState("");
  const [page,setPage] = useState("notifications");
  const [status,setStatus] = useState("");
  const [busy,setBusy] = useState(false);
  const pending = useRef(false);
  const request = useRef("");
  function edited() {
    request.current = "";
    setStatus("");
  }
  async function submit(send: boolean) {
    if (pending.current) return;
    if (send) {
      if (!player?.active || !title.trim() || !message.trim()) return;
      if (!window.confirm(`Send this notification to @${player.username}?\n\n${title.trim()}\n${message.trim()}\n\n${noticePages[page as keyof typeof noticePages]}`)) return;
      request.current ||= crypto.randomUUID();
    }
    pending.current = true;
    setBusy(true);
    setStatus("");
    try {
      const { data, error } = await createClient().rpc("admin_player_notice", send && player ? {
        p_username: player.username, p_binding: player.binding, p_request: request.current,
        p_title: title.trim(), p_message: message.trim(), p_page: page
      } : { p_username: name.trim() });
      if (error) {
        if (error.code === "42501") {
          setPlayer(undefined);
          setStatus("Administrator access and MFA are required. Sign in again.");
          return;
        }
        throw new Error();
      }
      if (typeof data === "string" && Object.hasOwn(feedback,data)) {
        if (["invalid","unavailable","inactive"].includes(data)) setPlayer(undefined);
        setStatus(feedback[data]);
      } else if (!send) {
        const match = recipient.parse(data);
        setPlayer(match);
        if (!match.active) setStatus(feedback.inactive);
      } else if (data === "queued" || data === "already_sent") {
        setStatus(`@${player?.username} · Saved to inbox and queued for push. Device delivery is not yet confirmed.`);
        setMessage(""); setTitle(""); setPlayer(undefined); setName(""); setPage("notifications");
        request.current = "";
      } else throw new Error();
    } catch {
      setStatus(send ? "Send not confirmed. Retry without changing the details to safely check the same request." :
        "Could not verify this player. Check your connection and retry.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <details className="arena-panel rounded p-4" id="send-player-notification">
      <summary className="cursor-pointer font-display text-lg font-bold text-brand">Send Player Notification</summary>
      <fieldset disabled={busy} className="mt-4 min-w-0 space-y-4">
        <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault(); void submit(false);}}>
          <label className="min-w-0 flex-1 text-sm">Player username
            <Input className="mt-1" required autoComplete="off" pattern="[A-Za-z0-9_]{3,24}" maxLength={24}
              value={name} onChange={e=>{edited();setName(e.target.value);setPlayer(undefined);}} />
          </label>
          <Button variant="secondary" type="submit">Check player</Button>
        </form>
        {player && <p className="rounded border border-arena-borderStrong p-3 text-sm">
          <strong>@{player.username}</strong> · Player · Push {player.active ? "active" : "inactive"}
        </p>}
        {player?.active && <form className="space-y-3" onSubmit={e=>{e.preventDefault();void submit(true);}}>
          <label className="block text-sm">Notification title
            <Input className="mt-1" required maxLength={120} value={title} onChange={e=>{edited();setTitle(e.target.value);}} />
          </label>
          <label className="block text-sm">Notification message
            <Textarea className="mt-1" required rows={4} maxLength={1000} value={message} onChange={e=>{edited();setMessage(e.target.value);}} />
          </label>
          <label className="block text-sm">Destination page
            <Select className="mt-1" value={page} onChange={e=>{edited();setPage(e.target.value);}}>
              {Object.entries(noticePages).map(([key,path])=><option key={key} value={key}>{path}</option>)}
            </Select>
          </label>
          <p className="text-xs text-arena-muted">The full message stays in the player’s inbox. The phone shows a generic alert. Never include credentials or payment details.</p>
          <Button type="submit" disabled={!title.trim() || !message.trim()}>Send Notification</Button>
        </form>}
      </fieldset>
      <p role="status" className="mt-2 text-sm">{busy ? "Checking request…" : status}</p>
    </details>
  );
}
