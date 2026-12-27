import { failed } from "@/lib/query-status";
import { requireAdminContext } from "@/lib/auth";
import Link from "@/components/ui/app-link";
import { createClient } from "@/lib/supabase/server";
import { NotificationsAdminClient } from "@/components/admin/notifications-admin-client";
import { SendPlayerNotification } from "@/components/admin/send-player-notification";

export const metadata = {
  title: "Admin Alerts & Support",
};

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage({ searchParams }: {
  searchParams: Promise<{ ticket?: string; contact?: string }>;
}) {
  await requireAdminContext();
  const params = await searchParams;
  const valid = (value?: string) => typeof value === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
  const supabase = await createClient();

  // An inbox link can point beyond the 30 most recent requests.
  const ticketQuery = supabase.from("support_tickets").select("*");
  const messageQuery = supabase.from("contact_messages").select("*");
  const [{ data: users, error: usersError }, { data: tickets, error: ticketsError }, { data: contactMsgs, error: contactMsgsError }] =
    await Promise.all([
      supabase.from("profiles").select("id, username").order("username"),
      params.ticket && valid(params.ticket) ? ticketQuery.eq("id", params.ticket)
        : ticketQuery.order("created_at", { ascending: false }).limit(30),
      params.contact && valid(params.contact) ? messageQuery.eq("id", params.contact)
        : messageQuery.order("created_at", { ascending: false }).limit(30),
    ]);
  if (failed("notifications read", usersError || ticketsError || contactMsgsError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  const userMap = new Map((users ?? []).map((u) => [u.id, u.username]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Announcements &amp; Support
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Broadcast in-app announcements to all players or specific users, and resolve player support tickets and contact inquiries.
        </p>
      </div>

      {(valid(params.contact) || valid(params.ticket)) && (
        <Link href="/admin/notifications" className="text-sm text-brand hover:underline">Show recent requests</Link>
      )}
      <SendPlayerNotification />
      <NotificationsAdminClient
        users={users ?? []}
        tickets={(tickets ?? []).map((t) => ({
          ...t,
          username: userMap.get(t.user_id) ?? t.user_id.slice(0, 8),
        }))}
        contactMessages={contactMsgs ?? []}
      />
    </div>
  );
}
