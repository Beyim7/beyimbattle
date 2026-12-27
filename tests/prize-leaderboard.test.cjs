const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { PGlite } = require("@electric-sql/pglite");

test("confirmed tournament earnings, filters, privacy and ranks beyond 100", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create role outsider;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('app.viewer', true),'')::uuid
    $$;
    create table public_profiles (id uuid primary key, username text unique);
    create table tournaments (id uuid primary key, season text, status text);
    create table wallet_transactions (
      id serial primary key, user_id uuid, reference text unique, amount bigint,
      balance_before bigint, balance_after bigint, processed_at timestamptz,
      transaction_type text, status text
    );
    create table tournament_manual_coin_credits(wallet_transaction_id integer unique);
    alter table wallet_transactions enable row level security;
    alter table tournament_manual_coin_credits enable row level security;
    insert into public_profiles select md5(i::text)::uuid, 'player_'||i from generate_series(1,108) i;
    insert into tournaments values (md5('a')::uuid,'Winter','completed'),
      (md5('b')::uuid,'Summer','ongoing'),(md5('c')::uuid,'Summer','draft');
  `);
  await db.exec(readFileSync("supabase/migrations/20261227190000_prize_leaderboard.sql", "utf8"));
  async function board(search = null, season = null, tournament = null, limit = 100) {
    return (await db.query("select prize_leaderboard($1,$2,$3,$4) as b",
      [tournament,season,search,limit])).rows[0].b;
  }
  const ids = (await db.query("select id from tournaments where season='Winter'")).rows;
  async function pay(rank, n = 1500, cup = "a", player = 1, status = "completed", kind = "prize") {
    return (await db.query(`
      insert into wallet_transactions(user_id,reference,amount,balance_before,balance_after,processed_at,status,transaction_type)
      values (md5($1)::uuid,'prize:'||md5($2)::uuid||':'||md5($1)::uuid||':'||$3,
              $4::bigint,0,$4::bigint,now(),$5,$6) returning id`,
      [String(player),cup,rank,n,status,kind])).rows[0].id;
  }
  await pay("winner");
  assert.deepEqual(await board(), {entries:[{username:"player_1",rank:1,tournaments_won:1,coins:"1500"}],mine:null});
  await assert.rejects(pay("winner"), {code:"23505"});
  await pay("bonus",1500);
  await pay("winner",150,"b");
  for (const status of ["pending","cancelled","approved","processing","rejected","failed"]) {
    await pay(status,5000,"a",1,status);
  }
  await pay("other",2000,"a",1,"completed","adjustment");
  await pay("draft",5000,"c");
  await db.query("insert into tournament_manual_coin_credits values ($1)",[await pay("linked")]);
  await pay("manual");
  await pay("unprocessed");
  await pay("badbalance");
  await pay("mismatch");
  await db.exec(`
    update wallet_transactions set reference='tournament-payout:manual-coins:'||gen_random_uuid() where reference like '%:manual';
    update wallet_transactions set processed_at=null where reference like '%:unprocessed';
    update wallet_transactions set balance_after=0 where reference like '%:badbalance';
    update wallet_transactions set user_id=md5('2')::uuid where reference like '%:mismatch';
  `);
  await pay("winner",3150,"a",3);
  await pay("winner",3150,"a",2);
  const leaders = (await board()).entries;
  assert.deepEqual(leaders.map(x=>x.username),["player_1","player_2","player_3"]);
  assert.deepEqual(leaders[0],{username:"player_1",rank:1,tournaments_won:2,coins:"3150"});
  assert.equal((await board("player_1","Winter")).entries[0].coins,"3000");
  assert.equal((await board("player_1",null,ids[0].id)).entries[0].tournaments_won,1);
  assert.deepEqual((await board(null,"Summer",ids[0].id)).entries,[]);
  await db.exec(`
    insert into wallet_transactions(user_id,reference,amount,balance_before,balance_after,processed_at,status,transaction_type)
    select md5(i::text)::uuid,'prize:'||md5('a')::uuid||':'||md5(i::text)::uuid||':award',
      1000-i,0,1000-i,now(),'completed','prize' from generate_series(4,107) i;
    set role outsider;
  `);
  await assert.rejects(board(),{code:"42501"});
  await db.exec("reset role; set role anon");
  await assert.rejects(db.query("select * from wallet_transactions"),{code:"42501"});
  assert.equal((await board(null,null,null,500)).entries.length,100);
  assert.equal((await board(null,null,null,6)).entries.length,6);
  const found = await board("PLAYER_105");
  assert.deepEqual(found,{entries:[{username:"player_105",rank:105,tournaments_won:1,coins:"895"}],mine:null});
  assert.deepEqual((await board("player_108")).entries,[{username:"player_108",rank:null,tournaments_won:0,coins:"0"}]);
  assert.equal((await board("%")).entries.length,0);
  await db.exec("reset role; select set_config('app.viewer',md5('105')::uuid::text,false); set role authenticated");
  assert.deepEqual((await board("player_3")).mine,found.entries[0]);
  assert.equal((await board(null,"Summer")).mine.rank,null);
  await assert.rejects(db.query("select * from tournament_manual_coin_credits"),{code:"42501"});
});
