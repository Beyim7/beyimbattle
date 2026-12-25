"use client";

import { useSyncExternalStore } from "react";
import { countsFor, type Badges } from "@/lib/admin-inbox";

// The quick access dock is outside the protected route layout. Share counts only,
// without opening a second subscription or storing business data in the browser.
const empty: Badges = {};
let current = empty;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function publishAdminBadges(next: Badges) {
  current = next;
  listeners.forEach(listener => listener());
}

export function InboxBadge({ path, compact = false }: { path: string; compact?: boolean }) {
  const badges = useSyncExternalStore(subscribe, () => current, () => empty);
  const { unread, pending } = countsFor(path, badges);
  if (!unread && !pending) return null;
  return (
    <span className={compact ? "absolute right-2 top-1 inline-flex gap-1" : "ml-auto inline-flex shrink-0 items-center gap-1"}>
      <span className="sr-only">{unread} unread, {pending} pending</span>
      {unread > 0 && <span aria-hidden title={unread + " unread"}
        className={compact || unread === 1 ? "size-2 rounded-full bg-brand ring-1 ring-arena-bg" :
          "rounded-full bg-brand px-1.5 text-[10px] leading-4 text-arena-bg ring-1 ring-arena-bg"}>{!compact && unread > 1 && (unread > 99 ? "99+" : unread)}</span>}
      {pending > 0 && <span aria-hidden title={pending + " pending"} className="size-2 rounded-full bg-amber-400 ring-1 ring-arena-bg" />}
    </span>
  );
}
