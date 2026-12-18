import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import Script from "next/script";
import "./globals.css";
import { createClient } from "@/lib/supabase/server";
import { getViewerContext } from "@/lib/auth";
import { Navbar, type NavbarViewer } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { NavigationProgress } from "@/components/loading/navigation-progress";
import { InstallAppProvider } from "@/components/pwa/install-app-provider";

export const metadata: Metadata = {
  title: {
    default: "BEYIM BATTLE ZONE | Pakistan PUBG Mobile Esports",
    template: "%s | BEYIM BATTLE ZONE",
  },
  description:
    "Find your lobby. Bring your squad. Earn your place. Competitive PUBG Mobile tournaments in Pakistan with PKR prize pools.",
  manifest: "/manifest.webmanifest",
  applicationName: "BEYIM BATTLE",
  appleWebApp: {
    capable: true,
    title: "BEYIM BATTLE",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", type: "image/x-icon", sizes: "any" },
      { url: "/favicon-16x16.png", type: "image/png", sizes: "16x16" },
      { url: "/favicon-32x32.png", type: "image/png", sizes: "32x32" },
      { url: "/favicon-48x48.png", type: "image/png", sizes: "48x48" },
    ],
    apple: [{ url: "/apple-touch-icon.png", type: "image/png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#050806",
  colorScheme: "dark",
};

async function NavbarShell() {
  const viewer = await getViewerContext();
  let navViewer: NavbarViewer | null = null;

  if (viewer.user && viewer.profile) {
    const supabase = await createClient();
    const [{ data: wallet }, { count: unreadCount }] = await Promise.all([
      supabase.from("wallets").select("balance, reserved_balance").eq("user_id", viewer.user.id).maybeSingle(),
      supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", viewer.user.id).eq("is_read", false),
    ]);
    navViewer = {
      id: viewer.user.id,
      username: viewer.profile.username,
      isAdmin: viewer.isAdmin,
      walletBalance: Math.max(0, (wallet?.balance ?? 0) - (wallet?.reserved_balance ?? 0)),
      unreadNotifications: unreadCount ?? 0,
    };
  }
  return <Navbar viewer={navViewer} />;
}

function NavbarSessionFallback() {
  return (
    <header className="sticky top-0 z-40 flex min-h-[60px] items-center border-b border-arena-border bg-arena-bg/95 px-4 sm:px-6 lg:px-8" role="status" aria-label="Restoring session">
      <span className="font-display text-xl font-black tracking-tight text-brand">B!</span>
      <span className="sr-only">Restoring your session</span>
    </header>
  );
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-dvh flex-col bg-arena-bg font-sans text-arena-text antialiased">
        <Script id="beyim-beforeinstallprompt-capture" strategy="beforeInteractive">
          {`window.addEventListener("beforeinstallprompt", (event) => {
            event.preventDefault();
            window.__beyimDeferredInstallPrompt = event;
          });`}
        </Script>
        <InstallAppProvider>
          <Suspense fallback={<NavbarSessionFallback />}><NavbarShell /></Suspense>
          <Suspense fallback={null}><NavigationProgress /></Suspense>
          <div id="main-content" className="flex-1">{children}</div>
          <Footer />
        </InstallAppProvider>
      </body>
    </html>
  );
}
