"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export function SectionNav({ label, current, children }: {
  label: string;
  current: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <nav aria-label={label} className="arena-panel rounded p-2"
      onKeyDown={event => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          toggle.current?.focus();
        }
      }}>
      <button type="button" ref={toggle} aria-controls={id} aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left text-sm font-bold lg:hidden">
        <span>{current}</span>
        <span className="inline-flex items-center gap-1 text-xs uppercase text-brand">
          Menu <ChevronDown aria-hidden className={open ? "size-4 rotate-180" : "size-4"} />
        </span>
      </button>
      <div id={id} className={`${open ? "grid" : "hidden"} gap-1 sm:grid-cols-2 lg:flex lg:flex-col`}
        onClick={event => {
          if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
        }}>
        {children}
      </div>
    </nav>
  );
}
