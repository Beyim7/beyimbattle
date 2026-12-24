import test from "node:test";
import assert from "node:assert/strict";
import { roomTournaments } from "./my-registrations";

const id = "00000000-0000-0000-0000-00000000000a";

test("session discovery uses one no-argument call and deduplicates IDs", async () => {
  let calls = 0;
  const result = await roomTournaments({
    async rpc(name, args) {
      calls++;
      assert.equal(name, "my_room_tournaments");
      assert.deepEqual(args, {});
      return { data: [{ tournament_id: id }, { tournament_id: id.toUpperCase() }], error: null };
    },
  });
  assert.equal(calls, 1);
  assert.deepEqual(result, { status: "ready", ids: new Set([id]) });
});

test("missing routine, denial and invalid rows never become successful empty eligibility", async () => {
  const check = (data: unknown, code?: string) =>
    roomTournaments({ rpc: async () => ({ data, error: code ? { code } : null }) });
  assert.equal((await check(null, "PGRST202")).status, "unavailable");
  assert.equal((await check([{ tournament_id: id }], "XX000")).status, "failed");
  assert.equal((await check([], "42501")).status, "failed");
  for (const payload of [null, {}, [null], [{ tournament_id: id }, { tournament_id: "" }]]) {
    assert.equal((await check(payload)).status, "failed");
  }
  assert.deepEqual(await check([]), { status: "ready", ids: new Set() });
  assert.equal((await roomTournaments({ rpc: async () => { throw new Error(); } })).status, "failed");
});
