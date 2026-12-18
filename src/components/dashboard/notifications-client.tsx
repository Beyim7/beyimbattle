"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatDatePkt } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Tables } from "@/types/database";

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
  const [loading, setLoading] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  useEffect(() => {
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const newItem = payload.new as Tables<"notifications">;
          setItems((prev) => [newItem, ...prev]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, userId]);

  async function markRead(id: string) {
    if (markingId || loading) return;
    setError("");
    setMarkingId(id);
    try {
      const { error: updateError } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("id", id)
        .eq("user_id", userId);
      if (updateError) {
        setError(updateError.message);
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
      const { error: updateError } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("user_id", userId)
        .eq("is_read", false);
      if (updateError) {
        setError(updateError.message);
        return;
      }
      setItems((prev) => prev.map((item) => ({ ...item, is_read: true })));
      router.refresh();
    } catch {
      setError("Could not update notifications. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  const unreadCount = items.filter((i) => !i.is_read).length;

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-3 py-2 text-xs text-arena-text">{error}</p>}
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs text-arena-muted">
          {unreadCount} unread notification{unreadCount === 1 ? "" : "s"}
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

      {items.length === 0 ? (
        <div className="arena-panel rounded p-10 text-center text-sm text-arena-muted">
          No notifications yet.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <div
              key={n.id}
              className="arena-panel flex flex-wrap items-start justify-between gap-3 rounded p-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="font-bold text-arena-text">{n.title}</h2>
                  {!n.is_read && <Badge tone="brand">New</Badge>}
                  <span className="font-mono text-[11px] uppercase text-arena-muted">
                    {n.notification_type}
                  </span>
                </div>
                <p className="text-sm text-arena-muted">{n.message}</p>
                <p className="font-mono text-[11px] text-arena-muted/80">
                  {formatDatePkt(n.created_at)}
                </p>
              </div>
              {!n.is_read && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => markRead(n.id)}
                  disabled={loading || markingId === n.id}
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
