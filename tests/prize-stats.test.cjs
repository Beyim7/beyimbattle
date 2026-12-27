const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { PGlite } = require("@electric-sql/pglite");

test("public total counts unique verified tournament credits and exposes no ledger rows", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create role outsider;
    create table wallet_transactions (
      id serial primary key, user_id uuid, reference text unique, amount bigint,
      balance_before bigint, balance_after bigint, processed_at timestamptz,
      transaction_type text, status text
    );
    create table tournament_manual_coin_credits(wallet_transaction_id integer unique);
    alter table wallet_transactions enable row level security;
    alter table tournament_manual_coin_credits enable row level security;
  `);
  await db.exec(readFileSync("supabase/migrations/20261227180000_total_prize_distributed.sql", "utf8"));
  async function total(role) {
    await db.exec("set role " + role);
    try {
      for (const table of ["wallet_transactions", "tournament_manual_coin_credits"]) {
        await assert.rejects(db.query("select * from " + table), { code: "42501" });
      }
      return (await db.query("select public.total_prize_distributed() as total")).rows;
    } finally {
      await db.exec("reset role");
    }
  }
  await assert.rejects(total("outsider"), { code: "42501" });
  assert.deepEqual(await total("anon"), [{ total: "0" }]);
  const user = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const ref = "prize:bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb:" + user + ":";
  async function credit(reference, status = "completed", type = "prize", after = 105, processed = true) {
    return db.query(`insert into wallet_transactions
      (user_id,reference,amount,balance_before,balance_after,processed_at,transaction_type,status)
      values ($1,$2,100,5,$3,case when $4 then now() end,$5,$6) returning id`,
      [user, reference, after, processed, type, status]);
  }
  for (const status of ["pending", "approved", "processing", "failed", "cancelled", "rejected"]) {
    await credit(ref + status, status);
  }
  await credit("tournament-payout:manual-coins:" + user);
  await credit(ref.replace(user, "cccccccc-cccc-cccc-cccc-cccccccccccc"));
  await credit(ref + "other", "completed", "adjustment");
  await credit(ref + "bad", "completed", "prize", 104);
  await credit(ref + "unverified", "completed", "prize", 105, false);
  const coin = await credit(ref + "linked");
  await db.query("insert into tournament_manual_coin_credits values ($1)", [coin.rows[0].id]);
  assert.deepEqual(await total("authenticated"), [{ total: "0" }]);
  await credit(ref + "winner");
  await assert.rejects(credit(ref + "winner"), { code: "23505" });
  await credit(ref);
  await credit(ref.replaceAll("b", "d") + "winner");
  for (const role of ["anon", "authenticated"]) {
    assert.deepEqual(await total(role), [{ total: "300" }]);
  }
});
