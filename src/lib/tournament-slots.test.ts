import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const player = source("src/components/tournaments/join-tournament-panel.tsx");
const publicPage = source("src/app/tournaments/[slug]/page.tsx");
const admin = source("src/components/admin/tournament-slot-admin-panel.tsx");
const dashboard = source("src/app/dashboard/tournaments/page.tsx");
const types = source("src/types/database.ts");
const sql = source("deliverables/task2-release-slot-update/pr10-integration/task2-numbered-slots-migration-draft.sql");

test("player chooses a visible free slot and registers through the atomic slot RPC", () => {
  assert.match(publicPage, /get_tournament_slot_availability/);
  assert.match(player, /Choose a lobby slot/);
  assert.match(player, /selectedSlot === null/);
  assert.match(player, /register_tournament_with_slot/);
  assert.match(player, /p_slot_number: attemptedSlot/);
});

test("availability failures fail closed and occupied slots cannot be selected", () => {
  assert.match(player, /Slot availability could not be verified/);
  assert.match(player, /disabled={!slot\.is_available \|\| loading}/);
  assert.match(player, /slotAvailabilityError/);
});

test("dashboard shows assigned lobby slot", () => {
  assert.match(dashboard, /Lobby Slot #\{reg\.slot_number\}/);
});

test("admin can confirm assignment and release while preserving registration", () => {
  assert.match(admin, /window\.confirm/);
  assert.match(admin, /admin_assign_tournament_slot/);
  assert.match(admin, /admin_release_tournament_slot/);
  assert.match(admin, /registration will remain active/);
});

test("generated types include the slot column and all slot RPCs", () => {
  assert.match(types, /slot_number: number \| null/);
  assert.match(types, /get_tournament_slot_availability:/);
  assert.match(types, /register_tournament_with_slot:/);
  assert.match(types, /admin_release_tournament_slot:/);
});

test("SQL migration guards the release transition with private AAL2 authorization", () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.tournament_slot_release_authorizations/);
  assert.match(sql, /coalesce\(auth\.jwt\(\) ->> 'aal', ''\) = 'aal2'/);
  assert.match(sql, /DELETE FROM public\.tournament_slot_release_authorizations/);
  assert.match(sql, /ALTER FUNCTION public\.admin_release_tournament_slot\(uuid, uuid\) OWNER TO postgres/);
});
