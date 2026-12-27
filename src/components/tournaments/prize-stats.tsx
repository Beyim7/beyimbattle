"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatPkr } from "@/lib/utils";

export function PrizeStats({ active, initialDistributed }: {
  active: number | undefined;
  initialDistributed: string | null;
}) {
  const [distributed, setDistributed] = useState(initialDistributed);

  // Refresh only the public scalar. Never subscribe to private wallet events.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let request: AbortController | undefined;
    function schedule() {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(refresh, 60_000);
    }
    async function refresh() {
      if (document.hidden || request) return;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 8_000);
      try {
        const { data, error } = await createClient().rpc("total_prize_distributed").abortSignal(controller.signal);
        if (request && !controller.signal.aborted && !error) setDistributed(data);
        else if (request) setDistributed(null);
      } catch {
        if (request) setDistributed(null);
      } finally {
        clearTimeout(timeout);
        if (request) {
          request = undefined;
          schedule();
        }
      }
    }
    schedule();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      clearTimeout(timer);
      request?.abort();
      request = undefined;
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, []);

  const paid = typeof distributed === "string" && /^\d+$/.test(distributed)
    ? `PKR ${BigInt(distributed).toLocaleString("en-PK")}`
    : "Unavailable";
  return (
    <section aria-label="Tournament prize statistics" className="arena-stats border-b border-arena-border bg-arena-surface">
      <div className="mx-auto grid max-w-4xl grid-cols-2 divide-x divide-arena-border px-2 py-4 text-center sm:px-6 sm:py-5">
        {[
          ["Active Prize Pools", active == null ? "Unavailable" : formatPkr(active)],
          ["Total Prize Money Distributed", paid],
        ].map(([label, value]) => (
          <div key={label} className="row-span-2 grid min-w-0 grid-rows-subgrid gap-y-1 px-2">
            <p className="self-center text-balance text-[11px] font-bold uppercase tracking-widest text-arena-muted">
              {label}
            </p>
            <p className="break-words font-display text-xl font-black text-brand tabular-nums sm:text-2xl lg:text-3xl">
              {value}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
