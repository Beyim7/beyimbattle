import { LocalTime } from "@/components/ui/local-time";
import { failed } from "@/lib/query-status";
import { createClient } from "@/lib/supabase/server";
import { MfaManageClient } from "@/components/admin/mfa-manage-client";

export const metadata = {
  title: "Admin Audit Logs & MFA",
};

export const dynamic = "force-dynamic";

export default async function AdminLogsPage() {
  const supabase = await createClient();

  const { data: logs, error: logsError } = await supabase
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (failed("logs read", logsError)) {
    throw new Error("Could not load this section. Please retry.");
  }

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

      <section className="arena-panel rounded p-5">
        <h2 className="mb-3 font-display text-2xl font-bold uppercase">
          Admin activity audit logs
        </h2>
        <div className="hidden overflow-x-auto lg:block">
        <table className="min-w-[760px] w-full text-left text-sm">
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
                  <LocalTime value={log.created_at} />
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
        </div>
        <ul className="grid gap-3 lg:hidden">
          {(logs ?? []).map((log) => (
            <li key={`mobile-${log.id}`} className="rounded border border-arena-border bg-arena-bg p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-mono text-sm font-semibold text-brand">{log.action}</p>
                <time className="text-xs text-arena-muted"><LocalTime value={log.created_at} /></time>
              </div>
              <p className="mt-2 text-sm text-arena-muted">Target · {log.target_type}</p>
              <details className="mt-3 border-t border-arena-border pt-3">
                <summary className="cursor-pointer text-sm text-arena-muted">View event metadata</summary>
                <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-arena-surface p-3 font-mono text-xs text-arena-text">{JSON.stringify(log.metadata, null, 2)}</pre>
              </details>
            </li>
          ))}
          {(logs ?? []).length === 0 && <li className="py-6 text-center text-sm text-arena-muted">No audit events recorded.</li>}
        </ul>
      </section>
    </div>
  );
}
