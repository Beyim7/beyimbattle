export type SnapshotRosterMember = {
  user_id: string;
  roster_role: string;
};

export type ManualCoinEligibleMember = {
  userId: string;
  rosterRole: string | null;
};

/**
 * Resolve the only accounts that may be offered manual Coins for a registration.
 * Solo registrations use their registered account; team registrations require
 * an immutable snapshot and never consult the live team roster.
 */
export function resolveManualCoinEligibleMembers(input: {
  teamId: string | null;
  registeredUserId: string;
  hasRosterSnapshot: boolean;
  snapshotMembers: SnapshotRosterMember[];
}): ManualCoinEligibleMember[] {
  if (input.teamId === null) {
    return [{ userId: input.registeredUserId, rosterRole: null }];
  }

  if (!input.hasRosterSnapshot) return [];

  const uniqueMembers = new Map<string, string>();
  for (const member of input.snapshotMembers) {
    if (!uniqueMembers.has(member.user_id)) {
      uniqueMembers.set(member.user_id, member.roster_role);
    }
  }

  return Array.from(uniqueMembers, ([userId, rosterRole]) => ({ userId, rosterRole }));
}
