"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatPkr } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { createSubmissionLock } from "@/lib/loading/submission-lock";
import { Badge, statusToTone } from "@/components/ui/badge";

type LobbySlot = { slot_number: number; is_available: boolean };

interface Props {
  lobbySlots: LobbySlot[];
  lobbySlotsError: string | null;
  tournament: {
    id: string;
    title: string;
    tournament_type: "solo" | "duo" | "squad";
    entry_fee: number;
    status: string;
    registration_status: string;
    registration_opens_at: string;
    registration_closes_at: string;
    slotsRemaining: number;
  };
  isAuthenticated: boolean;
  hasPubgUid: boolean;
  walletBalance: number;
  existingReg: {
    id: string;
    registration_status: string;
    team_id: string | null;
    paid_amount: number;
    slot_number: number | null;
  } | null;
  eligibleTeams: {
    id: string;
    name: string;
    memberCount: number;
    missingUidCount: number;
  }[];
}

export function JoinTournamentPanel({
  tournament,
  lobbySlots,
  lobbySlotsError,
  isAuthenticated,
  hasPubgUid,
  walletBalance,
  existingReg,
  eligibleTeams,
}: Props) {
  const supabase = createClient();
  const submissionLock = useRef(createSubmissionLock());
  const router = useRouter();
  const requiredRosterSize =
    tournament.tournament_type === "solo"
      ? 1
      : tournament.tournament_type === "duo"
        ? 2
        : 4;

  const readyTeams = eligibleTeams.filter(
    (t) => t.memberCount === requiredRosterSize && t.missingUidCount === 0
  );

  const [selectedTeamId, setSelectedTeamId] = useState(readyTeams[0]?.id ?? "");
  const [currentLobbySlots, setCurrentLobbySlots] = useState<LobbySlot[]>(lobbySlots);
  const [slotAvailabilityError, setSlotAvailabilityError] = useState<string | null>(lobbySlotsError);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(lobbySlots.find((slot) => slot.is_available)?.slot_number ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    setCurrentLobbySlots(lobbySlots);
    setSlotAvailabilityError(lobbySlotsError);
    setSelectedSlot((current) => current && lobbySlots.some((slot) => slot.slot_number === current && slot.is_available)
      ? current
      : lobbySlots.find((slot) => slot.is_available)?.slot_number ?? null);
  }, [lobbySlots, lobbySlotsError]);

  async function refreshSlotAvailability(preferredSlot?: number) {
    const { data, error: rpcError } = await supabase.rpc("get_tournament_slot_availability", { p_tournament_id: tournament.id });
    if (rpcError) {
      setSlotAvailabilityError("Lobby slot availability is temporarily unavailable. Refresh before registering.");
      return;
    }
    const slots = data ?? [];
    setCurrentLobbySlots(slots);
    setSlotAvailabilityError(null);
    setSelectedSlot(slots.find((slot) => slot.slot_number === preferredSlot && slot.is_available)?.slot_number
      ?? slots.find((slot) => slot.is_available)?.slot_number ?? null);
  }

  const now = Date.now();
  const isRegOpen =
    tournament.status === "registration_open" &&
    tournament.registration_status === "open" &&
    now >= new Date(tournament.registration_opens_at).getTime() &&
    now < new Date(tournament.registration_closes_at).getTime();

  const canCancel =
    existingReg &&
    now < new Date(tournament.registration_closes_at).getTime() &&
    !["ongoing", "completed", "cancelled"].includes(tournament.status);

  async function handleJoin() {
    setError("");
    setSuccess("");
    if (slotAvailabilityError) {
      setError("Slot availability could not be verified. Refresh before attempting registration.");
      return;
    }
    if (selectedSlot === null || !currentLobbySlots.some((slot) => slot.slot_number === selectedSlot && slot.is_available)) {
      setError("Choose an available lobby slot before registering.");
      await refreshSlotAvailability(selectedSlot ?? undefined);
      return;
    }
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const attemptedSlot = selectedSlot;
      const { data: registration, error: rpcErr } = await supabase.rpc("register_tournament_with_slot", {
        p_tournament_id: tournament.id,
        p_team_id: tournament.tournament_type === "solo" ? undefined : selectedTeamId,
        p_slot_number: attemptedSlot,
      });

      if (rpcErr) {
        setError(rpcErr.message);
        await refreshSlotAvailability(attemptedSlot);
        return;
      }

      const joinedSlot = registration?.slot_number ?? attemptedSlot;
      setCurrentLobbySlots((slots) => slots.map((slot) => slot.slot_number === joinedSlot ? { ...slot, is_available: false } : slot));
      setSelectedSlot(null);
      setSuccess(`Registration confirmed in lobby slot #${joinedSlot}. Check your Dashboard for match room details.`);
      router.refresh();
    } catch {
      setError("Tournament request failed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  async function handleCancel() {
    if (!existingReg) return;
    setError("");
    setSuccess("");
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc(
        "cancel_tournament_registration",
        {
          p_registration_id: existingReg.id,
        }
      );
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setSuccess(
        existingReg.paid_amount > 0
          ? `Registration cancelled and ${formatPkr(existingReg.paid_amount)} refunded to your wallet.`
          : "Registration cancelled."
      );
      router.refresh();
    } catch {
      setError("Tournament request failed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  return (
    <div className="arena-panel sticky top-24 rounded p-6">
      <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
        ● Lobby Registration
      </p>
      <h2 className="mt-1 font-display text-2xl font-black uppercase">
        {tournament.tournament_type} Entry
      </h2>

      <div className="mt-4 space-y-2 border-y border-arena-border py-4 text-sm">
        <div className="flex justify-between">
          <span className="text-arena-muted">Entry Fee</span>
          <span className="font-mono font-bold text-arena-text">
            {tournament.entry_fee === 0
              ? "FREE"
              : formatPkr(tournament.entry_fee)}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-arena-muted">Required Players</span>
          <span className="font-mono font-bold text-arena-text">
            {requiredRosterSize}
          </span>
        </div>
        {isAuthenticated && (
          <div className="flex justify-between">
            <span className="text-arena-muted">Your Available Wallet</span>
            <span className="font-mono font-bold text-brand">
              {formatPkr(walletBalance)}
            </span>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="mt-4 rounded border border-arena-borderStrong bg-arena-elevated px-3 py-2 text-xs text-arena-text">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="mt-4 rounded border border-brand/40 bg-brand/10 px-3 py-2 text-xs text-brand">
          {success}
        </div>
      )}

      <div className="mt-5 space-y-4">
        {!isAuthenticated ? (
          <Link href="/login" className="block">
            <Button variant="primary" className="w-full" size="lg">
              Sign in to Register
            </Button>
          </Link>
        ) : existingReg ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded border border-brand/40 bg-brand/10 px-3 py-2.5">
              <span className="text-xs font-bold uppercase text-brand">
                You are registered
              </span>
              <Badge tone={statusToTone(existingReg.registration_status)}>
                {existingReg.registration_status}
              </Badge>
            </div>
            {existingReg.slot_number !== null && <p className="rounded border border-brand/40 bg-brand/10 px-3 py-2 text-xs font-bold text-brand">Assigned lobby slot #{existingReg.slot_number}</p>}
            <Link href="/dashboard/tournaments" className="block">
              <Button variant="secondary" className="w-full">
                View Match &amp; Room Credentials
              </Button>
            </Link>
            {canCancel && (
              <Button
                variant="danger"
                className="w-full"
                onClick={handleCancel}
                disabled={loading} loading={loading}
              >
                {loading ? "Cancelling..." : "Cancel Registration"}
              </Button>
            )}
          </div>
        ) : !isRegOpen ? (
          <p className="rounded border border-arena-border bg-arena-bg p-3 text-xs text-arena-muted">
            Registration is currently closed for this tournament.
          </p>
        ) : tournament.slotsRemaining < requiredRosterSize ? (
          <p className="rounded border border-arena-borderStrong bg-arena-elevated p-3 text-xs text-arena-muted">
            Not enough slots remaining for a {tournament.tournament_type} entry.
          </p>
        ) : tournament.entry_fee > walletBalance ? (
          <div className="space-y-3">
            <p className="rounded border border-arena-borderStrong bg-arena-elevated p-3 text-xs text-arena-muted">
              Insufficient wallet balance. Deposit at least{" "}
              {formatPkr(tournament.entry_fee - walletBalance)} to enter.
            </p>
            <Link href="/dashboard/wallet" className="block">
              <Button variant="primary" className="w-full">
                Deposit PKR in Wallet
              </Button>
            </Link>
          </div>
        ) : tournament.tournament_type === "solo" && !hasPubgUid ? (
          <div className="space-y-3">
            <p className="rounded border border-arena-borderStrong bg-arena-elevated p-3 text-xs text-arena-muted">
              Add your PUBG Mobile Character ID (UID) in your profile settings before entering.
            </p>
            <Link href="/dashboard/settings" className="block">
              <Button variant="primary" className="w-full">
                Update PUBG UID
              </Button>
            </Link>
          </div>
        ) : tournament.tournament_type !== "solo" && readyTeams.length === 0 ? (
          <div className="space-y-3">
            <p className="rounded border border-arena-borderStrong bg-arena-elevated p-3 text-xs text-arena-muted">
              You need a team where you are captain with exactly{" "}
              <strong>{requiredRosterSize}</strong> players (all having a PUBG UID set).
            </p>
            <Link href="/dashboard/teams" className="block">
              <Button variant="primary" className="w-full">
                Manage Teams
              </Button>
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {tournament.tournament_type !== "solo" && (
              <div>
                <label
                  htmlFor="team-select"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-arena-muted"
                >
                  Select Eligible Team
                </label>
                <select
                  id="team-select"
                  value={selectedTeamId}
                  onChange={(e) => setSelectedTeamId(e.target.value)}
                  className="w-full min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text"
                >
                  {readyTeams.map((tm) => (
                    <option key={tm.id} value={tm.id}>
                      {tm.name} ({tm.memberCount} players)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <section aria-label="Numbered lobby slots" className="space-y-2 rounded border border-arena-border bg-arena-bg p-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-bold uppercase tracking-wider text-arena-muted">Choose a lobby slot</p>
                <p className="text-[11px] text-arena-muted">{slotAvailabilityError ? "—" : `${currentLobbySlots.filter((slot) => slot.is_available).length} available`}</p>
              </div>
              {slotAvailabilityError ? (
                <p role="alert" className="text-xs text-amber-200">{slotAvailabilityError}</p>
              ) : currentLobbySlots.length === 0 ? (
                <p className="text-xs text-arena-muted">No numbered lobby slots are configured for this tournament.</p>
              ) : (
                <div className="grid max-h-44 grid-cols-5 gap-1.5 overflow-y-auto sm:grid-cols-7">
                  {currentLobbySlots.map((slot) => {
                    const selected = selectedSlot === slot.slot_number && slot.is_available;
                    return <button key={slot.slot_number} type="button" disabled={!slot.is_available || loading} aria-pressed={selected} onClick={() => setSelectedSlot(slot.slot_number)} className={`min-h-9 rounded border px-1 text-xs font-bold disabled:cursor-not-allowed ${selected ? "border-yellow-300 bg-yellow-300 text-slate-950" : slot.is_available ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20" : "border-slate-700 bg-slate-800 text-slate-400"}`}>#{slot.slot_number}</button>;
                  })}
                </div>
              )}
              {selectedSlot !== null && !slotAvailabilityError && <p aria-live="polite" className="text-xs font-semibold text-brand">Selected lobby slot: #{selectedSlot}</p>}
            </section>

            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={handleJoin}
              disabled={loading || selectedSlot === null || Boolean(slotAvailabilityError)} loading={loading}
            >
              {loading
                ? "Joining tournament..."
                : tournament.entry_fee > 0
                  ? `Join Tournament (${formatPkr(tournament.entry_fee)})`
                  : "Join Tournament (Free)"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
