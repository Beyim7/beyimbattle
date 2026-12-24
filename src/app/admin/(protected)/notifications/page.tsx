import { failed } from "@/lib/query-status";
import { createClient } from "@/lib/supabase/server";
import { NotificationsAdminClient } from "@/components/admin/notifications-admin-client";

export const metadata = {
  title: "Admin Alerts & Support",
};

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  const supabase = await createClient();

  const [{ data: users, error: usersError }, { data: tickets, error: ticketsError }, { data: contactMsgs, error: contactMsgsError }] =
    await Promise.all([
      supabase.from("profiles").select("id, username").order("username"),
      supabase
        .from("support_tickets")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("contact_messages")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30),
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
