import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resolveManualCoinEligibleMembers } from "./manual-tournament-coins-eligibility";

test("confirmed solo registration can target only its registered user without a snapshot", () => {
  assert.deepEqual(
    resolveManualCoinEligibleMembers({
      teamId: null,
      registeredUserId: "solo-user",
      hasRosterSnapshot: false,
      snapshotMembers: [],
    }),
    [{ userId: "solo-user", rosterRole: null }],
  );
});

test("team registration eligibility comes only from unique immutable snapshot members", () => {
  assert.deepEqual(
    resolveManualCoinEligibleMembers({
      teamId: "team-1",
      registeredUserId: "captain",
      hasRosterSnapshot: true,
      snapshotMembers: [
        { user_id: "captain", roster_role: "captain" },
        { user_id: "teammate", roster_role: "member" },
        { user_id: "teammate", roster_role: "member" },
      ],
    }),
    [
      { userId: "captain", rosterRole: "captain" },
      { userId: "teammate", rosterRole: "member" },
    ],
  );
});

test("team registration without an immutable snapshot has no eligible players", () => {
  assert.deepEqual(
    resolveManualCoinEligibleMembers({
      teamId: "team-1",
      registeredUserId: "captain",
      hasRosterSnapshot: false,
      snapshotMembers: [{ user_id: "live-team-member", roster_role: "member" }],
    }),
    [],
  );
});

test("database RPC skips snapshots only for the registered solo user and retains team snapshot validation", () => {
  const migration = readFileSync(
    join(process.cwd(), "supabase/migrations/20261219134100_task3_solo_coins_without_snapshot.sql"),
    "utf8",
  );
  const eligibilityStart = migration.indexOf("IF v_registration.team_id IS NULL THEN");
  const atomicWalletStart = migration.indexOf("PERFORM pg_catalog.pg_advisory_xact_lock", eligibilityStart);
  assert.ok(eligibilityStart >= 0);
  assert.ok(atomicWalletStart > eligibilityStart);
  const eligibility = migration.slice(eligibilityStart, atomicWalletStart);

  assert.match(eligibility, /v_tournament_type IS DISTINCT FROM 'solo'/);
  assert.match(eligibility, /v_registration\.reserved_slots IS DISTINCT FROM 1/);
  assert.match(eligibility, /p_recipient_user_id IS DISTINCT FROM v_registration\.user_id/);
  assert.match(eligibility, /ELSE[\s\S]*SELECT s\.\* INTO v_snapshot/);
  assert.match(eligibility, /No immutable roster snapshot exists for this registration/);
  assert.match(eligibility, /Latest roster snapshot is incomplete/);
  assert.match(eligibility, /Selected player is not present in the latest captured roster/);

  const original = readFileSync(
    join(process.cwd(), "supabase/migrations/20261219134032_task3_manual_tournament_coins.sql"),
    "utf8",
  );
  const functionMarker = "CREATE OR REPLACE FUNCTION public.admin_add_tournament_coins(";
  const originalFunctionStart = original.indexOf(functionMarker);
  const originalBodyStart = original.indexOf("BEGIN\n", originalFunctionStart);
  const originalSnapshotStart = original.indexOf("SELECT s.* INTO v_snapshot", originalBodyStart);
  const migrationFunctionStart = migration.indexOf(functionMarker);
  const migrationBodyStart = migration.indexOf("BEGIN\n", migrationFunctionStart);
  assert.equal(
    migration.slice(migrationBodyStart, eligibilityStart).replace(/\s+/g, " ").trim(),
    original.slice(originalBodyStart, originalSnapshotStart).replace(/\s+/g, " ").trim(),
  );

  const originalWalletStart = original.indexOf("PERFORM pg_catalog.pg_advisory_xact_lock");
  assert.equal(
    migration.slice(atomicWalletStart).replace(/\s+/g, " ").trim(),
    original.slice(originalWalletStart).replace(/\s+/g, " ").trim(),
  );
});
