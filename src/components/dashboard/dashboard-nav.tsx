"use client";

import { SectionNav } from "@/components/layout/section-nav";
import Link from "@/components/ui/app-link";
import { usePathname } from "next/navigation";
import {
  Bell,
  Gamepad2,
  LayoutDashboard,
  Settings,
  Shield,
  Swords,
  Users,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/tournaments", label: "My Tournaments & Rooms", icon: Swords },
  { href: "/dashboard/single-matches", label: "Single Matches", icon: Gamepad2 },
  { href: "/dashboard/teams", label: "Teams & Invites", icon: Users },
  { href: "/dashboard/wallet", label: "PKR Wallet", icon: Wallet },
  { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
  { href: "/dashboard/settings", label: "Profile & Support", icon: Settings },
];

export function DashboardNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const current = LINKS.find(item => item.href === pathname)?.label ?? "Player dashboard";

  return (
    <SectionNav key={pathname} label="Player dashboard" current={current}>
      {LINKS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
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
          </Link>
        );
      })}

      {isAdmin && (
        <Link
          href="/admin"
          className="mt-2 flex items-center gap-2.5 rounded border border-brand/40 bg-brand/10 px-3 py-2 text-xs font-bold uppercase tracking-wider text-brand hover:bg-brand/20"
        >
          <Shield className="h-4 w-4 shrink-0" />
          Admin Control
        </Link>
      )}
    </SectionNav>
  );
}
