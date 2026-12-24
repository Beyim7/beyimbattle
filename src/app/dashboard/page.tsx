import { viewerWallet } from "@/lib/viewer-wallet";
import { LocalTime } from "@/components/ui/local-time";
import { RoomNotificationLink } from "@/components/dashboard/room-notification-link";
import { failed } from "@/lib/query-status";
import Link from "@/components/ui/app-link";
import { requirePlayerContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSignedStorageUrl } from "@/lib/storage";
import {
  formatPkr,
  getTournamentStatusLabel,
} from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

export const metadata = {
  title: "Player Dashboard",
};

export const dynamic = "force-dynamic";

export default async function DashboardOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const viewer = await requirePlayerContext();
  const params = await searchParams;
  const supabase = await createClient();

  async function membershipAndRegistrations(userId: string) {
    const { data: myTeams, error } = await supabase.from("team_members")
      .select("team_id").eq("user_id", userId);
    if (failed("dashboard teams", error)) throw new Error("Teams unavailable");
    const ids = (myTeams ?? []).map(row => row.team_id);
    const filter = "user_id.eq." + userId + (ids.length ? ",team_id.in.(" + ids.join(",") + ")" : "");
    const registrations = await supabase.from("tournament_registrations")
      .select("id, registration_status, tournaments(id, title, slug, status, tournament_type, tournament_starts_at)", {count:"exact"})
      .in("registration_status",["pending","confirmed"])
      .or(filter).order("registered_at", { ascending: false }).limit(6);
    return { myTeams, ...registrations };
  }
  const [
    avatarSignedUrl,
    { data: wallet, error: walletError },
    { myTeams, data: registrations, count: joinedCount, error: registrationsError },
    { data: results, error: resultsError },
    { data: transactions, error: transactionsError },
    { data: notifications, error: notificationsError },
  ] = await Promise.all([
    getSignedStorageUrl("profile-images", viewer.profile.avatar_url),
    viewerWallet(viewer.user.id),
    membershipAndRegistrations(viewer.user.id),
    supabase
      .from("match_results")
      .select("id,placement,kills,total_points, matches(title, match_number, tournaments(title, slug))")
      .eq("user_id", viewer.user.id)
      .eq("is_verified", true)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("wallet_transactions")
      .select("id,transaction_type,description,amount")
      .eq("user_id", viewer.user.id)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("notifications")
      .select("id,title,message,is_read,room_match_id")
      .eq("user_id", viewer.user.id)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  if (!wallet || failed("dashboard read", walletError || registrationsError || resultsError || transactionsError || notificationsError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  const balance = wallet?.balance ?? 0;
  const reserved = wallet?.reserved_balance ?? 0;
  const available = Math.max(0, balance - reserved);

  return (
    <div className="space-y-6">
      {params.error === "unauthorized" && (
        <div role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-4 py-3 text-xs text-arena-text">
          Administrative access is restricted to authorized administrators.
        </div>
      )}

      {/* Profile Header */}
      <section className="player-id arena-panel flex flex-wrap items-center justify-between gap-4 rounded p-6">
        <div className="flex items-center gap-4">
          {avatarSignedUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarSignedUrl}
              alt={viewer.profile.username}
              className="h-16 w-16 rounded border border-brand object-cover"
            />
          ) : (
            <div className="grid h-16 w-16 place-items-center rounded border border-brand bg-brand/10 font-display text-2xl font-black uppercase text-brand">
              {viewer.profile.username.slice(0, 2)}
            </div>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-3xl font-black uppercase tracking-tight">
                {viewer.profile.pubg_player_name || viewer.profile.username}
              </h1>
              <Badge tone={viewer.profile.pubg_uid ? "brand" : "neutral"}>
                {viewer.profile.pubg_uid ? "UID Linked" : "Set PUBG UID"}
              </Badge>
            </div>
            <p className="font-mono text-xs text-arena-muted">
              @{viewer.profile.username} · PUBG ID:{" "}
              {viewer.profile.pubg_uid || "Missing"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/dashboard/settings" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Edit Profile
            </Link>
          <Link href="/tournaments" className={buttonVariants({ variant: "primary", size: "sm" })}>
              Join Tournament
            </Link>
        </div>
      </section>

      {/* KPI Strip */}
      <section className="hub-stats grid gap-4 sm:grid-cols-3">
        <Link href="/dashboard/wallet" className="arena-panel rounded p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-arena-muted">
            Available Balance
          </p>
          <p className="mt-1 font-display text-3xl font-black text-brand">
            {formatPkr(available)}
          </p>
          <p className="mt-1 font-mono text-xs text-arena-muted">
            Reserved: {formatPkr(reserved)}
          </p>
        </Link>

        <div className="arena-panel rounded p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-arena-muted">
            Joined Tournaments
          </p>
          <p className="mt-1 font-display text-3xl font-black text-arena-text">
            {joinedCount ?? 0}
          </p>
          <Link
            href="/dashboard/tournaments"
            className="mt-1 inline-block text-xs font-semibold text-brand hover:underline"
          >
            View rooms →
          </Link>
        </div>

        <div className="arena-panel rounded p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-arena-muted">
            Active Teams
          </p>
          <p className="mt-1 font-display text-3xl font-black text-arena-text">
            {myTeams?.length ?? 0}
          </p>
          <Link
            href="/dashboard/teams"
            className="mt-1 inline-block text-xs font-semibold text-brand hover:underline"
          >
            Manage rosters →
          </Link>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Joined Tournaments */}
        <section className="arena-panel rounded p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold uppercase">
              Recent Tournaments
            </h2>
            <Link
              href="/dashboard/tournaments"
              className="text-xs font-semibold text-brand hover:underline"
            >
              All →
            </Link>
          </div>
          {!registrations || registrations.length === 0 ? (
            <p className="text-sm text-arena-muted">
              You haven&apos;t joined any tournaments yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {registrations.map((reg) => {
                const t = reg.tournaments as unknown as {
                  title: string;
                  slug: string;
                  status: string;
                  tournament_starts_at: string;
                } | null;
                return (
                  <li
                    key={reg.id}
                    className="flex items-center justify-between gap-3 rounded border border-arena-border bg-arena-bg px-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      {t ? (
                        <Link
                          href={`/tournaments/${t.slug}`}
                          className="block truncate font-semibold hover:text-brand"
                        >
                          {t.title}
                        </Link>
                      ) : (
                        <span>Tournament</span>
                      )}
                      <span className="text-xs text-arena-muted">
                        {t ? getTournamentStatusLabel(t.status) : ""} ·{" "}
                        {t ? <LocalTime value={t.tournament_starts_at} /> : ""}
                      </span>
                    </div>
                    <Badge className="shrink-0 whitespace-nowrap" tone={statusToTone(reg.registration_status)}>
                      {reg.registration_status}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Match Results */}
        <section className="arena-panel rounded p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold uppercase">
              Verified Match Results
            </h2>
            <Link
              href="/leaderboard"
              className="text-xs font-semibold text-brand hover:underline"
            >
              Leaderboard →
            </Link>
          </div>
          {!results || results.length === 0 ? (
            <p className="text-sm text-arena-muted">
              Verified match placements and kills will appear here once published.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {results.map((r) => {
                const m = r.matches as unknown as {
                  title: string;
                  match_number: number;
                  tournaments: { title: string; slug: string } | null;
                } | null;
                return (
                  <li
                    key={r.id}
                    className="flex items-center justify-between rounded border border-arena-border bg-arena-bg px-3 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-semibold">
                        {m?.tournaments?.title ?? "Tournament"} · {m?.title ?? "Match"}
                      </p>
                      <p className="font-mono text-xs text-arena-muted">
                        Rank #{r.placement} · {r.kills} Kills
                      </p>
                    </div>
                    <span className="font-mono text-sm font-bold text-brand">
                      {r.total_points} pts
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Recent Transactions */}
        <section className="arena-panel rounded p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold uppercase">
              Wallet Activity
            </h2>
            <Link
              href="/dashboard/wallet"
              className="text-xs font-semibold text-brand hover:underline"
            >
              Open Wallet →
            </Link>
          </div>
          {!transactions || transactions.length === 0 ? (
            <p className="text-sm text-arena-muted">No wallet transactions yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {transactions.map((tx) => (
                <li
                  key={tx.id}
                  className="flex items-center justify-between rounded border border-arena-border bg-arena-bg px-3 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-semibold capitalize">
                      {tx.transaction_type.replace("_", " ")}
                    </p>
                    <p className="text-xs text-arena-muted">{tx.description}</p>
                  </div>
                  <span className="font-mono font-bold text-brand">
                    {formatPkr(tx.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Notifications */}
        <section className="arena-panel rounded p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold uppercase">
              Notifications
            </h2>
            <Link
              href="/dashboard/notifications"
              className="text-xs font-semibold text-brand hover:underline"
            >
              Manage →
            </Link>
          </div>
          {!notifications || notifications.length === 0 ? (
            <p className="text-sm text-arena-muted">You are all caught up.</p>
          ) : (
            <ul className="space-y-2.5">
              {notifications.map((n) => (
                <li
                  key={n.id}
                  className="rounded border border-arena-border bg-arena-bg px-3 py-2.5 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-arena-text">{n.title}</p>
                    {!n.is_read && <Badge tone="brand">New</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-arena-muted">{n.message}</p>
                <RoomNotificationLink matchId={n.room_match_id} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
