"use client";

import { usePathname } from "next/navigation";
import {
  BookOpen,
  CircleHelp,
  Home,
  LogIn,
  Medal,
  Shield,
  Trophy,
  UserRound,
  Users,
  Wallet,
  Bell,
} from "lucide-react";
import type { NavbarViewer } from "@/components/layout/navbar";
import { MobileBottomNav, type MobileNavItem, type MobileNavSection } from "@/components/layout/mobile-bottom-nav";

const PUBLIC_TABS: MobileNavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/tournaments", label: "Events", icon: Trophy },
  { href: "/leaderboard", label: "Ranks", icon: Medal },
  { href: "/teams", label: "Teams", icon: Users },
];

export function PublicMobileNav({ viewer }: { viewer: NavbarViewer | null }) {
  const pathname = usePathname();
  if (pathname.startsWith("/dashboard") || pathname.startsWith("/admin")) {
    return null;
  }

  const accountItems: MobileNavItem[] = viewer
    ? [
        { href: "/dashboard", label: `Player Hub · @${viewer.username}`, icon: UserRound },
        { href: "/dashboard/wallet", label: "Wallet", icon: Wallet },
        { href: "/dashboard/notifications", label: "Notifications", icon: Bell },
        ...(viewer.isAdmin
          ? [{ href: "/admin", label: "Admin Control", icon: Shield }]
          : []),
      ]
    : [
        { href: "/login", label: "Sign in", icon: LogIn },
        { href: "/register", label: "Create account", icon: UserRound },
      ];

  const sections: MobileNavSection[] = [
    {
      title: "Discover",
      items: [
        { href: "/players", label: "Players", icon: Users },
        { href: "/rules", label: "Rules & fair play", icon: BookOpen },
      ],
    },
    {
      title: "BEYIM",
      items: [
        { href: "/about", label: "About", icon: Shield },
        { href: "/contact", label: "Contact & support", icon: CircleHelp },
        { href: "/privacy", label: "Privacy", icon: BookOpen },
        { href: "/terms", label: "Terms", icon: BookOpen },
      ],
    },
    { title: "Account", items: accountItems },
  ];

  return (
    <MobileBottomNav
      label="More public navigation"
      tabs={PUBLIC_TABS}
      moreSections={sections}
    />
  );
}
