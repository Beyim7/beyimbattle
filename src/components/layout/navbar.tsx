"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "@/components/ui/app-link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X, Bell, Shield, LogOut, Wallet, Download } from "lucide-react";
import { useInstallApp } from "@/components/pwa/install-app-provider";
import { logoutWithPush, reconcilePush } from "@/lib/player-push-browser";
import { BrandLogo } from "@/components/brand-logo";
import { MobileDock, markNavigationReady } from "./mobile-dock";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn, formatPkr } from "@/lib/utils";

export interface NavbarViewer {
  id: string;
  username: string;
  isAdmin: boolean;
  playerPush?: boolean;
  walletBalance: number | null;
  unreadNotifications: number | null;
  latestUnreadId: string;
}

const PUBLIC_LINKS = [
  { href: "/dashboard", label: "Player Hub" },
  { href: "/single-matches", label: "Single Match" },
  { href: "/tournaments", label: "Tournaments" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/halal", label: "Halal" },
  { href: "/coins", label: "Coins" },
];

export function Navbar({ viewer }: { viewer: NavbarViewer | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const isCurrent = (href: string) => pathname === href || pathname.startsWith(href + "/");
  useEffect(() => setMobileOpen(false), [pathname]);
  useEffect(() => {
    if (!mobileOpen) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && !header.current?.contains(event.target)) setMobileOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setMobileOpen(false);
      toggle.current?.focus();
    }
    const wide = window.matchMedia("(min-width: 1280px)");
    const close = () => setMobileOpen(false);
    wide.addEventListener("change", close);
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      wide.removeEventListener("change", close);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [mobileOpen]);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const { isInstalled, installApp } = useInstallApp();

  // Realtime is optional. Refresh the existing server-rendered count and inbox
  // when an unread item is replaced, even if the count stays the same.
  const userId = viewer?.id;
  useEffect(() => {
    const retry = () => { void reconcilePush(userId, false, !!viewer?.playerPush).catch(() => {}); };
    const resume = () => { if (document.visibilityState === "visible") retry(); };
    retry();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", retry);
    window.addEventListener("pageshow", retry);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", retry);
      window.removeEventListener("pageshow", retry);
    };
  }, [userId, viewer?.playerPush]);
  const unread = viewer?.unreadNotifications;
  const latest = viewer?.latestUnreadId;
  const inInbox = pathname === "/dashboard/notifications";
  useEffect(() => {
    if (!userId || inInbox) return;
    let active = true;
    let pending = false;
    async function checkInbox() {
      if (document.hidden || pending || !userId) return;
      pending = true;
      try {
        const { createClient } = await import("@/lib/supabase/client");
        if (!active || document.hidden) return;
        const { data, error, count } = await createClient().from("notifications")
          .select("id", { count: "exact" }).eq("user_id", userId).eq("is_read", false)
          .order("created_at", { ascending: false }).order("id").limit(1);
        if (!active || error || count === null) return;
        const next = data?.[0]?.id ?? "";
        if (count !== unread || (latest !== undefined && next !== latest)) router.refresh();
      } catch {
        // Keep the last server count until the next successful check.
      } finally { pending = false; }
    }
    // NavbarShell has just read the count. Poll only after the interval or on return.
    const timer = setInterval(checkInbox, 30000);
    document.addEventListener("visibilitychange", checkInbox);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", checkInbox);
    };
  }, [userId, unread, latest, inInbox, router]);

  async function handleSignOut() {
    if (signingOut) return;
    setSignOutError("");
    setSigningOut(true);
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const result = await logoutWithPush(userId, createClient().auth);
      if (result === "changed") {
        router.refresh();
        return;
      }
      if (result === "failed") {
        setSignOutError("Could not sign out. Please retry.");
        return;
      }
      setMobileOpen(false);
      window.location.assign("/");
    } catch {
      setSignOutError("Could not sign out. Check your connection and retry.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <>
    <header ref={header} className="app-header sticky top-0 z-40 border-b border-arena-border bg-arena-bg/95 backdrop-blur">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-brand-dark"
      >
        Skip to main content
      </a>

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2 sm:px-6 sm:py-3.5 lg:px-8">
        <BrandLogo href="/" />

        <nav ref={markNavigationReady} aria-label="Primary" className="hidden shrink-0 items-center gap-3 xl:flex 2xl:gap-4">
          {PUBLIC_LINKS.map((item) => {
            const active = isCurrent(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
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

        {/* Keep both primary link groups in the first hydration pass. React can
            hydrate the account tools independently in this nested boundary. */}
        <Suspense fallback={null}>
        <div className="hidden items-center gap-3 xl:flex">
          {viewer ? (
            <>
              <Link
                href="/dashboard/wallet"
                className="inline-flex items-center gap-1.5 rounded border border-arena-border bg-arena-surface px-2.5 py-1.5 font-mono text-xs font-semibold text-brand hover:border-brand/60"
              >
                <Wallet className="h-3.5 w-3.5" />
                {viewer.walletBalance === null ? "Balance unavailable" : formatPkr(viewer.walletBalance)}
              </Link>

              <Link
                href="/dashboard/notifications"
                aria-label={`Notifications (${viewer.unreadNotifications ?? "unknown"} unread)`}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded border border-arena-border bg-arena-surface text-arena-muted hover:border-brand/50 hover:text-arena-text"
              >
                <Bell className="h-4 w-4" />
                {viewer.unreadNotifications !== null && viewer.unreadNotifications > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-black text-brand-dark">
                    {viewer.unreadNotifications > 9
                      ? "9+"
                      : viewer.unreadNotifications}
                  </span>
                )}
              </Link>

              <Link href="/dashboard" className={buttonVariants({variant:"secondary",size:"sm"})}>
                  <span className="max-w-28 truncate">@{viewer.username}</span>
                
              </Link>

              {viewer.isAdmin && (
                <Link href="/admin" className={buttonVariants({variant:"primary",size:"sm"})}>
                    <Shield className="h-3.5 w-3.5" /> Admin
                  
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
              <Link href="/login" className={buttonVariants({variant:"ghost",size:"sm"})}>
                  Sign in
                
              </Link>
              <Link href="/register" className={buttonVariants({variant:"primary",size:"sm"})}>
                  Join the Zone
                
              </Link>
            </>
          )}
        </div>

        <div className="ml-auto flex items-center gap-3 xl:hidden">
          {viewer ? (
            <Link href="/dashboard/notifications" onClick={() => setMobileOpen(false)}
              aria-label={`Notifications (${viewer.unreadNotifications ?? "unknown"} unread)`}
              className="relative grid size-11 place-items-center">
              <Bell className="size-5" />
              {!!viewer.unreadNotifications && <span className="absolute right-2 top-2 size-2 rounded-full bg-brand" />}
            </Link>
          ) : (
            <Link href="/login" onClick={() => setMobileOpen(false)} className="px-1 py-3 text-sm font-bold text-brand">Sign in</Link>
          )}
          <button
            ref={toggle}
            type="button"
            className="inline-flex size-11 items-center justify-center rounded border border-arena-border bg-arena-surface text-arena-text"
            aria-expanded={mobileOpen}
            aria-controls={mobileOpen ? "mobile-menu" : undefined}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        </Suspense>
      </div>

      {mobileOpen && (
        <div
          id="mobile-menu"
          className="absolute inset-x-0 top-full max-h-[calc(100dvh-74px)] overflow-y-auto overscroll-contain border-y border-arena-border bg-arena-surface p-4 shadow-2xl xl:hidden"
        >
          <nav aria-label="Mobile" className="flex flex-col gap-2">
            {PUBLIC_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                aria-current={isCurrent(item.href) ? "page" : undefined}
                className="rounded px-3 py-3 text-sm font-bold uppercase tracking-wider text-arena-text hover:bg-arena-elevated aria-[current=page]:bg-brand/10 aria-[current=page]:text-brand"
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
                  Wallet: {viewer.walletBalance === null ? "Balance unavailable" : formatPkr(viewer.walletBalance)}
                </Link>
                <Link
                  href="/dashboard/notifications"
                  onClick={() => setMobileOpen(false)}
                  className="rounded px-3 py-2 text-sm text-arena-text hover:bg-arena-elevated"
                >
                  Notifications ({viewer.unreadNotifications ?? "unknown"} unread)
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
                  <span className={buttonVariants({variant:"secondary",className:"w-full"})}>
                    Sign in
                  </span>
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1"
                >
                  <span className={buttonVariants({variant:"primary",className:"w-full"})}>
                    Register
                  </span>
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
    <MobileDock signedIn={!!viewer} admin={viewer?.isAdmin === true} unread={viewer?.unreadNotifications ?? 0} />
    </>
  );
}
