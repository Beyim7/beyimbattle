import { requireAdminContext } from "@/lib/auth";
import { AdminNav } from "@/components/admin/admin-nav";
import { InboxProvider } from "@/components/admin/inbox-provider";
import { Badge } from "@/components/ui/badge";

export default async function AdminProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const viewer = await requireAdminContext();

  return (
    <InboxProvider key={viewer.user.id} adminId={viewer.user.id}>
    <div className="admin-shell mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
        <aside className="min-w-0 space-y-2 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:space-y-4 lg:overflow-y-auto">
          <div className="admin-identity arena-panel rounded px-4 py-3 lg:py-4">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-widest text-brand">
                Command Center
              </p>
              <Badge tone="brand">AAL2</Badge>
            </div>
            <p className="mt-1 truncate font-display text-xl font-bold uppercase">
              @{viewer.profile.username}
            </p>
            <p className="font-mono text-[11px] uppercase text-arena-muted">
              Role: {viewer.highestRole}
            </p>
          </div>

          <AdminNav />
        </aside>

        <div className="min-w-0">{children}</div>
      </div>
    </div>
    </InboxProvider>
  );
}
