"use client";

import { useRef, useState } from "react";
import { AlertCircle, ArrowRight, Bell, BellOff, CheckCircle2, ChevronDown, Inbox, Search, Send, Smartphone } from "lucide-react";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { noticePages } from "@/lib/manual-notice";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const recipient = z.object({
  username: z.string(),
  binding: z.string().regex(/^[a-f0-9]{64}$/),
  active: z.boolean()
});
type Player = z.infer<typeof recipient>;
type Page = keyof typeof noticePages;
const pages: Record<Page, string> = {
  notifications: "Notifications inbox",
  dashboard: "Player dashboard",
  tournaments: "My tournaments",
  teams: "My teams",
  wallet: "Wallet",
  settings: "Account settings"
};
const feedback: Record<string, string> = {
  unavailable: "No eligible player found. Check the exact username and search again.",
  inactive: "Push is no longer active. Nothing was sent. Check the player again.",
  invalid: "The player or message changed. Check the username and review your draft again.",
  duplicate: "This message was queued for this player in the last five minutes. No duplicate was sent.",
  limited: "Sending limit reached. Wait a minute, then try again.",
  paused: "Push is temporarily paused. Nothing was sent. Try again later."
};

function PlayerCard({ player }: { player: Player }) {
  return (
    <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
      <div aria-hidden className="row-span-2 grid size-10 place-items-center rounded-full border border-brand/25 bg-brand/10 font-display text-xl font-bold uppercase text-brand sm:row-span-1">
        {player.username[0]}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-arena-muted">Recipient</p>
        <p className="font-bold [overflow-wrap:anywhere]">@{player.username}</p>
      </div>
      <Badge tone={player.active ? "brand" : "neutral"} className={cn("justify-self-start gap-1.5 py-1", !player.active && "border-amber-400/40 text-amber-300")}>
        {player.active ? <Bell size={14} aria-hidden /> : <BellOff size={14} aria-hidden />}
        Push {player.active ? "active" : "inactive"}
      </Badge>
    </div>
  );
}

export function SendPlayerNotification() {
  const [name, setName] = useState("");
  const [player, setPlayer] = useState<Player>();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [page, setPage] = useState<Page>("notifications");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState<"lookup" | "send" | null>(null);
  const pending = useRef(false);
  const request = useRef<{ draft: string; id: string } | undefined>(undefined);
  const search = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const feedbackBox = useRef<HTMLDivElement>(null);
  const username = name.trim().replace(/^@/, "").toLowerCase();
  const validName = /^[a-z0-9_]{3,24}$/.test(username);
  const canReview = player?.active && title.trim() && message.trim();

  function focusFeedback() {
    requestAnimationFrame(() => feedbackBox.current?.focus());
  }

  function changePlayer() {
    setPlayer(undefined);
    setError("");
    setSuccess("");
    requestAnimationFrame(() => search.current?.select());
  }

  async function submit(send: boolean) {
    if (pending.current || !validName || (send && (!canReview || !dialog.current?.open))) return;
    pending.current = true;
    setBusy(send ? "send" : "lookup");
    setError("");
    setSuccess("");
    try {
      let payload;
      if (send && player) {
        const draft = JSON.stringify([player.username, title.trim(), message.trim(), page]);
        // Reuse the exact request on uncertain outcomes, even after a fresh lookup.
        if (request.current?.draft !== draft) request.current = { draft, id: crypto.randomUUID() };
        payload = {
          p_username: player.username, p_binding: player.binding, p_request: request.current.id,
          p_title: title.trim(), p_message: message.trim(), p_page: page
        };
      }
      const { data, error: rpcError } = await createClient()
        .rpc("admin_player_notice", payload ?? { p_username: username })
        .abortSignal(AbortSignal.timeout(20000));
      if (rpcError) {
        if (rpcError.code !== "42501") throw new Error();
        setPlayer(undefined);
        setError("Sign in again as an administrator and complete MFA to continue.");
      } else if (typeof data === "string" && Object.hasOwn(feedback, data)) {
        if (["invalid", "unavailable", "inactive"].includes(data)) setPlayer(undefined);
        setError(feedback[data]);
      } else if (!send) {
        const match = recipient.parse(data);
        if (match.username.toLowerCase() !== username) throw new Error();
        setPlayer(match);
        return;
      } else if (data === "queued" || data === "already_sent") {
        setSuccess((data === "queued" ? "Saved to @" : "Already saved to @") + player?.username +
          "’s inbox. " + (data === "queued" ? "Push queued. Device delivery is not confirmed yet." : "No second alert was queued."));
        setMessage("");
        setTitle("");
        setPlayer(undefined);
        setName("");
        setPage("notifications");
        request.current = undefined;
      } else throw new Error();
      focusFeedback();
    } catch {
      setError(send ? "Send status unknown. Review and retry the same draft to check it safely." :
        "Could not check this player. Check your connection and try again.");
      focusFeedback();
    } finally {
      dialog.current?.close();
      pending.current = false;
      setBusy(null);
    }
  }

  return (
    <details id="send-player-notification" className="arena-panel group min-w-0 rounded">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded p-4 sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="grid size-10 shrink-0 place-items-center rounded border border-brand/25 bg-brand/10 text-brand">
          <Send size={19} aria-hidden />
        </span>
        <span className="flex-1">
          <span className="block font-display text-xl font-bold leading-tight">Send Player Notification</span>
          <span className="mt-1 block text-xs text-arena-muted">One player · Inbox and push</span>
        </span>
        <ChevronDown aria-hidden className="size-5 shrink-0 text-brand group-open:rotate-180" />
      </summary>
      <div className="space-y-5 border-t border-arena-border p-4 sm:p-6">
        {!player ? (
          <form onSubmit={e => { e.preventDefault(); void submit(false); }} className="space-y-2">
            <label htmlFor="notice-player" className="block text-sm font-semibold">Player username</label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-arena-muted">@</span>
                <Input id="notice-player" ref={search} placeholder="Exact username" autoCapitalize="none" spellCheck={false}
                  className="min-h-11 pl-9" autoComplete="off" disabled={!!busy} value={name}
                  aria-describedby="notice-hint" aria-invalid={!!name && !validName}
                  onChange={e => { setName(e.target.value); setError(""); setSuccess(""); }} />
              </div>
              <Button type="submit" className="min-h-11" disabled={!validName} loading={busy === "lookup"} loadingLabel="Checking player…">
                <Search size={16} aria-hidden /> Find player
              </Button>
            </div>
            <p id="notice-hint" className={cn("text-xs", name && !validName ? "text-amber-300" : "text-arena-muted")}>
              {name && !validName ? "Use 3–24 letters, numbers or underscores." : "Search by exact username to check push eligibility."}
            </p>
          </form>
        ) : (
          <div className="space-y-3 rounded border border-arena-border bg-arena-bg p-3 sm:p-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div role="status" className="min-w-0 flex-auto"><PlayerCard player={player} /></div>
              <Button variant="secondary" size="sm" disabled={!!busy} onClick={changePlayer}>Change player</Button>
            </div>
            {!player.active && <p className="text-sm text-arena-muted">
              This player has no active device. They need to sign in and enable notifications before you can send.
            </p>}
          </div>
        )}
        {player?.active && (
          <form className="space-y-4" onSubmit={e => {
            e.preventDefault();
            if (!pending.current && canReview) dialog.current?.showModal();
          }}>
            <div>
              <div className="mb-1.5 flex justify-between gap-2 text-sm">
                <label htmlFor="notice-title" className="font-semibold">Notification title</label>
                <span className="text-xs tabular-nums text-arena-muted">{title.length}/120</span>
              </div>
              <Input id="notice-title" required maxLength={120} placeholder="e.g. Match schedule updated"
                value={title} onChange={e => { setTitle(e.target.value); setError(""); }} />
              {title && !title.trim() && <p className="mt-1 text-xs text-amber-300">Enter a title with more than spaces.</p>}
            </div>
            <div>
              <div className="mb-1.5 flex justify-between gap-2 text-sm">
                <label htmlFor="notice-message" className="font-semibold">Message</label>
                <span className="text-xs tabular-nums text-arena-muted">{message.length}/1000</span>
              </div>
              <Textarea id="notice-message" required rows={4} maxLength={1000} className="block resize-y"
                placeholder="What changed and what should the player do next?"
                value={message} onChange={e => { setMessage(e.target.value); setError(""); }} />
              {message && !message.trim() && <p className="mt-1 text-xs text-amber-300">Enter a message with more than spaces.</p>}
              <p className="mt-1.5 text-xs text-arena-muted">Keep passwords, room credentials and payment details out of messages.</p>
            </div>
            <div className="flex flex-col gap-4 border-t border-arena-border pt-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0 flex-1 sm:max-w-sm">
                <label className="mb-1.5 block text-sm font-semibold" htmlFor="notice-page">Open on tap</label>
                <Select id="notice-page" value={page} onChange={e => { setPage(e.target.value as Page); setError(""); }}>
                  {Object.keys(noticePages).map(key => <option key={key} value={key}>{pages[key as Page]}</option>)}
                </Select>
              </div>
              <Button type="submit" disabled={!canReview || !!busy} aria-haspopup="dialog">
                Review notification <ArrowRight size={16} aria-hidden />
              </Button>
            </div>
          </form>
        )}
        {(error || success) && (
          <div ref={feedbackBox} tabIndex={-1} role={error ? "alert" : "status"}
            className={cn("flex items-start gap-2 rounded border p-3 text-sm [overflow-wrap:anywhere]",
              error ? "border-red-400/40 bg-red-400/5 text-red-200" : "border-brand/30 bg-brand/5 text-brand")}>
            {error ? <AlertCircle className="size-5 shrink-0" aria-hidden /> : <CheckCircle2 aria-hidden className="size-5 shrink-0" />}
            {error || success}
          </div>
        )}
      </div>
      <dialog ref={dialog} aria-labelledby="notice-review-heading" onCancel={e => { if (pending.current) e.preventDefault(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl border border-arena-borderStrong bg-arena-surface p-0 text-arena-text shadow-2xl backdrop:bg-black/80">
        {player?.active && (
          <div className="flex max-h-[88dvh] flex-col overflow-y-auto">
            <div className="space-y-4 border-b border-arena-border p-4 sm:p-5">
              <h2 id="notice-review-heading" className="font-display text-2xl font-bold">Review notification</h2>
              <PlayerCard player={player} />
            </div>
            <div aria-label="Message preview" role="region" className="min-h-24 space-y-4 overflow-y-auto overscroll-contain p-4 focus-visible:-outline-offset-2 sm:p-5" tabIndex={0}>
              <div>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Inbox className="size-4 text-brand" aria-hidden /> Player inbox</h3>
                <div className="space-y-1 rounded border border-arena-border bg-arena-bg p-3 [overflow-wrap:anywhere]">
                  <p className="font-bold">{title.trim()}</p>
                  <p className="whitespace-pre-line text-sm text-arena-muted">{message.trim()}</p>
                </div>
              </div>
              <div>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Smartphone className="size-4 text-brand" aria-hidden /> Phone alert</h3>
                <div className="rounded border border-arena-border bg-arena-elevated p-3">
                  <p className="text-xs font-bold">BEYIM BATTLE ZONE</p>
                  <p className="text-sm">You have a new notification.</p>
                </div>
              </div>
              <p className="flex flex-wrap items-center justify-between gap-2 text-sm text-arena-muted">
                Opens on tap <strong className="text-arena-text">{pages[page]}</strong>
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-arena-border p-4 sm:p-5">
              <Button variant="secondary" disabled={!!busy} onClick={() => dialog.current?.close()}>Edit</Button>
              <Button loading={busy === "send"} loadingLabel="Sending…" onClick={() => void submit(true)}>
                <Send size={16} aria-hidden /> Send notification
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </details>
  );
}
