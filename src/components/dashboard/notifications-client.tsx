"use client";
import { LocalTime } from "@/components/ui/local-time";
import Link from "@/components/ui/app-link";
import { noticeDestination } from "@/lib/manual-notice";
import { RoomNotificationLink } from "@/components/dashboard/room-notification-link";
import { requestError } from "@/lib/query-status";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Tables } from "@/types/database";
import { notificationTime } from "@/lib/timezone";

function NotificationBody({ item }: { item: Tables<"notifications"> }) {
  const event = notificationTime(item);
  return event ? <>{event.prefix}<LocalTime value={event.instant} />{event.suffix}</> : item.message;
}

export function NotificationsClient({
  userId,
  initialItems,
}: {
  userId: string;
  initialItems: Tables<"notifications">[];
}) {
  const supabase = createClient();
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  useEffect(() => {
    // Refresh the authenticated, paginated server query without publishing private alerts.
    const refresh = () => { if (!document.hidden) router.refresh(); };
    const timer = window.setInterval(refresh, 10000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  async function markRead(id: string) {
    if (markingId || loading) return;
    setError("");
    setMarkingId(id);
    try {
      const { error: updateError } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("id", id)
        .eq("user_id", userId).select("id").single();
      if (updateError) {
        setError(requestError(updateError));
        return;
      }
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, is_read: true } : item))
      );
      router.refresh();
    } catch {
      setError("Could not update this notification. Check your connection and retry.");
    } finally {
      setMarkingId(null);
    }
  }

  async function markAllRead() {
    if (loading || markingId) return;
    setError("");
    setLoading(true);
    try {
      const { data: updated, error: updateError } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("user_id", userId)
        .eq("is_read", false).select("id");
      if (updateError) {
        setError(requestError(updateError));
        return;
      }
      const ids = new Set(updated.map((row) => row.id));
      setItems((prev) => prev.map((item) => ids.has(item.id) ? { ...item, is_read: true } : item));
      router.refresh();
    } catch {
      setError("Could not update notifications. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  const unreadCount = items.filter((i) => !i.is_read).length;
  const visible = unreadOnly ? items.filter(item => !item.is_read) : items;

  return (
    <div className="space-y-4">
      <div className="mobile-switch md:hidden" role="group" aria-label="Filter notifications on this page">
        <button type="button" aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>All</button>
        <button type="button" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>Unread ({unreadCount})</button>
      </div>
      {unreadOnly && <Button variant="secondary" className="hidden md:inline-flex" onClick={() => setUnreadOnly(false)}>Show all notifications</Button>}
      {error && <p role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-3 py-2 text-xs text-arena-text">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs text-arena-muted">
          {unreadCount} unread notification{unreadCount === 1 ? "" : "s"} on this page
        </span>
        {unreadCount > 0 && (
          <Button
            variant="secondary"
            size="sm"
            onClick={markAllRead}
            disabled={loading || Boolean(markingId)} loading={loading} loadingLabel="Marking..."
          >
            <CheckCheck className="h-4 w-4" /> Mark All Read
          </Button>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="arena-panel rounded p-10 text-center text-sm text-arena-muted">
          {unreadOnly ? "No unread notifications on this page." : "No notifications yet."}
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((n) => (
            <div
              key={n.id}
              data-unread={!n.is_read}
              className="inbox-item arena-panel flex flex-wrap items-start justify-between gap-3 rounded p-4"
            >
              <div className="min-w-0 max-w-full space-y-1 [overflow-wrap:anywhere]">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold text-arena-text">{n.title}</h2>
                  {!n.is_read && <Badge tone="brand">New</Badge>}
                  <span className="font-mono text-[11px] uppercase text-arena-muted">
                    {noticeDestination(n.notification_type) ? "Admin message" : n.notification_type}
                  </span>
                </div>
                <p className="text-sm text-arena-muted"><NotificationBody item={n} /></p>
                {noticeDestination(n.notification_type) && (
                  <Link className="inline-block text-sm text-brand hover:underline" href={noticeDestination(n.notification_type)!}>
                    Open {n.notification_type.slice(7)}
                  </Link>
                )}
                {n.notification_type.startsWith("single.") && (
                  <Link className="inline-block py-1 text-xs font-bold uppercase text-brand hover:underline"
                    href="/dashboard/single-matches">Open Single Matches &rarr;</Link>
                )}
                <RoomNotificationLink matchId={n.room_match_id} />
                <p className="font-mono text-[11px] text-arena-muted/80">
                  <LocalTime value={n.created_at} />
                </p>
              </div>
              {!n.is_read && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => markRead(n.id)}
                  disabled={loading || Boolean(markingId)}
                  loading={markingId === n.id}
                  loadingLabel="Marking..."
                >
                  Mark read
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
