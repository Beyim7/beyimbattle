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
import { MobileBottomNav, type MobileNavItem, type MobileNavSection } from "@/components/layout/mobile-bottom-nav";
import { cn } from "@/lib/utils";

const MAIN_LINKS: MobileNavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/tournaments", label: "Tournaments & rooms", icon: Swords },
  { href: "/dashboard/teams", label: "Teams & invites", icon: Users },
  { href: "/dashboard/wallet", label: "Wallet", icon: Wallet },
  { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
  { href: "/dashboard/settings", label: "Profile & support", icon: Settings },
];

export function DashboardNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const sections = [
    { title: "Player hub", items: MAIN_LINKS.slice(0, 1) },
    { title: "Compete", items: MAIN_LINKS.slice(1, 4) },
    { title: "Account", items: MAIN_LINKS.slice(4) },
  ];

  return (
    <nav aria-label="Player dashboard" className="space-y-5 rounded-panel border border-arena-border bg-arena-surface p-3 shadow-panel">
      {sections.map((section) => (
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

      {isAdmin && (
        <Link
          href="/admin"
          className="flex min-h-11 items-center gap-3 rounded-control border border-brand/20 bg-brand/5 px-3 text-sm font-medium text-brand transition-colors hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
        >
          <Shield aria-hidden="true" className="h-4 w-4 shrink-0" />
          Admin control
        </Link>
      )}
    </nav>
  );
}

export function DashboardMobileNav({ isAdmin }: { isAdmin: boolean }) {
  const moreSections: MobileNavSection[] = [
    {
      title: "Your account",
      items: [
        { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
        { href: "/dashboard/settings", label: "Profile & support", icon: Settings },
        ...(isAdmin
          ? [{ href: "/admin", label: "Admin control", icon: Shield }]
          : []),
      ],
    },
  ];

  return (
    <MobileBottomNav
      label="More player navigation"
      tabs={[
        { href: "/dashboard", label: "Home", icon: LayoutDashboard },
        { href: "/dashboard/tournaments", label: "Events", icon: Swords },
        { href: "/dashboard/teams", label: "Teams", icon: Users },
        { href: "/dashboard/wallet", label: "Wallet", icon: Wallet },
      ]}
      moreSections={moreSections}
    />
  );
}

function isActive(pathname: string, href: string) {
  return href === "/dashboard"
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}
