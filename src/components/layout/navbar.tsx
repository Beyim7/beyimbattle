"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X, Bell, Shield, LogOut, Wallet, Download } from "lucide-react";
import { useInstallApp } from "@/components/pwa/install-app-provider";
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
  { href: "/dashboard", label: "Player Hub" },
  { href: "/tournaments", label: "Tournaments" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/halal", label: "Halal" },
  { href: "/coins", label: "Coins" },
  { href: "/rules", label: "Rules" },
];

export function Navbar({ viewer }: { viewer: NavbarViewer | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const { isInstalled, installApp } = useInstallApp();

  async function handleSignOut() {
    if (signingOut) return;
    setSignOutError("");
    setSigningOut(true);
    try {
      const { error } = await createClient().auth.signOut();
      if (error) {
        setSignOutError(error.message);
        return;
      }
      setMobileOpen(false);
      router.push("/");
      router.refresh();
    } catch {
      setSignOutError("Could not sign out. Check your connection and retry.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-arena-border bg-arena-bg/95 backdrop-blur">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-brand-dark"
      >
        Skip to main content
      </a>

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
        <BrandLogo href="/" />

        <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
          {PUBLIC_LINKS.map((item) => {
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "text-xs font-bold uppercase tracking-wider transition-colors",
                  active
                    ? "text-brand"
                    : "text-arena-muted hover:text-arena-text"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {viewer ? (
            <>
              <Link
                href="/dashboard/wallet"
                className="inline-flex items-center gap-1.5 rounded border border-arena-border bg-arena-surface px-2.5 py-1.5 font-mono text-xs font-semibold text-brand hover:border-brand/60"
              >
                <Wallet className="h-3.5 w-3.5" />
                {formatPkr(viewer.walletBalance)}
              </Link>

              <Link
                href="/dashboard/notifications"
                aria-label={`Notifications (${viewer.unreadNotifications} unread)`}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded border border-arena-border bg-arena-surface text-arena-muted hover:border-brand/50 hover:text-arena-text"
              >
                <Bell className="h-4 w-4" />
                {viewer.unreadNotifications > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-black text-brand-dark">
                    {viewer.unreadNotifications > 9
                      ? "9+"
                      : viewer.unreadNotifications}
                  </span>
                )}
              </Link>

              <Link href="/dashboard">
                <Button variant="secondary" size="sm">
                  @{viewer.username}
                </Button>
              </Link>

              {viewer.isAdmin && (
                <Link href="/admin">
                  <Button variant="primary" size="sm">
                    <Shield className="h-3.5 w-3.5" /> Admin
                  </Button>
                </Link>
              )}

              <Button
                variant="ghost"
                size="sm"
                onClick={handleSignOut}
                disabled={signingOut}
                loading={signingOut}
                loadingLabel="Signing out..."
                aria-label={signingOut ? "Signing out" : "Sign out"}
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <>
              <Link href="/login">
                <Button variant="ghost" size="sm">
                  Sign in
                </Button>
              </Link>
              <Link href="/register">
                <Button variant="primary" size="sm">
                  Join the Zone
                </Button>
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded border border-arena-border bg-arena-surface text-arena-text md:hidden"
          aria-expanded={mobileOpen}
          aria-controls="mobile-menu"
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          onClick={() => setMobileOpen((prev) => !prev)}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div
          id="mobile-menu"
          className="border-t border-arena-border bg-arena-surface px-4 py-4 md:hidden"
        >
          <nav aria-label="Mobile" className="flex flex-col gap-2">
            {PUBLIC_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded px-3 py-2 text-sm font-bold uppercase tracking-wider text-arena-text hover:bg-arena-elevated"
              >
                {item.label}
              </Link>
            ))}

            {!isInstalled && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void installApp();
                }}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-brand/40 bg-brand/10 px-3 py-3 text-sm font-black uppercase tracking-[0.12em] text-brand transition-colors hover:bg-brand/15"
              >
                <Download className="h-4 w-4" />
                INSTALL APP
              </button>
            )}

            <div className="my-2 border-t border-arena-border" />

            {viewer ? (
              <>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="rounded px-3 py-2 text-sm font-bold text-brand hover:bg-arena-elevated"
                >
                  Player Dashboard (@{viewer.username})
                </Link>
                <Link
                  href="/dashboard/wallet"
                  onClick={() => setMobileOpen(false)}
                  className="rounded px-3 py-2 font-mono text-sm text-arena-text hover:bg-arena-elevated"
                >
                  Wallet: {formatPkr(viewer.walletBalance)}
                </Link>
                <Link
                  href="/dashboard/notifications"
                  onClick={() => setMobileOpen(false)}
                  className="rounded px-3 py-2 text-sm text-arena-text hover:bg-arena-elevated"
                >
                  Notifications ({viewer.unreadNotifications} unread)
                </Link>
                {viewer.isAdmin && (
                  <Link
                    href="/admin"
                    onClick={() => setMobileOpen(false)}
                    className="rounded bg-brand/10 px-3 py-2 text-sm font-bold text-brand"
                  >
                    Admin Panel
                  </Link>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleSignOut}
                  disabled={signingOut}
                  loading={signingOut}
                  loadingLabel="Signing out..."
                  className="mt-1 w-full justify-start px-3 text-left"
                >
                  Sign out
                </Button>
              </>
            ) : (
              <div className="flex gap-2 pt-1">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1"
                >
                  <Button variant="secondary" className="w-full">
                    Sign in
                  </Button>
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1"
                >
                  <Button variant="primary" className="w-full">
                    Register
                  </Button>
                </Link>
              </div>
            )}
          </nav>
        </div>
      )}
      {signOutError && (
        <div role="alert" className="absolute right-4 top-full z-50 mt-2 max-w-sm rounded border border-arena-borderStrong bg-arena-elevated px-3 py-2 text-xs text-arena-text shadow-xl">
          {signOutError}
        </div>
      )}
    </header>
  );
}
