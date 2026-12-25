import { requirePlayerContext } from "@/lib/auth";
import { getSignedStorageUrl } from "@/lib/storage";
import { ProfileSettingsForm } from "@/components/dashboard/profile-settings-form";
import { SupportLinks } from "@/components/contact/support-links";

export const metadata = {
  title: "Profile & Support",
};

export const dynamic = "force-dynamic";

export default async function DashboardSettingsPage() {
  const viewer = await requirePlayerContext();
  const avatarUrl = await getSignedStorageUrl("profile-images", viewer.profile.avatar_url);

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
      />
      <section className="arena-panel space-y-3 rounded p-6">
        <h2 className="font-display text-2xl font-bold uppercase">Contact Support</h2>
        <SupportLinks />
      </section>
    </div>
  );
}
