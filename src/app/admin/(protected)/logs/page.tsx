import { createClient } from "@/lib/supabase/server";
import { formatDatePkt } from "@/lib/utils";
import { MfaManageClient } from "@/components/admin/mfa-manage-client";

export const metadata = {
  title: "Admin Audit Logs & MFA",
};

export const dynamic = "force-dynamic";

export default async function AdminLogsPage() {
  const supabase = await createClient();

  const { data: logs } = await supabase
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Admin Activity Logs &amp; Authenticator Devices
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Inspect immutable administrative audit logs and manage your primary + backup TOTP authenticator factors.
        </p>
      </div>

      <MfaManageClient />

      <section className="arena-panel overflow-x-auto rounded p-5">
        <h2 className="mb-3 font-display text-2xl font-bold uppercase">
          Admin Activity Audit Logs
        </h2>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-arena-border uppercase tracking-wider text-arena-muted">
            <tr>
              <th scope="col" className="px-3 py-2.5">Timestamp</th>
              <th scope="col" className="px-3 py-2.5">Action</th>
              <th scope="col" className="px-3 py-2.5">Target</th>
              <th scope="col" className="px-3 py-2.5">Metadata</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-arena-border">
            {(logs ?? []).map((log) => (
              <tr key={log.id}>
                <td className="px-3 py-2 font-mono text-arena-muted">
                  {formatDatePkt(log.created_at)}
                </td>
                <td className="px-3 py-2 font-mono font-bold text-brand">
                  {log.action}
                </td>
                <td className="px-3 py-2 font-mono text-arena-muted">
                  {log.target_type}
                </td>
                <td className="px-3 py-2 font-mono text-arena-muted">
                  {JSON.stringify(log.metadata)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
