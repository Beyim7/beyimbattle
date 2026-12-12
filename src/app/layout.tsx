import type { Metadata, Viewport } from "next";
import "./globals.css";
import { createClient } from "@/lib/supabase/server";
import { getViewerContext } from "@/lib/auth";
import { Navbar, type NavbarViewer } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { PublicMobileNav } from "@/components/layout/public-mobile-nav";

export const metadata: Metadata = {
  title: {
    default: "BEYIM BATTLE ZONE | Pakistan PUBG Mobile Esports",
    template: "%s | BEYIM BATTLE ZONE",
  },
  description:
    "Find your lobby. Bring your squad. Earn your place. Competitive PUBG Mobile tournaments in Pakistan with PKR prize pools.",
};

export const viewport: Viewport = {
  themeColor: "#F5F5F7",
  colorScheme: "light",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const viewer = await getViewerContext();
  let navViewer: NavbarViewer | null = null;

  if (viewer.user && viewer.profile) {
    const supabase = await createClient();
    const [{ data: wallet }, { count: unreadCount }] = await Promise.all([
      supabase
        .from("wallets")
        .select("balance, reserved_balance")
        .eq("user_id", viewer.user.id)
        .maybeSingle(),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", viewer.user.id)
        .eq("is_read", false),
    ]);

    navViewer = {
      id: viewer.user.id,
      username: viewer.profile.username,
      isAdmin: viewer.isAdmin,
      walletBalance: Math.max(
        0,
        (wallet?.balance ?? 0) - (wallet?.reserved_balance ?? 0)
      ),
      unreadNotifications: unreadCount ?? 0,
    };
  }

  return (
    <html lang="en" className="dark">
      <body className="flex min-h-dvh flex-col bg-arena-bg pb-[calc(5rem+env(safe-area-inset-bottom))] font-sans text-arena-text antialiased lg:pb-0">
        <Navbar viewer={navViewer} />
        <div id="main-content" className="flex-1">
          {children}
        </div>
        <Footer />
        <PublicMobileNav viewer={navViewer} />
      </body>
    </html>
  );
}
