import { failed } from "@/lib/query-status";
import { createClient } from "@/lib/supabase/server";
import { TournamentsAdminClient } from "@/components/admin/tournaments-admin-client";
import type { ManualCoinCreditHistory, ManualCoinPlayer, ManualCoinRegistration } from "@/components/admin/manual-tournament-coins";
import { resolveManualCoinEligibleMembers } from "@/lib/manual-tournament-coins-eligibility";

export const metadata = { title: "Admin Tournaments" };
export const dynamic = "force-dynamic";

export default async function AdminTournamentsPage() {
  const supabase = await createClient();
  const [{ data: tournaments, error: tournamentsError }, { data: regs, error: regsError }, { data: creditRows, error: creditRowsError }] = await Promise.all([
    supabase.from("tournaments").select("*").order("created_at", { ascending: false }),
    supabase.from("tournament_registrations")
      .select("id, tournament_id, user_id, team_id, registration_status, reserved_slots, paid_amount, registered_at, slot_number, teams(id, name)")
      .in("registration_status", ["pending", "confirmed"])
      .order("registered_at", { ascending: true }),
    supabase.from("tournament_manual_coin_credits").select("*").order("created_at", { ascending: false }),
  ]);

  if (failed("tournament administration", tournamentsError || regsError || creditRowsError)) throw new Error("Tournament data unavailable");
  const registrationRows = regs ?? [];
  const registrationIds = registrationRows.map((registration) => registration.id);
  const { data: snapshots, error: snapshotsError } = registrationIds.length > 0
    ? await supabase.from("tournament_registration_roster_snapshots")
        .select("id, registration_id, attempt_number")
        .in("registration_id", registrationIds)
        .order("attempt_number", { ascending: false })
    : { data: [], error: null };
  const latestSnapshotByRegistration = new Map<string, string>();
  for (const snapshot of snapshots ?? []) {
    if (!latestSnapshotByRegistration.has(snapshot.registration_id)) {
      latestSnapshotByRegistration.set(snapshot.registration_id, snapshot.id);
    }
  }
  const snapshotIds = Array.from(latestSnapshotByRegistration.values());
  const { data: snapshotMembers, error: snapshotMembersError } = snapshotIds.length > 0
    ? await supabase.from("tournament_registration_roster_snapshot_members")
        .select("snapshot_id, user_id, roster_role")
        .in("snapshot_id", snapshotIds)
    : { data: [], error: null };
  const membersBySnapshot = new Map<string, { user_id: string; roster_role: string }[]>();
  for (const member of snapshotMembers ?? []) {
    const members = membersBySnapshot.get(member.snapshot_id) ?? [];
    members.push({ user_id: member.user_id, roster_role: member.roster_role });
    membersBySnapshot.set(member.snapshot_id, members);
  }

  const userIds = Array.from(new Set([
    ...registrationRows.map((registration) => registration.user_id),
    ...(snapshotMembers ?? []).map((member) => member.user_id),
    ...(creditRows ?? []).map((credit) => credit.recipient_user_id),
  ]));
  const { data: profiles, error: profilesError } = userIds.length > 0
    ? await supabase.from("profiles").select("id, full_name, username, pubg_player_name, pubg_uid").in("id", userIds)
    : { data: [], error: null };
  const profileMap = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  const creditTransactionIds = Array.from(new Set((creditRows ?? []).map((credit) => credit.wallet_transaction_id)));
  const [{ data: creditTransactions, error: creditTransactionsError }, { data: wallets, error: walletsError }] = await Promise.all([
    creditTransactionIds.length > 0
      ? supabase.from("wallet_transactions").select("id, reference, status, created_at").in("id", creditTransactionIds)
      : { data: [], error: null },
    userIds.length > 0
      ? supabase.from("wallets").select("user_id, balance").in("user_id", userIds)
      : { data: [], error: null },
  ]);
  if (failed("recipient data", snapshotsError || snapshotMembersError || profilesError || creditTransactionsError || walletsError)) throw new Error("Recipient data unavailable");
  const transactionsById = new Map((creditTransactions ?? []).map((transaction) => [transaction.id, transaction]));
  const walletBalancesByUser = Object.fromEntries((wallets ?? []).map((wallet) => [wallet.user_id, wallet.balance]));

  const confirmedByTournament: Record<string, { userId: string; label: string; uid: string; username: string; name: string }[]> = {};
  const slotRegistrationsByTournament: Record<string, { registrationId: string; label: string; registrationStatus: string; slotNumber: number | null }[]> = {};
  const registrationsByTournament: Record<string, ManualCoinRegistration[]> = {};
  const playersByTournament: Record<string, ManualCoinPlayer[]> = {};
  for (const registration of registrationRows) {
    const profile = profileMap.get(registration.user_id);
    const team = registration.teams as unknown as { id: string; name: string } | null;
    const label = team
      ? `${team.name} (Capt: @${profile?.username ?? registration.user_id.slice(0, 6)})`
      : `${profile?.pubg_player_name || profile?.username || registration.user_id.slice(0, 6)}`;
    slotRegistrationsByTournament[registration.tournament_id] ??= [];
    slotRegistrationsByTournament[registration.tournament_id].push({
      registrationId: registration.id,
      label,
      registrationStatus: registration.registration_status,
      slotNumber: registration.slot_number,
    });
    if (registration.registration_status === "confirmed") {
      confirmedByTournament[registration.tournament_id] ??= [];
      confirmedByTournament[registration.tournament_id].push({
        userId: registration.user_id, label, uid: profile?.pubg_uid || "Unavailable",
        name: profile?.full_name || profile?.pubg_player_name || label, username: profile?.username || "",
      });
    }

    const common = {
      registrationId: registration.id,
      userId: registration.user_id,
      teamId: registration.team_id,
      teamName: team?.name ?? null,
      username: profile?.username ?? "",
      pubgPlayerName: profile?.pubg_player_name ?? "",
      pubgUid: profile?.pubg_uid ?? "",
      slotNumber: registration.slot_number,
      registrationStatus: registration.registration_status,
      reservedSlots: registration.reserved_slots,
      paidAmount: registration.paid_amount,
      registeredAt: registration.registered_at,
    };
    registrationsByTournament[registration.tournament_id] ??= [];
    registrationsByTournament[registration.tournament_id].push({
      ...common,
      hasRosterSnapshot: latestSnapshotByRegistration.has(registration.id),
    });

    const snapshotId = latestSnapshotByRegistration.get(registration.id);
    const snapshotMembers = snapshotId ? membersBySnapshot.get(snapshotId) ?? [] : [];
    const eligibleMembers = resolveManualCoinEligibleMembers({
      teamId: registration.team_id,
      registeredUserId: registration.user_id,
      hasRosterSnapshot: snapshotId !== undefined,
      snapshotMembers,
    });
    for (const { userId: recipientId, rosterRole } of eligibleMembers) {
      const recipientProfile = profileMap.get(recipientId);
      playersByTournament[registration.tournament_id] ??= [];
      playersByTournament[registration.tournament_id].push({
        ...common,
        userId: recipientId,
        playerRole: registration.team_id
          ? recipientId === registration.user_id ? `Registered user · ${rosterRole ?? "member"}` : rosterRole ?? "member"
          : "Solo player",
        username: recipientProfile?.username ?? "",
        pubgPlayerName: recipientProfile?.pubg_player_name ?? "",
        pubgUid: recipientProfile?.pubg_uid ?? "",
      });
    }
  }

  const manualCreditsByTournament: Record<string, ManualCoinCreditHistory[]> = {};
  for (const credit of creditRows ?? []) {
    const transaction = transactionsById.get(credit.wallet_transaction_id);
    manualCreditsByTournament[credit.tournament_id] ??= [];
    manualCreditsByTournament[credit.tournament_id].push({
      id: credit.id,
      tournament_id: credit.tournament_id,
      registration_id: credit.registration_id,
      recipient_user_id: credit.recipient_user_id,
      amount: Number(credit.amount),
      status: credit.status,
      wallet_transaction_id: credit.wallet_transaction_id,
      created_at: credit.created_at,
      transaction_reference: transaction?.reference ?? null,
      transaction_status: transaction?.status ?? null,
      transaction_created_at: transaction?.created_at ?? null,
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">Tournament Management</h1>
        <p className="mt-1 text-sm text-arena-muted">Create lobbies, control registration windows, upload banners, cancel with refunds, and distribute PKR prizes or manual Coins.</p>
      </div>
      <TournamentsAdminClient
        tournaments={tournaments ?? []}
        confirmedByTournament={confirmedByTournament}
        slotRegistrationsByTournament={slotRegistrationsByTournament}
        registrationsByTournament={registrationsByTournament}
        playersByTournament={playersByTournament}
        manualCreditsByTournament={manualCreditsByTournament}
        walletBalancesByUser={walletBalancesByUser}
      />
    </div>
  );
}
