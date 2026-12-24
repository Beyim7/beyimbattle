"use client";
import { LocalTime } from "@/components/ui/local-time";
import { requestError } from "@/lib/query-status";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatPkr } from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { createSubmissionLock } from "@/lib/loading/submission-lock";

const MAX_SAFE_COINS = Number.MAX_SAFE_INTEGER;

export type ManualCoinPlayer = {
  registrationId: string;
  userId: string;
  teamId: string | null;
  teamName: string | null;
  playerRole: string;
  username: string;
  pubgPlayerName: string;
  pubgUid: string;
  registrationStatus: string;
  reservedSlots: number;
  paidAmount: number;
  registeredAt: string;
  slotNumber: number | null;
};

export type ManualCoinRegistration = Pick<ManualCoinPlayer,
  "registrationId" | "userId" | "teamId" | "teamName" | "username" | "pubgPlayerName" | "pubgUid"
  | "slotNumber" | "registrationStatus" | "reservedSlots" | "paidAmount" | "registeredAt"
> & { hasRosterSnapshot: boolean };

export type ManualCoinCreditHistory = {
  id: string;
  tournament_id: string;
  registration_id: string;
  recipient_user_id: string;
  amount: number;
  status: string;
  wallet_transaction_id: string;
  created_at: string;
  transaction_reference: string | null;
  transaction_status: string | null;
  transaction_created_at: string | null;
};

function creditKey(registrationId: string, userId: string) {
  return `${registrationId}:${userId}`;
}

function parseCreditResult(value: unknown): {
  status: "credited" | "already_credited";
  amount?: number;
  reference?: string;
  wallet_transaction_id?: string;
} | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = value as Record<string, unknown>;
  if (result.status !== "credited" && result.status !== "already_credited") return null;
  return {
    status: result.status,
    amount: typeof result.amount === "number" ? result.amount : undefined,
    reference: typeof result.reference === "string" ? result.reference : undefined,
    wallet_transaction_id: typeof result.wallet_transaction_id === "string" ? result.wallet_transaction_id : undefined,
  };
}

export function ManualTournamentCoins({
  tournamentId,
  tournamentTitle,
  registrations,
  players,
  credits,
  walletBalances,
}: {
  tournamentId: string;
  tournamentTitle: string;
  registrations: ManualCoinRegistration[];
  players: ManualCoinPlayer[];
  credits: ManualCoinCreditHistory[];
  walletBalances: Record<string, number>;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const submissionLock = useRef(createSubmissionLock());
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, { kind: "success" | "error"; text: string }>>({});

  const filteredPlayers = players.filter((player) => {
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return [
      player.pubgPlayerName,
      player.pubgUid,
      player.username,
      player.teamName ?? "",
      player.playerRole,
      player.registrationStatus,
      player.registrationId,
      String(player.slotNumber ?? ""),
    ].some((value) => value.toLowerCase().includes(query));
  });
  const filteredGroups = new Map<string, {
    registrationId: string;
    teamId: string | null;
    teamName: string | null;
    slotNumber: number | null;
    hasRosterSnapshot: boolean;
    players: ManualCoinPlayer[];
  }>();
  const query = search.trim().toLowerCase();
  const matchingRegistrations = registrations.filter((registration) => {
    const groupMatches = [
      registration.teamName ?? "",
      registration.username,
      registration.pubgPlayerName,
      registration.pubgUid,
      registration.registrationStatus,
      registration.registrationId,
      registration.userId,
      String(registration.slotNumber ?? ""),
    ].some((value) => value.toLowerCase().includes(query));
    return !query || groupMatches || filteredPlayers.some((player) => player.registrationId === registration.registrationId);
  });
  for (const registration of matchingRegistrations) {
    filteredGroups.set(registration.registrationId, {
      registrationId: registration.registrationId,
      teamId: registration.teamId,
      teamName: registration.teamName,
      slotNumber: registration.slotNumber,
      hasRosterSnapshot: registration.hasRosterSnapshot,
      players: [],
    });
  }
  for (const player of filteredPlayers) {
    let group = filteredGroups.get(player.registrationId);
    if (!group) {
      group = {
        registrationId: player.registrationId,
        teamId: null,
        teamName: null,
        slotNumber: player.slotNumber,
        hasRosterSnapshot: true,
        players: [],
      };
      filteredGroups.set(player.registrationId, group);
    }
    group.players.push(player);
  }

  async function addCoins(player: ManualCoinPlayer) {
    const key = creditKey(player.registrationId, player.userId);
    const enteredAmount = amounts[key] ?? "";
    if (!/^[0-9]+$/.test(enteredAmount)) {
      setFeedback((current) => ({ ...current, [key]: { kind: "error", text: "Enter a positive whole-number Coins amount." } }));
      return;
    }
    const amount = Number(enteredAmount);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > MAX_SAFE_COINS) {
      setFeedback((current) => ({ ...current, [key]: { kind: "error", text: "Amount must be between 1 and the maximum safe whole number." } }));
      return;
    }
    if (player.registrationStatus !== "confirmed") {
      setFeedback((current) => ({ ...current, [key]: { kind: "error", text: "Only confirmed tournament registrations can receive Coins." } }));
      return;
    }
    if (!submissionLock.current.acquire()) return;

    setBusyKey(key);
    setFeedback((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    try {
      const { data, error } = await supabase.rpc("admin_add_tournament_coins", {
        p_tournament_id: tournamentId,
        p_registration_id: player.registrationId,
        p_recipient_user_id: player.userId,
        p_amount: amount,
      });
      if (error) {
        setFeedback((current) => ({ ...current, [key]: { kind: "error", text: requestError(error) } }));
        return;
      }
      const result = parseCreditResult(data);
      if (!result) {
        setFeedback((current) => ({ ...current, [key]: { kind: "error", text: "The server returned an unexpected result. Refresh the credit history before retrying." } }));
        router.refresh();
        return;
      }
      if (result.status === "already_credited") {
        setFeedback((current) => ({
          ...current,
          [key]: { kind: "error", text: `This player already received ${formatPkr(result.amount ?? 0)} for this tournament registration. No additional Coins were added.` },
        }));
      } else {
        setAmounts((current) => ({ ...current, [key]: "" }));
        setFeedback((current) => ({
          ...current,
          [key]: { kind: "success", text: `${formatPkr(amount)} credited successfully${result.reference ? ` · reference ${result.reference}` : ""}.` },
        }));
      }
      router.refresh();
    } catch {
      setFeedback((current) => ({ ...current, [key]: { kind: "error", text: "Credit status is unconfirmed. Refresh history before taking any further action." } }));
      router.refresh();
    } finally {
      setBusyKey(null);
      submissionLock.current.release();
    }
  }

  return (
    <section className="basis-full rounded border border-arena-border bg-arena-bg p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wide text-brand">Manual Coins distribution</h4>
          <p className="mt-1 text-[10px] text-arena-muted">1 Coin = 1 PKR · Admin selects each player and amount manually. One successful credit per player per tournament.</p>
        </div>
        <Button type="button" size="sm" variant="secondary" aria-expanded={isOpen} onClick={() => setIsOpen((open) => !open)}>
          {isOpen ? "Hide player payouts" : `Add Coins · ${players.length} players`}
        </Button>
      </div>

      {isOpen && (
        <div className="mt-4 space-y-3">
          <div>
            <Label htmlFor={`manual-coin-search-${tournamentId}`}>Search registered players</Label>
            <Input
              id={`manual-coin-search-${tournamentId}`}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="PUBG name, PUBG UID, username, team, status or slot"
            />
          </div>
          <p className="text-[10px] text-arena-muted">{tournamentTitle} · Active registrations are listed; only confirmed registrations can receive Coins. Solo registrations list only the registered user; team players must come from the immutable registration-time snapshot. No live team roster, team wallet, or automatic team split is used.</p>
          <div className="overflow-x-auto rounded border border-arena-border">
            <table className="w-full min-w-[1050px] text-left text-xs">
              <caption className="sr-only">Manual tournament Coins distribution to registered players</caption>
              <thead className="border-b border-arena-border bg-arena-surface text-[10px] uppercase tracking-wide text-arena-muted">
                <tr>
                  <th scope="col" className="px-3 py-2">PUBG in-game name</th>
                  <th scope="col" className="px-3 py-2">PUBG UID</th>
                  <th scope="col" className="px-3 py-2">BEYIM username</th>
                  <th scope="col" className="px-3 py-2">Registration details</th>
                  <th scope="col" className="px-3 py-2">Wallet</th>
                  <th scope="col" className="px-3 py-2">Coins</th>
                  <th scope="col" className="px-3 py-2">Action / history</th>
                </tr>
              </thead>
              {Array.from(filteredGroups.values()).map((group) => (
                <tbody key={group.registrationId} className="divide-y divide-arena-border">
                  {group.teamId && (
                    <tr className="bg-arena-surface">
                      <th scope="rowgroup" colSpan={7} className="px-3 py-3 text-left font-display text-sm font-bold uppercase text-brand">
                        {group.teamName || `Team ${group.teamId.slice(0, 6)}`}
                        <span className="ml-3 font-mono text-[10px] font-semibold text-arena-muted">
                          {group.slotNumber ? `Slot #${group.slotNumber}` : "Slot unassigned"}
                        </span>
                      </th>
                    </tr>
                  )}
                  {(group.players.length === 0 || (group.teamId !== null && !group.hasRosterSnapshot)) && (
                    <tr>
                      <td colSpan={7} className="px-3 py-3 text-[10px] text-amber-200">
                        {group.teamId === null
                          ? "No registered user is available for this solo registration."
                          : group.hasRosterSnapshot
                            ? "This team registration has no roster members in its snapshot; no Coins can be credited."
                            : "No registration-time roster snapshot is available for this team registration; no players are eligible for Coins."}
                      </td>
                    </tr>
                  )}
                  {group.players.map((player) => {
                    const key = creditKey(player.registrationId, player.userId);
                    const history = credits.filter((credit) => credit.recipient_user_id === player.userId);
                    const credited = history[0];
                    const isBusy = busyKey === key;
                    const message = feedback[key];
                    return (
                      <tr key={key} className="align-top">
                        <td className="px-3 py-3 font-medium text-arena-text">{player.pubgPlayerName || "—"}</td>
                        <td className="px-3 py-3 font-mono text-arena-text">{player.pubgUid || "—"}</td>
                        <td className="px-3 py-3 text-arena-text">@{player.username || "unknown"}</td>
                        <td className="px-3 py-3 text-arena-text">
                          <p>{group.teamId ? player.playerRole : "Solo registration"}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-arena-muted">
                            <Badge tone={statusToTone(player.registrationStatus)}>{player.registrationStatus}</Badge>
                            <span>{player.reservedSlots} player slot(s)</span>
                            <span>Entry {formatPkr(player.paidAmount)}</span>
                            <span>Registered <LocalTime value={player.registeredAt} /></span>
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono text-arena-text">{walletBalances[player.userId] === undefined ? "No wallet" : formatPkr(walletBalances[player.userId])}</td>
                        <td className="px-3 py-3">
                          <Label className="sr-only" htmlFor={`manual-coins-${key}`}>Coins amount for @{player.username}</Label>
                          <Input
                            id={`manual-coins-${key}`}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={16}
                            value={amounts[key] ?? ""}
                            disabled={Boolean(credited) || player.registrationStatus !== "confirmed" || isBusy}
                            onChange={(event) => setAmounts((current) => ({ ...current, [key]: event.target.value }))}
                            placeholder="Whole Coins"
                          />
                        </td>
                        <td className="px-3 py-3">
                          {credited ? (
                            <Badge tone="brand">Already credited</Badge>
                          ) : (
                            <Button type="button" size="sm" variant="primary" disabled={Boolean(busyKey) || player.registrationStatus !== "confirmed" || !amounts[key]} loading={isBusy} onClick={() => void addCoins(player)}>
                              Add Coins
                            </Button>
                          )}
                          {player.registrationStatus !== "confirmed" && !credited && <p className="mt-1 max-w-48 text-[10px] text-arena-muted">Confirm this registration before crediting.</p>}
                          {message && <p role={message.kind === "error" ? "alert" : "status"} className={`mt-2 max-w-72 break-words text-[10px] ${message.kind === "success" ? "text-brand" : "text-red-300"}`}>{message.text}</p>}
                          {history.length > 0 && (
                            <details className="mt-2 min-w-64 rounded border border-arena-border bg-arena-surface p-2">
                              <summary className="cursor-pointer text-[10px] font-bold uppercase text-arena-muted">Credit history ({history.length})</summary>
                              <ul className="mt-2 space-y-2">
                                {history.map((credit) => (
                                  <li key={credit.id} className="space-y-0.5 border-t border-arena-border pt-2 text-[10px]">
                                    <p className="font-semibold text-arena-text">{formatPkr(credit.amount)} · {credit.status}</p>
                                    <p className="text-arena-muted"><LocalTime value={credit.transaction_created_at ?? credit.created_at} /> · wallet status {credit.transaction_status ?? "unknown"}</p>
                                    <p className="break-all font-mono text-arena-muted">{credit.transaction_reference ?? "Wallet transaction reference unavailable"}</p>
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
              {filteredGroups.size === 0 && (
                <tbody>
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-arena-muted">{players.length === 0 ? "No tournament registrations found." : "No registered players match this search."}</td></tr>
                </tbody>
              )}
            </table>
          </div>
          <p className="text-[10px] text-arena-muted">Each credit is an individual wallet transaction and audit entry. The server enforces AAL2, confirmed registration, the registered account for solo entries or immutable snapshot membership for teams, whole safe-integer amounts, and one credit per player per tournament; wallet changes and history commit atomically.</p>
        </div>
      )}
    </section>
  );
}
