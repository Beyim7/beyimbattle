"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatPkr } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { createSubmissionLock } from "@/lib/loading/submission-lock";
import { Badge, statusToTone } from "@/components/ui/badge";

interface Props {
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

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
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("register_tournament", {
        p_tournament_id: tournament.id,
        p_team_id:
          tournament.tournament_type === "solo" ? undefined : selectedTeamId,
      });

      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }

      setSuccess("Registration confirmed! Check your Dashboard for match room details.");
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

            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={handleJoin}
              disabled={loading} loading={loading}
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
