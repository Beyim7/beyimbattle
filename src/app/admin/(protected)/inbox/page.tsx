import { requireAdminContext } from "@/lib/auth";
import { AdminInbox } from "@/components/admin/admin-inbox";
import { SendPlayerNotification } from "@/components/admin/send-player-notification";

export const metadata = { title: "Admin Notifications" };
export const dynamic = "force-dynamic";

export default async function InboxPage() {
  await requireAdminContext();
  return <div className="space-y-5"><SendPlayerNotification /><AdminInbox /></div>;
}
