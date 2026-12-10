"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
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
  { href: "/dashboard/teams", label: "Teams & Invites", icon: Users },
  { href: "/dashboard/wallet", label: "PKR Wallet", icon: Wallet },
  { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
  { href: "/dashboard/settings", label: "Profile & Support", icon: Settings },
];

export function DashboardNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Player dashboard" className="arena-panel flex flex-col gap-1 rounded p-2">
      {LINKS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-2.5 rounded px-3 py-2 text-xs font-bold uppercase tracking-wider transition-colors",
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
    </nav>
  );
}
