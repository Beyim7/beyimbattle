"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { InboxBadge } from "@/components/admin/inbox-badges";
import {
  Bell, CircleUserRound, Gamepad2, House, LayoutDashboard, LoaderCircle,
  Medal, Shield, Swords, Trophy, Users, Wallet, type LucideIcon,
} from "lucide-react";

// React attaches this stable ref in the commit that activates the Link handlers.
// No server marker, state update, or gating of native anchor behavior.
export function markNavigationReady(node: HTMLElement | null) {
  if (!node) return;
  node.dataset.navigationReady = "true";
  return () => { delete node.dataset.navigationReady; };
}

type Tab = [string, string, LucideIcon];
const arena: Tab[] = [
  ["/", "Home", House], ["/tournaments", "Events", Swords],
  ["/dashboard", "Player Hub", Gamepad2], ["/leaderboard", "Ranks", Medal],
  ["/dashboard/wallet", "Wallet", Wallet],
];
const player: Tab[] = [
  ["/dashboard", "My Hub", LayoutDashboard], ["/dashboard/tournaments", "Rooms", Swords],
  ["/dashboard/wallet", "Wallet", Wallet], ["/dashboard/notifications", "Inbox", Bell],
  ["/dashboard/settings", "Profile", CircleUserRound],
];
const staff: Tab[] = [
  ["/admin", "Admin", Shield], ["/admin/tournaments", "Events", Trophy],
  ["/admin/matches", "Matches", Gamepad2], ["/admin/registrations", "Entries", Users],
  ["/admin/finance", "Finance", Wallet],
];

function TabIcon({ icon: Icon }: { icon: LucideIcon }) {
  const { pending } = useLinkStatus();
  return pending ? <LoaderCircle aria-label="Loading" className="size-5 animate-spin" />
    : <Icon aria-hidden className="size-[21px]" strokeWidth={1.9} />;
}

export function MobileDock({ admin, unread, signedIn }: { signedIn: boolean; admin: boolean; unread: number }) {
  const path = usePathname();
  const tabs = admin && (path === "/admin" || path.startsWith("/admin/")) ? staff
    : path === "/dashboard" || path.startsWith("/dashboard/") ? player : arena;
  return (
    <nav ref={markNavigationReady} aria-label="Quick access" className="mobile-dock">
      {tabs.map(([href, label, icon]) => {
        const active = path === href || (href === "/tournaments" && path.startsWith("/tournaments/"));
        const target = !signedIn && href.startsWith("/dashboard") ? "/login?next=" + encodeURIComponent(href) : href;
        return (
          <Link key={href} href={target} prefetch={false} aria-current={active ? "page" : undefined}
            onClick={event => {
              if (active && href === path && !location.search && !location.hash &&
                  !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
                event.preventDefault();
                window.scrollTo({ top: 0 });
              }
            }}>
            <TabIcon icon={icon} />
            {label}
            {tabs === staff && <InboxBadge compact path={href === "/admin" ? "/admin/inbox" : href} />}
            {href === "/dashboard/notifications" && unread > 0 && (
              <span className="dock-count" aria-label={unread + " unread"}>{Math.min(unread, 99)}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
