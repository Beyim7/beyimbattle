import { requirePlayerContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NotificationsClient } from "@/components/dashboard/notifications-client";

export const metadata = {
  title: "Notifications",
};

export const dynamic = "force-dynamic";

export default async function DashboardNotificationsPage() {
  const viewer = await requirePlayerContext();
  const supabase = await createClient();

  const { data: notifications } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", viewer.user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <div className="player-page space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Notifications
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Live updates for tournament registrations, room credentials, match results, team invitations, and wallet activity.
        </p>
      </div>

      <NotificationsClient
        userId={viewer.user.id}
        initialItems={notifications ?? []}
      />
    </div>
  );
}
