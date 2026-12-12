"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, LogOut, Menu, Shield, Wallet, X } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { cn, formatPkr } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";

export interface NavbarViewer {
  id: string;
  username: string;
  isAdmin: boolean;
  walletBalance: number;
  unreadNotifications: number;
}

const PUBLIC_LINKS = [
  { href: "/tournaments", label: "Tournaments" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/teams", label: "Teams" },
  { href: "/players", label: "Players" },
  { href: "/rules", label: "Rules" },
];

export function Navbar({ viewer }: { viewer: NavbarViewer | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    setMobileOpen(false);
    router.push("/");
    router.refresh();
    setSigningOut(false);
  }

  return (
    <header className="sticky top-0 z-40 border-b border-arena-border/80 bg-arena-bg/95 backdrop-blur-xl">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-brand-dark"
      >
        Skip to main content
      </a>

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
        <BrandLogo href="/" />

        <nav aria-label="Primary" className="hidden items-center gap-5 lg:flex">
          {PUBLIC_LINKS.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                  active ? "text-brand" : "text-arena-muted hover:text-arena-text"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          {viewer ? (
            <>
              <Link
                href="/dashboard/wallet"
                className="inline-flex min-h-10 items-center gap-2 rounded-control px-3 font-mono text-xs font-medium text-arena-muted transition-colors hover:bg-arena-elevated hover:text-brand"
              >
                <Wallet aria-hidden="true" className="h-4 w-4" />
                {formatPkr(viewer.walletBalance)}
              </Link>
              <Link
                href="/dashboard/notifications"
                aria-label={`Notifications (${viewer.unreadNotifications} unread)`}
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-control text-arena-muted transition-colors hover:bg-arena-elevated hover:text-arena-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
              >
                <Bell aria-hidden="true" className="h-4 w-4" />
                {viewer.unreadNotifications > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-brand-dark">
                    {viewer.unreadNotifications > 9 ? "9+" : viewer.unreadNotifications}
                  </span>
                )}
              </Link>
              <Link href="/dashboard">
                <Button variant="secondary" size="sm">@{viewer.username}</Button>
              </Link>
              {viewer.isAdmin && (
                <Link href="/admin">
                  <Button variant="primary" size="sm">
                    <Shield aria-hidden="true" className="h-3.5 w-3.5" /> Admin
                  </Button>
                </Link>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSignOut}
                disabled={signingOut}
                aria-label={signingOut ? "Signing out" : "Sign out"}
              >
                <LogOut aria-hidden="true" className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <>
              <Link href="/login">
                <Button variant="ghost" size="sm">Sign in</Button>
              </Link>
              <Link href="/register">
                <Button variant="primary" size="sm">Create account</Button>
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="inline-flex h-11 w-11 items-center justify-center rounded-control text-arena-muted transition-colors hover:bg-arena-elevated hover:text-arena-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 lg:hidden"
          aria-expanded={mobileOpen}
          aria-controls="mobile-menu"
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          onClick={() => setMobileOpen((prev) => !prev)}
        >
          {mobileOpen ? <X aria-hidden="true" className="h-5 w-5" /> : <Menu aria-hidden="true" className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div id="mobile-menu" className="border-t border-arena-border/80 bg-arena-surface px-4 py-4 lg:hidden">
          <nav aria-label="Mobile" className="mx-auto flex max-w-xl flex-col gap-1">
            {PUBLIC_LINKS.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center rounded-control px-3 text-sm font-medium transition-colors hover:bg-arena-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                    active ? "text-brand" : "text-arena-text"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}

            <div className="my-2 border-t border-arena-border/80" />

            {viewer ? (
              <>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-11 items-center rounded-control px-3 text-sm font-medium text-brand hover:bg-arena-elevated"
                >
                  Player Hub · @{viewer.username}
                </Link>
                <Link
                  href="/dashboard/wallet"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-11 items-center gap-2 rounded-control px-3 text-sm text-arena-text hover:bg-arena-elevated"
                >
                  <Wallet aria-hidden="true" className="h-4 w-4 text-arena-muted" />
                  Wallet · {formatPkr(viewer.walletBalance)}
                </Link>
                <Link
                  href="/dashboard/notifications"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-11 items-center gap-2 rounded-control px-3 text-sm text-arena-text hover:bg-arena-elevated"
                >
                  <Bell aria-hidden="true" className="h-4 w-4 text-arena-muted" />
                  Notifications · {viewer.unreadNotifications} unread
                </Link>
                {viewer.isAdmin && (
                  <Link
                    href="/admin"
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-11 items-center gap-2 rounded-control bg-brand/10 px-3 text-sm font-semibold text-brand"
                  >
                    <Shield aria-hidden="true" className="h-4 w-4" /> Admin Control
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={signingOut}
                  className="mt-1 flex min-h-11 items-center gap-2 rounded-control px-3 text-left text-sm font-medium text-red-300 transition-colors hover:bg-arena-elevated disabled:opacity-60"
                >
                  <LogOut aria-hidden="true" className="h-4 w-4" />
                  {signingOut ? "Signing out…" : "Sign out"}
                </button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link href="/login" onClick={() => setMobileOpen(false)}>
                  <Button variant="secondary" className="w-full">Sign in</Button>
                </Link>
                <Link href="/register" onClick={() => setMobileOpen(false)}>
                  <Button variant="primary" className="w-full">Create account</Button>
                </Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
