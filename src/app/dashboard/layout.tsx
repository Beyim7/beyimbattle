import { redirect } from "next/navigation";
import { requirePlayerContext } from "@/lib/auth";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";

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
    <div className="player-shell mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
        <aside className="min-w-0 space-y-2 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:space-y-4 lg:overflow-y-auto">
          <div className="arena-panel hidden rounded px-4 lg:block py-3 lg:py-4">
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
    </div>
  );
}
