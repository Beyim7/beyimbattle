"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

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
