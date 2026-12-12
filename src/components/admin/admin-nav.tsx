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
import {
  MobileBottomNav,
  type MobileNavItem,
  type MobileNavSection,
} from "@/components/layout/mobile-bottom-nav";
import { cn } from "@/lib/utils";

const ADMIN_SECTIONS: { title: string; items: MobileNavItem[] }[] = [
  {
    title: "Overview",
    items: [{ href: "/admin", label: "Overview", icon: LayoutDashboard }],
  },
  {
    title: "Competition",
    items: [
      { href: "/admin/tournaments", label: "Tournaments", icon: Trophy },
      { href: "/admin/registrations", label: "Registrations", icon: ClipboardList },
      { href: "/admin/matches", label: "Matches & results", icon: Gamepad2 },
      { href: "/admin/leaderboard", label: "Leaderboard", icon: Medal },
    ],
  },
  {
    title: "Finance & people",
    items: [
      { href: "/admin/finance", label: "Deposits & wallet", icon: Wallet },
      { href: "/admin/users", label: "Users & teams", icon: Users },
      { href: "/admin/user-coins", label: "User Coins", icon: Coins },
    ],
  },
  {
    title: "Platform",
    items: [
      { href: "/admin/notifications", label: "Alerts & support", icon: Bell },
      { href: "/admin/reports", label: "Reports", icon: BarChart3 },
      { href: "/admin/settings", label: "Payment & site", icon: Settings },
      { href: "/admin/logs", label: "Audit & MFA devices", icon: Activity },
      { href: "/admin/mfa", label: "MFA verification", icon: Shield },
    ],
  },
];

export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Admin panel" className="space-y-5 rounded-panel border border-arena-border bg-arena-surface p-3 shadow-panel">
      {ADMIN_SECTIONS.map((section) => (
        <section key={section.title} aria-label={section.title}>
          <h2 className="mb-1 px-3 text-xs font-medium text-arena-subtle">
            {section.title}
          </h2>
          <ul className="space-y-0.5">
            {section.items.map((item) => {
              const Icon = item.icon;
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-control px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                      active
                        ? "bg-brand/10 text-brand"
                        : "text-arena-muted hover:bg-arena-elevated hover:text-arena-text"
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

      <Link
        href="/dashboard"
        className="flex min-h-11 items-center gap-3 rounded-control border border-arena-border px-3 text-sm font-medium text-arena-muted transition-colors hover:bg-arena-elevated hover:text-arena-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
      >
        <ShieldAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
        Player view
      </Link>
    </nav>
  );
}

export function AdminMobileNav() {
  const moreSections: MobileNavSection[] = [
    {
      title: "Events",
      items: [
        { href: "/admin/registrations", label: "Registrations", icon: ClipboardList },
        { href: "/admin/matches", label: "Matches & results", icon: Gamepad2 },
        { href: "/admin/leaderboard", label: "Leaderboard", icon: Medal },
      ],
    },
    {
      title: "Operations",
      items: [
        { href: "/admin/reports", label: "Reports", icon: BarChart3 },
        { href: "/admin/notifications", label: "Notifications & support", icon: Bell },
        { href: "/admin/settings", label: "Payment & site settings", icon: Settings },
      ],
    },
    {
      title: "People & security",
      items: [
        { href: "/admin/user-coins", label: "User Coins", icon: Coins },
        { href: "/admin/logs", label: "Logs & audit", icon: Activity },
        { href: "/admin/mfa", label: "MFA", icon: Shield },
        { href: "/dashboard", label: "Player view", icon: ShieldAlert },
      ],
    },
  ];

  return (
    <MobileBottomNav
      label="More admin navigation"
      tabs={[
        { href: "/admin", label: "Overview", icon: LayoutDashboard },
        { href: "/admin/tournaments", label: "Events", icon: Trophy },
        { href: "/admin/finance", label: "Finance", icon: Wallet },
        { href: "/admin/users", label: "Users", icon: Users },
      ]}
      moreSections={moreSections}
    />
  );
}

function isActive(pathname: string, href: string) {
  return href === "/admin"
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}
