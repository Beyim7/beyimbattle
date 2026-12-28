"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Crosshair } from "lucide-react";
import Link from "@/components/ui/app-link";
import { cardStyle, MatchCard } from "./match-card";
import { listingChangeKey, type Listing } from "./model";

// Back may remount a cached Next payload after popstate already fired.
const seen = new Set<number>();
export function ListingRecovery({
  rendered,
  initial,
  home,
  page,
}: {
  rendered: number;
  initial: Listing[] | null;
  home: boolean;
  page: number;
}) {
  const [rows, setRows] = useState<Listing[] | null | undefined>(initial);
  const matches = rows?.slice(0, 12);
  useEffect(() => {
    let next = 0;
    let pending: number | undefined;
    let deadline: number | undefined;
    let active: AbortController | undefined;
    let disposed = false;
    function schedule(items: Listing[] | null, now: number) {
      window.clearTimeout(deadline);
      const times = items
        ?.slice(0, 12)
        .flatMap((m) => [Date.parse(m.deadline), Date.parse(m.starts)])
        .filter((t) => t > now);
      if (times?.length)
        deadline = window.setTimeout(
          refresh,
          Math.min(2147483647, Math.min(...times) - now + 500),
        );
    }
    async function update() {
      const controller = new AbortController();
      active = controller;
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      let data: Listing[] | null = null;
      try {
        const result = await createClient()
          .rpc("single_match_upcoming", {
            p_limit: home ? 3 : 13,
            p_offset: (page - 1) * 12,
          })
          .abortSignal(controller.signal);
        if (!result.error) data = result.data;
      } catch {
        /* Fail closed on transport errors. */
      } finally {
        window.clearTimeout(timeout);
      }
      if (disposed || controller !== active) return;
      active = undefined;
      setRows(data);
      schedule(data, Date.now());
    }
    function refresh() {
      if (document.hidden || pending !== undefined) return;
      pending = window.setTimeout(
        () => {
          pending = undefined;
          if (document.hidden) return;
          next = Date.now() + 5000;
          active?.abort();
          void update();
        },
        Math.max(0, next - Date.now()),
      );
    }
    function restored(e: PageTransitionEvent) {
      if (e.persisted) refresh();
    }
    function changed(e: StorageEvent) {
      if (e.key === listingChangeKey) refresh();
    }
    schedule(
      initial,
      Math.abs(Date.now() - rendered) > 60000 ? rendered : Date.now(),
    );
    if (seen.has(rendered)) {
      setRows(undefined);
      refresh();
    }
    if (seen.size >= 32) seen.delete(seen.values().next().value!);
    seen.add(rendered);
    const events = ["focus", "online"];
    events.forEach((event) => window.addEventListener(event, refresh));
    window.addEventListener("pageshow", restored);
    window.addEventListener("storage", changed);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      disposed = true;
      active?.abort();
      window.clearTimeout(deadline);
      window.clearTimeout(pending);
      events.forEach((event) => window.removeEventListener(event, refresh));
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("storage", changed);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [home, page, rendered, initial]);
  if (rows === undefined)
    return <p role="status">Refreshing Single Matches…</p>;
  return (
    <>
      {!matches ? (
        <p role="alert" className="arena-panel rounded p-5 text-sm">
          Single Matches are temporarily unavailable. Refresh to try again.
        </p>
      ) : matches.length ? (
        <PublicCards matches={matches} />
      ) : (
        <div className="arena-panel flex items-center gap-4 rounded p-5">
          <Crosshair className="size-8 shrink-0 text-arena-muted" aria-hidden />
          <div>
            <p className="font-bold">
              {page > 1 ? "No more matches" : "No upcoming Single Matches"}
            </p>
            <p className="mt-1 text-sm text-arena-muted">
              {page > 1
                ? "Return to the previous page to see earlier listings."
                : "Published matches will appear here. Check Player Hub for live rooms and results."}
            </p>
          </div>
        </div>
      )}
      {!home && (
        <div className="mt-6 flex gap-6 text-sm font-bold text-brand">
          {page > 1 && (
            <Link href={"/single-matches?page=" + (page - 1)}>← Previous</Link>
          )}
          {rows && rows.length > 12 && (
            <Link href={"/single-matches?page=" + (page + 1)}>Next →</Link>
          )}
        </div>
      )}
    </>
  );
}
function PublicCards({ matches }: { matches: Listing[] }) {
  return (
    <div
      className={
        "grid gap-5 " +
        (matches.length === 1
          ? ""
          : matches.length === 2
            ? "sm:grid-cols-2"
            : "sm:grid-cols-2 lg:grid-cols-3")
      }
    >
      {matches.map((m) => (
        <Link
          key={m.id}
          className={cardStyle}
          href={"/dashboard/single-matches?match=" + m.id}
        >
          <MatchCard m={m} wide={matches.length === 1} />
        </Link>
      ))}
    </div>
  );
}
