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
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", id)
      .eq("user_id", userId);
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, is_read: true } : item))
    );
    router.refresh();
  }

  async function markAllRead() {
    setLoading(true);
    try {
      await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("user_id", userId)
        .eq("is_read", false);
      setItems((prev) => prev.map((item) => ({ ...item, is_read: true })));
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  const unreadCount = items.filter((i) => !i.is_read).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs text-arena-muted">
          {unreadCount} unread notification{unreadCount === 1 ? "" : "s"}
        </span>
        {unreadCount > 0 && (
          <Button
            variant="secondary"
            size="sm"
            onClick={markAllRead}
            disabled={loading}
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
