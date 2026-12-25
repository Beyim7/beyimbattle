"use client";

import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { inboxFeed, sectionOf, sections, type Feed, type Item, type Section, type View } from "@/lib/admin-inbox";
import { publishAdminBadges } from "./inbox-badges";

type Action = "read" | "all" | "archive" | "restore";
type Inbox = {
  feed: Feed | null;
  section: Section | "";
  view: View;
  page: number;
  busy: boolean;
  error: string;
  mark: (action: Action, item?: Item) => Promise<boolean>;
  refresh: () => void;
};
const Context = createContext<Inbox | null>(null);

export function useOptionalInbox() {
  return useContext(Context);
}

export function useInbox() {
  const inbox = useOptionalInbox();
  if (!inbox) throw Error("Missing admin inbox provider");
  return inbox;
}

export function InboxProvider({ adminId, children }: { adminId: string; children: ReactNode }) {
  const path = usePathname();
  const params = useSearchParams();
  const central = path === "/admin/inbox";
  const category = params.get("section") ?? "";
  const section = central ? (Object.hasOwn(sections, category) ? category as Section : "") : sectionOf(path);
  const tab = params.get("view");
  const view: View = !central ? "unread" : tab === "unread" || tab === "archived" || tab === "pending" ? tab : "all";
  const page = central ? Math.min(1000000, Math.max(0, Math.floor(Number(params.get("page")) || 0))) : 0;
  const key = [adminId, path, section, view, page].join(":");
  const [snapshot, setSnapshot] = useState<{ key: string; data: Feed } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<() => void>(() => {});
  const schedule = useRef<() => void>(() => {});
  const inFlight = useRef<AbortController | null>(null);
  const suspended = useRef(false);
  const refresh = useCallback(() => request.current(), []);
  const feed = snapshot?.key === key ? snapshot.data : null;

  // Postgres Changes is a wake-up signal, never the source of counts or permissions.
  // Keep one channel across section changes and reconcile even after dropped events.
  useEffect(() => {
    const db = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let delay = 2000;
    let channel: ReturnType<typeof db.channel> | undefined;
    let active = true;
    suspended.current = false;
    const wake = () => {
      if (!active || timer || document.hidden) return;
      timer = setTimeout(() => { timer = undefined; refresh(); }, 220);
    };
    schedule.current = wake;
    const connect = () => {
      if (!active || channel) return;
      // A fresh topic avoids reusing a channel still leaving during a rapid remount.
      const live = db.channel("admin-inbox:" + crypto.randomUUID(), {
        config: { postgres_changes_options: { wait: true } },
      });
      channel = live;
      live.on("postgres_changes", { event: "*", schema: "public", table: "admin_inbox_events" }, wake)
        .on("postgres_changes", { event: "*", schema: "public", table: "admin_inbox_receipts",
          filter: "admin_id=eq." + adminId }, wake)
        .subscribe(status => {
          if (!active || channel !== live) return;
          if (status === "SUBSCRIBED") {
            delay = 2000;
            wake();
          } else if (status === "CLOSED") {
            // The SDK retries transient errors itself. Closed channels need a new join.
            channel = undefined;
            retry = setTimeout(connect, delay);
            delay = Math.min(delay * 2, 60000);
          }
        });
    };
    connect();
    const hide = () => {
      suspended.current = true;
      inFlight.current?.abort();
      setSnapshot(null);
      publishAdminBadges({});
    };
    const show = () => {
      if (!active) return;
      suspended.current = false;
      wake();
    };
    const disconnect = () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(retry);
      if (channel) void db.removeChannel(channel);
      channel = undefined;
    };
    const { data: { subscription } } = db.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "SIGNED_OUT" || (session && session.user.id !== adminId)) {
        disconnect();
        hide();
        window.location.reload();
      } else if (event === "TOKEN_REFRESHED" || event === "MFA_CHALLENGE_VERIFIED") wake();
    });
    const interval = setInterval(wake, 90000);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    return () => {
      disconnect();
      clearInterval(interval);
      subscription.unsubscribe();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
      publishAdminBadges({});
    };
  }, [adminId, refresh]);

  useEffect(() => {
    const db = createClient();
    let active = true, loading = false, dirty = false;
    const read = async () => {
      if (!active || suspended.current) return;
      if (loading) { dirty = true; return; }
      loading = true;
      const controller = new AbortController();
      inFlight.current = controller;
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const { data, error } = await db.rpc("admin_inbox_snapshot", {
          p_section: section, p_view: !central && !section ? "summary" : view, p_page: page,
        }).abortSignal(controller.signal);
        if (error || !data) throw Error();
        if (!active || controller.signal.aborted) return;
        const next = inboxFeed.parse(data);
        setSnapshot({ key, data: next });
        publishAdminBadges(next.badges);
        setError("");
      } catch {
        if (!active || suspended.current) return;
        setSnapshot(null);
        publishAdminBadges({});
        setError("Notifications unavailable. Check your connection and admin session.");
      } finally {
        clearTimeout(timeout);
        if (inFlight.current === controller) inFlight.current = null;
        loading = false;
        if (active && dirty) { dirty = false; void read(); }
      }
    };
    request.current = read;
    void read();
    return () => { active = false; inFlight.current?.abort(); };
  }, [key, section, page, view, central]);

  const mark = async (action: Action, item?: Item) => {
    if (busy || suspended.current) return false;
    setBusy(true);
    try {
      const { error, status } = await createClient().rpc("admin_inbox_mark", {
        p_action: action, p_id: item?.id, p_revision: item?.revision,
      }).abortSignal(AbortSignal.timeout(15000));
      if (suspended.current) return false;
      if (status === 401 || status === 403 || error?.code === "42501") {
        inFlight.current?.abort();
        setSnapshot(null);
        publishAdminBadges({});
        setError("Notifications unavailable. Check your admin session.");
        return false;
      }
      if (error) throw Error();
      // Merge the acknowledgement and its Realtime echo into one snapshot.
      schedule.current();
      return true;
    } catch {
      setError("Could not save the notification change. Please retry.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <Context.Provider value={{ feed, section, view, page, busy, error, mark, refresh }}>
      {children}
    </Context.Provider>
  );
}

// Explicit review is required. Mounting a page or scrolling past a row never acknowledges it.
export function InboxTarget({ kind, id }: { kind: string; id: string }) {
  const inbox = useContext(Context);
  const ref = useRef<HTMLSpanElement>(null);
  const anchor = "inbox-" + kind + "-" + id;
  useEffect(() => {
    const focus = () => {
      const el = ref.current;
      if (location.hash !== "#" + anchor || !el || !el.getClientRects().length) return;
      el.scrollIntoView({ block: "center" });
      el.focus({ preventScroll: true });
    };
    focus();
  }, [anchor]);
  const item = inbox?.feed?.items.find(i => i.kind === kind && i.source_id === id && i.unread);
  return (
    <span ref={ref} tabIndex={-1} data-inbox-target={anchor}
      className="inline-block scroll-mt-28 focus:outline-brand focus:after:mr-2 focus:after:text-xs focus:after:text-brand focus:after:content-['Selected']">
      {item && inbox && <button className="mr-2 rounded border border-brand/40 px-2 py-1 text-xs font-bold text-brand"
        type="button" disabled={inbox.busy} onClick={() => void inbox.mark("read", item)}>Mark read</button>}
    </span>
  );
}
