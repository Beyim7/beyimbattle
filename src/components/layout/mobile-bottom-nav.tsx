"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MobileNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export interface MobileNavSection {
  title: string;
  items: MobileNavItem[];
}

export function MobileBottomNav({
  label,
  tabs,
  moreSections,
}: {
  label: string;
  tabs: MobileNavItem[];
  moreSections: MobileNavSection[];
}) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const dialogId = useId();
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const aTabIsActive = tabs.some((item) => isNavItemActive(pathname, item.href));
  const moreIsActive =
    !aTabIsActive &&
    moreSections.some((section) =>
      section.items.some((item) => isNavItemActive(pathname, item.href))
    );

  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isOpen) return;

    closeRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsOpen(false);
        requestAnimationFrame(() => triggerRef.current?.focus());
        return;
      }

      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  function closeAndRestoreFocus() {
    setIsOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }

  return (
    <>
      <nav
        aria-label={label}
        className="fixed inset-x-0 bottom-0 z-50 border-t border-arena-border/80 bg-arena-bg/95 pb-[env(safe-area-inset-bottom)] shadow-raised backdrop-blur-xl lg:hidden"
      >
        <ul className="mx-auto grid h-16 max-w-xl grid-cols-5 items-stretch px-1.5">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(pathname, item.href);
            return (
              <li key={item.href} className="min-w-0">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-full min-w-0 flex-col items-center justify-center gap-1 rounded-control px-1 text-[11px] font-medium leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                    active
                      ? "text-brand"
                      : "text-arena-muted hover:text-arena-text"
                  )}
                >
                  <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                  <span className="max-w-full truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
          <li className="min-w-0">
            <button
              ref={triggerRef}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={isOpen}
              aria-controls={dialogId}
              onClick={() => setIsOpen(true)}
              className={cn(
                "flex h-full w-full min-w-0 flex-col items-center justify-center gap-1 rounded-control px-1 text-[11px] font-medium leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                moreIsActive || isOpen
                  ? "text-brand"
                  : "text-arena-muted hover:text-arena-text"
              )}
            >
              <MoreHorizontal aria-hidden="true" className="h-5 w-5 shrink-0" />
              <span>More</span>
            </button>
          </li>
        </ul>
      </nav>

      {isOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            tabIndex={-1}
            onClick={closeAndRestoreFocus}
            className="absolute inset-0 h-full w-full bg-black/60 backdrop-blur-[2px]"
          />
          <section
            ref={panelRef}
            id={dialogId}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="absolute inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto overscroll-contain rounded-t-large border border-arena-border bg-arena-surface px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-5 shadow-raised"
          >
            <div className="mx-auto w-full max-w-xl">
              <div className="mb-5 flex items-center justify-between gap-4">
                <h2 id={titleId} className="font-display text-xl font-semibold tracking-tight text-arena-text">
                  {label}
                </h2>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={closeAndRestoreFocus}
                  className="min-h-11 rounded-control px-4 text-sm font-medium text-arena-muted hover:bg-arena-elevated hover:text-arena-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
                >
                  Close
                </button>
              </div>

              <div className="space-y-6">
                {moreSections.map((section) => (
                  <section key={section.title} aria-label={section.title}>
                    <h3 className="mb-2 text-xs font-medium text-arena-subtle">
                      {section.title}
                    </h3>
                    <ul className="grid gap-1 sm:grid-cols-2">
                      {section.items.map((item) => {
                        const Icon = item.icon;
                        const active = isNavItemActive(pathname, item.href);
                        return (
                          <li key={`${section.title}-${item.href}`}>
                            <Link
                              href={item.href}
                              aria-current={active ? "page" : undefined}
                              onClick={() => setIsOpen(false)}
                              className={cn(
                                "flex min-h-12 items-center gap-3 rounded-control px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                                active
                                  ? "bg-brand/10 text-brand"
                                  : "text-arena-text hover:bg-arena-elevated"
                              )}
                            >
                              <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                              <span className="min-w-0 truncate">{item.label}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function isNavItemActive(pathname: string, href: string) {
  return href === "/" || href === "/dashboard" || href === "/admin"
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}
