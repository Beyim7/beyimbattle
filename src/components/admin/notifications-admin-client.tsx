"use client";
import { InboxTarget } from "./inbox-provider";
import { LocalTime } from "@/components/ui/local-time";
import { requestError } from "@/lib/query-status";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Badge, statusToTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import type { Tables } from "@/types/database";

export function NotificationsAdminClient({
  users,
  tickets,
  contactMessages,
}: {
  users: { id: string; username: string }[];
  tickets: (Tables<"support_tickets"> & { username: string })[];
  contactMessages: Tables<"contact_messages">[];
}) {
  const supabase = createClient();
  const router = useRouter();

  const [targetUserId, setTargetUserId] = useState("");
  const [title, setTitle] = useState("");
  const [msg, setMsg] = useState("");
  const [type, setType] = useState("announcement");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  async function handleBroadcast(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setStatusMsg("");
    setLoading(true);
    try {
      const { data, error: rpcErr } = await supabase.rpc(
        "admin_broadcast_notification",
        {
          p_title: title.trim(),
          p_message: msg.trim(),
          p_type: type,
          p_target_user_id: targetUserId || undefined,
        }
      );
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setTitle("");
      setMsg("");
      setStatusMsg(`Delivered notification to ${data ?? 0} player(s).`);
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function updateTicketStatus(
    id: string,
    status: "open" | "in_progress" | "resolved" | "closed"
  ) {
    setError("");
    const { error } = await supabase.from("support_tickets").update({ status }).eq("id", id).select("id").single();
    if (error) return setError(requestError(error));
    router.refresh();
  }

  async function updateContactStatus(
    id: string,
    status: "new" | "in_review" | "resolved"
  ) {
    setError("");
    const { error } = await supabase.from("contact_messages").update({ status }).eq("id", id).select("id").single();
    if (error) return setError(requestError(error));
    router.refresh();
  }

  return (
    <div className="space-y-8">
      {error && (
        <div role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-4 py-3 text-xs text-arena-text">
          {error}
        </div>
      )}
      {statusMsg && (
        <div role="status" className="rounded border border-brand/40 bg-brand/10 px-4 py-3 text-xs text-brand">
          {statusMsg}
        </div>
      )}

      <form onSubmit={handleBroadcast} className="arena-panel space-y-4 rounded p-6">
        <h2 className="font-display text-2xl font-bold uppercase">
          Send Announcement / Notification
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="n-target">Recipient</Label>
            <Select
              id="n-target"
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
            >
              <option value="">All Registered Players</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  @{u.username}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="n-type">Notification Category</Label>
            <Select id="n-type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="announcement">Announcement</option>
              <option value="match.reminder">Match Reminder</option>
              <option value="tournament.update">Tournament Update</option>
            </Select>
          </div>
        </div>
        <div>
          <Label htmlFor="n-title">Title</Label>
          <Input
            id="n-title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Weekend Erangel Scrims Open!"
          />
        </div>
        <div>
          <Label htmlFor="n-body">Message</Label>
          <Textarea
            id="n-body"
            rows={3}
            required
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            placeholder="Check your match schedule in Player Hub..."
          />
        </div>
        <Button type="submit" variant="primary" disabled={loading} loading={loading}>
          {loading ? "Sending..." : "Send Notification"}
        </Button>
      </form>

      {/* Support Tickets */}
      <section className="arena-panel space-y-3 rounded p-5">
        <h2 className="font-display text-2xl font-bold uppercase">
          Support Tickets ({tickets.length})
        </h2>
        {tickets.length === 0 ? (
          <p className="text-xs text-arena-muted">No support tickets.</p>
        ) : (
          tickets.map((tk) => (
            <div
              key={tk.id}
              className="rounded border border-arena-border bg-arena-bg p-4 text-xs space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-arena-text">
                  <InboxTarget kind="ticket" id={tk.id} />
                  @{tk.username} · {tk.subject}
                </p>
                <div className="flex items-center gap-2">
                  <Badge tone={statusToTone(tk.status)}>{tk.status}</Badge>
                  <Select
                    value={tk.status}
                    onChange={(e) =>
                      updateTicketStatus(
                        tk.id,
                        e.target.value as "open" | "in_progress" | "resolved" | "closed"
                      )
                    }
                    className="w-32"
                  >
                    <option value="open">open</option>
                    <option value="in_progress">in_progress</option>
                    <option value="resolved">resolved</option>
                    <option value="closed">closed</option>
                  </Select>
                </div>
              </div>
              <p className="text-arena-muted">{tk.description}</p>
            </div>
          ))
        )}
      </section>

      {/* Contact Messages */}
      <section className="arena-panel space-y-3 rounded p-5">
        <h2 className="font-display text-2xl font-bold uppercase">
          Public Contact Inquiries ({contactMessages.length})
        </h2>
        {contactMessages.length === 0 ? (
          <p className="text-xs text-arena-muted">No contact inquiries.</p>
        ) : (
          contactMessages.map((cm) => (
            <div
              key={cm.id}
              className="rounded border border-arena-border bg-arena-bg p-4 text-xs space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-arena-text">
                  <InboxTarget kind="contact" id={cm.id} />
                  {cm.name} ({cm.email}) · {cm.subject}
                </p>
                <Select
                  value={cm.status}
                  onChange={(e) =>
                    updateContactStatus(
                      cm.id,
                      e.target.value as "new" | "in_review" | "resolved"
                    )
                  }
                  className="w-32"
                >
                  <option value="new">new</option>
                  <option value="in_review">in_review</option>
                  <option value="resolved">resolved</option>
                </Select>
              </div>
              <p className="text-arena-muted">{cm.message}</p>
              <p className="font-mono text-arena-muted/70">
                <LocalTime value={cm.created_at} />
              </p>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
