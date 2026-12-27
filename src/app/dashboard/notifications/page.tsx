import Link from "@/components/ui/app-link";
import { redirect } from "next/navigation";
import { failed } from "@/lib/query-status";
import { requirePlayerContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NotificationsClient } from "@/components/dashboard/notifications-client";
import { pushPublicKey } from "@/lib/player-push-edge";
import { PlayerPushSettings } from "@/components/dashboard/player-push-settings";

export const metadata = {
  title: "Notifications",
};

export const dynamic = "force-dynamic";

export default async function DashboardNotificationsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const requested = Number((await searchParams).page);
  const page = Number.isSafeInteger(requested) && requested > 0 && Number.isSafeInteger(requested * 50) ? requested : 1;
  const viewer = await requirePlayerContext();
  const supabase = await createClient();

  const { data: notifications, count, error: notificationsError } = await supabase
    .from("notifications")
    .select("*", { count: "exact" })
    .eq("user_id", viewer.user.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range((page - 1) * 50, page * 50 - 1);
  if (page > 1 && (notificationsError?.code === "PGRST103" || (!notificationsError && !notifications?.length))) {
    redirect("/dashboard/notifications");
  }
  if (failed("notifications read", notificationsError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  const publicKey = viewer.roles.length === 1 && viewer.roles[0] === "player" ? await pushPublicKey() : null;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Notifications
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Updates refresh every 10 seconds while visible for tournament registrations, room credentials, match results, team invitations, and wallet activity.
        </p>
      </div>

      {publicKey && (
          <PlayerPushSettings key={viewer.user.id} player={viewer.user.id} publicKey={publicKey} />
        )}

      <NotificationsClient
        key={page}
        userId={viewer.user.id}
        initialItems={notifications ?? []}
      />
      {(page > 1 || (count ?? 0) > 50) && (
        <nav aria-label="Notification pages" className="flex flex-wrap justify-between gap-4 text-sm text-brand">
          {page > 1 && <Link href={"/dashboard/notifications?page=" + (page - 1)}>Newer</Link>}
          <span className="text-arena-muted">Page {page}</span>
          {page * 50 < (count ?? 0) && <Link href={"/dashboard/notifications?page=" + (page + 1)}>Older</Link>}
        </nav>
      )}
    </div>
  );
}
