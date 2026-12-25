import { requireAdminContext } from "@/lib/auth";
import { AdminInbox } from "@/components/admin/admin-inbox";

export const metadata = { title: "Admin Notifications" };
export const dynamic = "force-dynamic";

export default async function InboxPage() {
  await requireAdminContext();
  return <AdminInbox />;
}
