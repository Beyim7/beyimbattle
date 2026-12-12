import { redirect } from "next/navigation";
import { requirePlayerContext } from "@/lib/auth";
import {
  DashboardMobileNav,
  DashboardNav,
} from "@/components/dashboard/dashboard-nav";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const viewer = await requirePlayerContext();
  if (!viewer.user) {
    redirect("/login");
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="grid gap-6 lg:grid-cols-[240px_1fr] lg:gap-8">
        <aside className="hidden space-y-4 lg:block">
          <div className="arena-panel rounded p-4">
            <p className="font-mono text-[11px] uppercase tracking-widest text-brand">
              Player Hub
            </p>
            <p className="mt-1 truncate font-display text-xl font-bold uppercase">
              {viewer.profile.pubg_player_name || viewer.profile.username}
            </p>
            <p className="truncate font-mono text-xs text-arena-muted">
              @{viewer.profile.username}
            </p>
          </div>

          <DashboardNav isAdmin={viewer.isAdmin} />
        </aside>

        <div className="min-w-0">{children}</div>
      </div>
      <DashboardMobileNav isAdmin={viewer.isAdmin} />
    </div>
  );
}
