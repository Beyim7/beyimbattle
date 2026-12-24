"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type SlotRegistration = {
  registrationId: string;
  label: string;
  registrationStatus: string;
  slotNumber: number | null;
};

export function TournamentSlotAdminPanel({
  tournamentId, tournamentType, totalSlots, registrations,
}: {
  tournamentId: string;
  tournamentType: string;
  totalSlots: number;
  registrations: SlotRegistration[];
}) {
  const supabase = createClient();
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const rosterSize = tournamentType === "solo" ? 1 : tournamentType === "duo" ? 2 : 4;
  const slotCount = Math.floor(totalSlots / rosterSize);
  const active = registrations.filter((registration) => ["pending", "confirmed"].includes(registration.registrationStatus));
  const occupants = new Map(active.filter((registration) => registration.slotNumber !== null).map((registration) => [registration.slotNumber as number, registration]));
  const selected = active.find((registration) => registration.registrationId === selectedId) ?? null;

  async function assign(registration: SlotRegistration, slot: number) {
    if (registration.slotNumber === slot) return;
    const prompt = registration.slotNumber === null
      ? `Assign ${registration.label} to lobby slot #${slot}?`
      : `Move ${registration.label} from lobby slot #${registration.slotNumber} to #${slot}?`;
    if (!window.confirm(prompt)) return;
    setError(""); setMessage(""); setBusy(true);
    try {
      const { error: rpcError } = await supabase.rpc("admin_assign_tournament_slot", { p_registration_id: registration.registrationId, p_slot_number: slot });
      if (rpcError) { console.error("Slot update failed", rpcError.code); setError("Slot update failed. Refresh availability and try again."); return; }
      setMessage(`Lobby slot #${slot} assigned.`); router.refresh();
    } catch { setError("Slot assignment could not be confirmed. Refresh before retrying."); }
    finally { setBusy(false); }
  }

  async function release(registration: SlotRegistration) {
    if (registration.slotNumber === null) return;
    if (!window.confirm(`Release lobby slot #${registration.slotNumber} from ${registration.label}? The registration will remain active.`)) return;
    setError(""); setMessage(""); setBusy(true);
    try {
      const { error: rpcError } = await supabase.rpc("admin_release_tournament_slot", { p_tournament_id: tournamentId, p_registration_id: registration.registrationId });
      if (rpcError) { console.error("Slot update failed", rpcError.code); setError("Slot update failed. Refresh availability and try again."); return; }
      setMessage(`Slot #${registration.slotNumber} released. ${registration.label} remains actively registered.`); router.refresh();
    } catch { setError("Slot release could not be confirmed. Refresh before retrying."); }
    finally { setBusy(false); }
  }

  return (
    <section className="basis-full rounded border border-arena-border bg-arena-bg/60 p-4" aria-label="Numbered lobby slot assignments">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-arena-text">Numbered lobby slots</h4>
        <span className="text-[11px] text-arena-muted">{active.length} active registration(s) · {slotCount} lobby slots</span>
      </div>
      {error && <p role="alert" className="mt-3 rounded border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-200">{error}</p>}
      {message && <p role="status" className="mt-3 rounded border border-brand/40 bg-brand/10 p-2 text-xs text-brand">{message}</p>}
      <div className="mt-3 space-y-2">
        {active.map((registration) => (
          <div key={registration.registrationId} className="grid gap-2 rounded border border-arena-border p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
            <span className="text-xs font-semibold text-arena-text">{registration.label}</span>
            <span className="text-[11px] text-arena-muted">{registration.registrationStatus} · {registration.slotNumber === null ? "No slot assigned" : `Slot #${registration.slotNumber}`}</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => setSelectedId(selected?.registrationId === registration.registrationId ? null : registration.registrationId)} className="rounded border border-arena-borderStrong px-3 py-2 text-xs font-bold text-arena-text disabled:opacity-60">{selected?.registrationId === registration.registrationId ? "Close slot picker" : "Assign / move slot"}</button>
              {registration.slotNumber !== null && <button type="button" disabled={busy} onClick={() => void release(registration)} className="rounded border border-amber-400/60 px-3 py-2 text-xs font-bold text-amber-200 disabled:opacity-60">Release Slot</button>}
            </div>
          </div>
        ))}
        {active.length === 0 && <p className="text-xs text-arena-muted">No active registrations to assign.</p>}
      </div>
      {selected && (
        <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8" aria-label={`Assign lobby slot to ${selected.label}`}>
          {Array.from({ length: slotCount }, (_, index) => index + 1).map((slot) => {
            const occupant = occupants.get(slot);
            const current = selected.slotNumber === slot;
            const occupied = Boolean(occupant && occupant.registrationId !== selected.registrationId);
            return <button key={slot} type="button" disabled={busy || occupied} aria-pressed={current} title={occupied ? `Slot #${slot} is occupied by ${occupant?.label}` : `Assign slot #${slot}`} onClick={() => void assign(selected, slot)} className={`min-h-12 rounded border text-xs font-bold disabled:cursor-not-allowed ${current ? "border-yellow-300 bg-yellow-300 text-slate-950" : occupied ? "border-slate-700 bg-slate-800 text-slate-400" : "border-emerald-500/70 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"}`}>#{slot}{current ? " · Current" : occupied ? " · Taken" : " · Free"}</button>;
          })}
        </div>
      )}
      <p className="mt-3 text-[10px] text-arena-muted">Green: available · Grey: occupied · Yellow: selected registration. Assignment and release require confirmation. Releasing a slot leaves the registration active.</p>
    </section>
  );
}
