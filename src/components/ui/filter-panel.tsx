"use client";

import { useId, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

export function FilterForm({ action, className, children }: {
  action: "/tournaments" | "/leaderboard"; className: string; children: ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <form action={action} method="get" className={className} aria-busy={pending}
      onSubmit={event => {
        event.preventDefault();
        if (pending) return;
        const query = new URLSearchParams();
        new FormData(event.currentTarget).forEach((value, key) => {
          if (typeof value === "string" && value) query.append(key, value);
        });
        const href = action + (query.size ? "?" + query : "");
        start(() => {
          if (href === location.pathname + location.search) router.refresh();
          else router.push(href);
        });
      }}>
      {children}
      {pending && <span role="status" className="sr-only">Updating results</span>}
    </form>
  );
}

// Keep one GET form for desktop and mobile so links, history and reset stay in sync.
export function FilterPanel({ children, active }: { children: ReactNode; active: number }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className="contents" onKeyDown={event => {
      if (open && event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }}>
      <button type="button" ref={trigger} onClick={() => setOpen(!open)}
        aria-controls={id} aria-expanded={open}
        className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-arena-borderStrong px-3 text-sm font-bold aria-expanded:text-brand md:hidden">
        <SlidersHorizontal className="size-4" aria-hidden />
        Filters{active > 0 ? " (" + active + ")" : ""}
        <ChevronDown aria-hidden className={open ? "size-4 rotate-180" : "size-4"} />
      </button>
      <div id={id} className={`col-span-full gap-2 md:contents ${open ? "grid" : "hidden"}`}>
        {children}
      </div>
    </div>
  );
}
