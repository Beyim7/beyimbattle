import assert from "node:assert/strict";
import test from "node:test";
import { sumLedgerPages } from "./ledger-totals";
import { byTeam } from "./team-index";
import { allRows } from "./pages";
import { formatInstant } from "./timezone";

test("ledger aggregation respects response caps, signed values and transaction categories", async () => {
  const rows = [
    { transaction_type: "tournament_entry", amount: 100 },
    { transaction_type: "withdrawal", amount: 35 },
    { transaction_type: "refund", amount: 60 },
    { transaction_type: "deposit", amount: 90 },
    { transaction_type: "prize", amount: 80 },
    { transaction_type: "prize", amount: 500, reference: "single:event:entry" },
    { transaction_type: "deposit", amount: -10 },
    { transaction_type: "adjustment", amount: 999 },
  ];
  const pages: number[] = [];
  const result = await sumLedgerPages(async (from, to) => {
    pages.push(from);
    assert.equal(to - from, 999);
    return { data: rows.slice(from, from + 2), count: rows.length, error: null };
  });
  assert.deepEqual(pages, [0, 2, 4, 6]);
  assert.deepEqual(result, {
    depositsTotal: 80, withdrawalsTotal: 35, entriesTotal: 100, refundsTotal: 60, prizesTotal: 80,
  });
  assert.equal(result.entriesTotal - result.refundsTotal - result.prizesTotal, -40);
});

test("ledger rejects incomplete reads instead of returning partial or zero totals", async () => {
  await assert.rejects(sumLedgerPages(async () => ({ data: [], count: 1, error: null })), /unavailable/);
  await assert.rejects(sumLedgerPages(async () => ({ data: null, count: null, error: null })), /unavailable/);
});

test("account paging requests the configured range and continues from the actual server cap", async () => {
  const { data } = await allRows(async (from, to) => {
    assert.equal(to - from, 999);
    return { data: [from], count: 3, error: null };
  }, 1000);
  assert.deepEqual(data, [0, 1, 2]);
});

test("team lookup preserves per-team order and excludes unassociated registrations", () => {
  const rows = ["a", "b", null, "a"].map((team_id, index) => ({ team_id, index }));
  const index = byTeam(rows);
  assert.deepEqual(index.get("a"), [rows[0], rows[3]]);
  assert.deepEqual(index.get("b"), [rows[1]]);
  assert.equal(index.size, 2);
});

test("reused display formatters never carry an old timezone or seasonal offset to the next row", () => {
  const summer = "2030-07-01T12:00:00Z";
  const london = formatInstant(summer, "Europe/London");
  assert.match(london, /01:00 PM GMT\+1/);
  assert.match(formatInstant("2030-01-01T12:00:00Z", "Europe/London"), /12:00 PM GMT/);
  assert.match(formatInstant(summer, "Asia/Dubai"), /04:00 PM GMT\+4/);
  assert.equal(formatInstant(summer, "invalid"), "2030-07-01 12:00 UTC");
  assert.equal(formatInstant(summer, "Europe/London"), london);
});
