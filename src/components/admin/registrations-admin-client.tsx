"use client";
import { InboxTarget } from "./inbox-provider";
import { LocalTime } from "@/components/ui/local-time";
import { requestError } from "@/lib/query-status";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatPkr } from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface RegRow {
  id: string;
  registration_status: string;
  reserved_slots: number;
  paid_amount: number;
  registered_at: string;
  tournamentTitle: string;
  teamName: string | null;
  player: {
    username: string;
    pubg_player_name: string | null;
    pubg_uid: string | null;
  } | null;
}

export function RegistrationsAdminClient({
  registrations,
}: {
  registrations: RegRow[];
}) {
  const supabase = createClient();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function setStatus(id: string, status: "confirmed" | "rejected" | "cancelled") {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_set_registration", {
        p_registration_id: id,
        p_status: status,
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setMessage(`Registration marked ${status}.`);
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-4 py-3 text-xs text-arena-text">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="rounded border border-brand/40 bg-brand/10 px-4 py-3 text-xs text-brand">
          {message}
        </div>
      )}

      <div className="hidden overflow-x-auto arena-panel rounded lg:block">
        <table className="min-w-[900px] w-full text-left text-sm">
          <thead className="border-b border-arena-border uppercase tracking-wider text-arena-muted">
            <tr>
              <th scope="col" className="px-4 py-3">Tournament</th>
              <th scope="col" className="px-4 py-3">Competitor</th>
              <th scope="col" className="px-4 py-3">Slots</th>
              <th scope="col" className="px-4 py-3">Paid</th>
              <th scope="col" className="px-4 py-3">Date</th>
              <th scope="col" className="px-4 py-3">Status</th>
              <th scope="col" className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-arena-border">
            {registrations.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-semibold"><InboxTarget kind="registration" id={r.id} />{r.tournamentTitle}</td>
                <td className="px-4 py-3">
                  <p className="font-bold text-arena-text">
                    {r.teamName ?? r.player?.pubg_player_name ?? `@${r.player?.username}`}
                  </p>
                  <p className="font-mono text-arena-muted">
                    @{r.player?.username} · UID: {r.player?.pubg_uid ?? "—"}
                  </p>
                </td>
                <td className="px-4 py-3 font-mono">{r.reserved_slots}</td>
                <td className="px-4 py-3 font-mono text-brand">
                  {r.paid_amount > 0 ? formatPkr(r.paid_amount) : "FREE"}
                </td>
                <td className="px-4 py-3 font-mono text-arena-muted">
                  <LocalTime value={r.registered_at} />
                </td>
                <td className="px-4 py-3">
                  <Badge tone={statusToTone(r.registration_status)}>
                    {r.registration_status}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {r.registration_status === "pending" && (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={loading} loading={loading}
                        onClick={() => setStatus(r.id, "confirmed")}
                      >
                        Approve
                      </Button>
                    )}
                    {["pending","confirmed"].includes(r.registration_status) && (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={loading} loading={loading}
                        onClick={() => setStatus(r.id, "rejected")}
                      >
                        Reject
                      </Button>
                    )}
                    {["pending","confirmed"].includes(r.registration_status) && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={loading} loading={loading}
                        onClick={() => setStatus(r.id, "cancelled")}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="grid gap-3 lg:hidden">
        {registrations.map((r) => (
          <li key={`mobile-${r.id}`} className="arena-panel p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-arena-muted"><InboxTarget kind="registration" id={r.id} />Tournament</p>
                <p className="mt-0.5 break-words font-medium text-arena-text">{r.tournamentTitle}</p>
                <p className="mt-3 text-xs text-arena-muted">Competitor</p>
                <p className="mt-0.5 break-words font-medium text-arena-text">
                  {r.teamName ?? r.player?.pubg_player_name ?? `@${r.player?.username}`}
                </p>
                <p className="mt-0.5 break-all font-mono text-xs text-arena-muted">
                  @{r.player?.username} · UID {r.player?.pubg_uid ?? "Not set"}
                </p>
              </div>
              <Badge tone={statusToTone(r.registration_status)}>{r.registration_status}</Badge>
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-arena-border pt-3 text-sm">
              <div><dt className="text-xs text-arena-muted">Slots</dt><dd className="mt-0.5 font-mono">{r.reserved_slots}</dd></div>
              <div><dt className="text-xs text-arena-muted">Paid</dt><dd className="mt-0.5 font-mono text-brand">{r.paid_amount > 0 ? formatPkr(r.paid_amount) : "FREE"}</dd></div>
              <div><dt className="text-xs text-arena-muted">Submitted</dt><dd className="mt-0.5 text-xs text-arena-text"><LocalTime value={r.registered_at} /></dd></div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2 border-t border-arena-border pt-3">
              {r.registration_status === "pending" && <Button size="sm" variant="primary" disabled={loading} loading={loading} onClick={() => setStatus(r.id, "confirmed")}>Approve</Button>}
              {["pending","confirmed"].includes(r.registration_status) && <Button size="sm" variant="danger" disabled={loading} loading={loading} onClick={() => setStatus(r.id, "rejected")}>Reject</Button>}
              {["pending","confirmed"].includes(r.registration_status) && <Button size="sm" variant="secondary" disabled={loading} loading={loading} onClick={() => setStatus(r.id, "cancelled")}>Cancel</Button>}
            </div>
          </li>
        ))}
        {registrations.length === 0 && <li className="arena-panel p-6 text-center text-sm text-arena-muted">No registrations found.</li>}
      </ul>
    </div>
  );
}
