"use client";

import { SectionNav } from "@/components/layout/section-nav";
import { InboxBadge } from "./inbox-badges";
import { useOptionalInbox } from "./inbox-provider";
import Link from "@/components/ui/app-link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Bell,
  ClipboardList,
  Coins,
  Gamepad2,
  Inbox,
  LayoutDashboard,
  Medal,
  Settings,
  Shield,
  ShieldAlert,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ADMIN_LINKS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/inbox", label: "Notifications", icon: Inbox },
  { href: "/admin/tournaments", label: "Tournaments", icon: Trophy },
  { href: "/admin/single-matches", label: "Single Matches", icon: Gamepad2 },
  { href: "/admin/registrations", label: "Registrations", icon: ClipboardList },
  { href: "/admin/matches", label: "Matches & Results", icon: Gamepad2 },
  { href: "/admin/leaderboard", label: "Leaderboard", icon: Medal },
  { href: "/admin/finance", label: "Deposits & Wallet", icon: Wallet },
  { href: "/admin/users", label: "Users & Teams", icon: Users },
  { href: "/admin/user-coins", label: "User Coins", icon: Coins },
  { href: "/admin/notifications", label: "Alerts & Support", icon: Bell },
  { href: "/admin/reports", label: "Reports", icon: BarChart3 },
  { href: "/admin/settings", label: "Payment & Site", icon: Settings },
  { href: "/admin/logs", label: "Audit & MFA", icon: Activity },
  { href: "/admin/mfa", label: "MFA Verification", icon: Shield },
];

export function AdminNav() {
  const pathname = usePathname();
  const { error, refresh, section } = useOptionalInbox() ?? {};
  const current = ADMIN_LINKS.find(item => item.href === pathname)?.label ?? "Admin panel";

  return (
    <SectionNav key={pathname} label="Admin panel" current={<>{current} <InboxBadge path="/admin/inbox" /></>}>
      {ADMIN_LINKS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/admin"
            ? pathname === "/admin"
            : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            aria-current={active ? "page" : undefined}
            href={item.href}
            className={cn(
              "flex min-h-11 items-center gap-2.5 rounded px-3 py-2 text-xs font-bold uppercase tracking-wider transition-colors",
              active
                ? "bg-brand text-brand-dark"
                : "text-arena-muted hover:bg-arena-elevated hover:text-arena-text"
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {item.label}
            <InboxBadge path={item.href} />
          </Link>
        );
      })}

      <div className="space-y-2 px-3 py-2 text-xs text-arena-muted">
        <p><span className="text-brand">●</span> Unread &nbsp; <span className="text-amber-400">●</span> Pending</p>
        {section && <Link className="block text-brand hover:underline" href={"/admin/inbox?section=" + section}>Review section activity</Link>}
        {section === "tournaments" && <Link className="block text-brand hover:underline" href="/admin/inbox?section=registrations">Review registrations</Link>}
        {error && pathname !== "/admin/inbox" && <button type="button" onClick={refresh} className="text-left hover:underline">{error} Retry</button>}
      </div>
      <Link
        href="/dashboard"
        className="mt-2 flex items-center gap-2.5 rounded border border-arena-border px-3 py-2 text-xs font-bold uppercase tracking-wider text-arena-muted hover:text-arena-text"
      >
        <ShieldAlert className="h-4 w-4 shrink-0" />
        Player View
      </Link>
    </SectionNav>
  );
}
