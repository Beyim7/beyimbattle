import { brand, origin } from "@/lib/site-metadata";
import { failed } from "@/lib/query-status";
import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import Script from "next/script";
import "./globals.css";
import "./mobile.css";
import { createClient } from "@/lib/supabase/server";
import { getViewerContext } from "@/lib/auth";
import { viewerWallet } from "@/lib/viewer-wallet";
import { Navbar, type NavbarViewer } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { NavigationProgress } from "@/components/loading/navigation-progress";
import { InstallAppProvider } from "@/components/pwa/install-app-provider";

export const metadata: Metadata = {
  metadataBase: new URL(origin),
  robots: { index: false, follow: false },
  title: {
    default: brand,
    template: "%s | BEYIM BATTLE ZONE",
  },
  description:
    "Find your lobby. Bring your squad. Earn your place. Competitive PUBG Mobile tournaments in Pakistan with PKR prize pools.",
  manifest: "/manifest.webmanifest",
  applicationName: brand,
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
  viewportFit: "cover",
  themeColor: "#050806",
  colorScheme: "dark",
};

async function NavbarShell() {
  const viewer = await getViewerContext();
  let navViewer: NavbarViewer | null = null;

  if (viewer.user && viewer.profile) {
    const supabase = await createClient();
    const [{ data: wallet, error: walletError }, { data: latest, count: unreadCount, error: unreadError }] = await Promise.all([
      viewerWallet(viewer.user.id),
      supabase.from("notifications").select("id", { count: "exact" }).eq("user_id", viewer.user.id).eq("is_read", false)
        .order("created_at", { ascending: false }).order("id").limit(1),
    ]);
    navViewer = {
      id: viewer.user.id,
      username: viewer.profile.username,
      isAdmin: viewer.isAdmin,
        playerPush: viewer.roles.length === 1 && viewer.roles[0] === "player",
      walletBalance: failed("navigation balance", walletError) || !wallet ? null : Math.max(0, (wallet?.balance ?? 0) - (wallet?.reserved_balance ?? 0)),
      unreadNotifications: failed("unread count", unreadError) ? null : unreadCount,
      latestUnreadId: latest?.[0]?.id ?? "",
    };
  }
  return <InstallAppProvider><Navbar viewer={navViewer} /></InstallAppProvider>;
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
      <head>
        {/* Keep Bing verification in the initial head, ahead of streamed metadata. */}
        <meta name="msvalidate.01" content="1F1616A60DCCA19C9CF2F76F4698B16C" />
        <Script id="beyim-beforeinstallprompt-capture" strategy="beforeInteractive">
          {`// Netlify's hosting comment adds whitespace that React cannot hydrate.
          // Keep the comment and badge intact. Remove only that extra text node.
          const gap = document.head.querySelector('meta[charset]')?.nextSibling;
          if (gap?.nodeType === 3 && !gap.textContent.trim() &&
              gap.nextSibling?.nodeType === 8 &&
              gap.nextSibling.data.trimStart().startsWith("This site is hosted on Netlify.")) {
            gap.remove();
          }
          window.addEventListener("beforeinstallprompt", (event) => {
            event.preventDefault();
            window.__beyimDeferredInstallPrompt = event;
          });`}
        </Script>
      </head>
      <body className="flex min-h-dvh flex-col bg-arena-bg font-sans text-arena-text antialiased">
        <Suspense fallback={<NavbarSessionFallback />}><NavbarShell /></Suspense>
        <div id="main-content" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
          {/* Keep the host wrapper outside retries while the route tree resolves. */}
          <Suspense fallback={null}>{children}</Suspense>
        </div>
        <Footer />
        <Suspense fallback={null}><NavigationProgress /></Suspense>
      </body>
    </html>
  );
}
