import { requireAdminContext } from "@/lib/auth";
import { AdminMobileNav, AdminNav } from "@/components/admin/admin-nav";
import { Badge } from "@/components/ui/badge";

export default async function AdminProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const viewer = await requireAdminContext();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="grid gap-6 lg:grid-cols-[240px_1fr] lg:gap-8">
        <aside className="hidden space-y-4 lg:block">
          <div className="arena-panel rounded p-4">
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
      <AdminMobileNav />
    </div>
  );
}
