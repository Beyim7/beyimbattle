import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
import { createClient } from "@/lib/supabase/server";
import { getViewerContext } from "@/lib/auth";
import { Navbar, type NavbarViewer } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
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
      { url: "/icons/favicon-v1.ico", type: "image/x-icon", sizes: "any" },
      { url: "/icons/favicon-v1-16.png", type: "image/png", sizes: "16x16" },
      { url: "/icons/favicon-v1-32.png", type: "image/png", sizes: "32x32" },
      { url: "/icons/favicon-v1-48.png", type: "image/png", sizes: "48x48" },
    ],
    apple: [
      { url: "/apple-touch-icon-v2.png", type: "image/png", sizes: "180x180" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#050806",
  colorScheme: "dark",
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
      <body className="flex min-h-dvh flex-col bg-arena-bg font-sans text-arena-text antialiased">
        <Script id="beyim-beforeinstallprompt-capture" strategy="beforeInteractive">
          {`window.addEventListener("beforeinstallprompt", (event) => {
            event.preventDefault();
            window.__beyimDeferredInstallPrompt = event;
          });`}
        </Script>
        <InstallAppProvider>
          <Navbar viewer={navViewer} />
          <div id="main-content" className="flex-1">
            {children}
          </div>
          <Footer />
        </InstallAppProvider>
      </body>
    </html>
  );
}
