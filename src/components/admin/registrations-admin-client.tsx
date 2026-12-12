"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatDatePkt, formatPkr } from "@/lib/utils";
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
        setError(rpcErr.message);
        return;
      }
      setMessage(`Registration marked ${status}.`);
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="rounded border border-red-500/40 bg-red-950/50 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="rounded border border-brand/40 bg-brand/10 px-4 py-3 text-xs text-brand">
          {message}
        </div>
      )}

      <div className="arena-panel overflow-x-auto rounded">
        <table className="w-full text-left text-xs">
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
                <td className="px-4 py-3 font-semibold">{r.tournamentTitle}</td>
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
                  {formatDatePkt(r.registered_at)}
                </td>
                <td className="px-4 py-3">
                  <Badge tone={statusToTone(r.registration_status)}>
                    {r.registration_status}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {r.registration_status !== "confirmed" && (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={loading}
                        onClick={() => setStatus(r.id, "confirmed")}
                      >
                        Approve
                      </Button>
                    )}
                    {r.registration_status !== "rejected" && (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={loading}
                        onClick={() => setStatus(r.id, "rejected")}
                      >
                        Reject
                      </Button>
                    )}
                    {r.registration_status !== "cancelled" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={loading}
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
    </div>
  );
}
