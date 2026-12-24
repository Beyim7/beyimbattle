import { failed } from "@/lib/query-status";
import { requirePlayerContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSignedStorageUrl } from "@/lib/storage";
import { ProfileSettingsForm } from "@/components/dashboard/profile-settings-form";

export const metadata = {
  title: "Profile & Support",
};

export const dynamic = "force-dynamic";

export default async function DashboardSettingsPage() {
  const viewer = await requirePlayerContext();
  const supabase = await createClient();

  const [avatarUrl, { data: tickets, error: ticketsError }] = await Promise.all([
    getSignedStorageUrl("profile-images", viewer.profile.avatar_url),
    supabase
      .from("support_tickets")
      .select("id, subject, created_at, status")
      .eq("user_id", viewer.user.id)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);
  if (failed("settings read", ticketsError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  const { username, pubg_player_name, pubg_uid, bio, full_name } = viewer.profile;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Profile &amp; Account Settings
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Keep your PUBG Mobile Character ID (UID) and In-Game Name accurate before joining lobbies.
        </p>
      </div>

      <ProfileSettingsForm
        userId={viewer.user.id}
        email={viewer.user.email ?? ""}
        role={viewer.highestRole}
        profile={{ username, pubg_player_name, pubg_uid, bio, full_name }}
        avatarSignedUrl={avatarUrl}
        tickets={tickets ?? []}
      />
    </div>
  );
}
