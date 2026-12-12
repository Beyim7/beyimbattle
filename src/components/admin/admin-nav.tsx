"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Bell,
  ClipboardList,
  Coins,
  Gamepad2,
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
  { href: "/admin/tournaments", label: "Tournaments", icon: Trophy },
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

  return (
    <nav aria-label="Admin panel" className="arena-panel flex flex-col gap-1 rounded p-2">
      {ADMIN_LINKS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/admin"
            ? pathname === "/admin"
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

      <Link
        href="/dashboard"
        className="mt-2 flex items-center gap-2.5 rounded border border-arena-border px-3 py-2 text-xs font-bold uppercase tracking-wider text-arena-muted hover:text-arena-text"
      >
        <ShieldAlert className="h-4 w-4 shrink-0" />
        Player View
      </Link>
    </nav>
  );
}
