const { test } = require("node:test");
const assert = require("node:assert/strict");

const { PGlite } = require("@electric-sql/pglite");

const { fixture, migration } = require("./single-matches-fixture.cjs");
const config = {
  title: "Test scrim",
  map: "Erangel",
  mode: "Solo",
  capacity: 1,
  budget: 1500,
  fee: 0,
  starts: new Date(Date.now() + 86400000).toISOString(),
  deadline: new Date(Date.now() + 3600000).toISOString(),
  rules: "Free entry",
  prizes: "1 Kill = 50 Coins",
};
test("Single Match isolation and lifecycle", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(fixture);
  for (const m of [
    "20261227180000_total_prize_distributed",
    "20261227190000_prize_leaderboard",
    "20261228120000_single_matches",
  ])
    await db.exec(migration(m));
  const q = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.v;
  const login = (i, aal = "aal2") =>
    db.exec(
      `reset role;select set_config('test.viewer',md5('${i}')::uuid::text,false);set test.aal='${aal}'; set role authenticated;`,
    );
  const list = (admin = false, history = false) =>
    q("select single_match_list($1,$2,0,$3) v", [admin, history, id]);
  let id = null,
    rev = 0;
  async function act(action, data = {}, revision = rev) {
    const result = await q("select single_match_manage($1,$2,$3,$4) v", [
      action,
      id,
      revision,
      JSON.stringify(data),
    ]);
    id = result;
    rev = action === "create" ? 1 : rev + 1;
  }
  async function create(fields = {}) {
    id = null;
    rev = 0;
    await act("create", {
      creationToken: crypto.randomUUID(),
      ...config,
      ...fields,
    });
  }
  const join = (team = null) =>
    q("select single_match_join($1,$2,md5($3)::uuid) v", [id, rev, team]);
  const room = () => q("select single_match_room($1) v", [id]);
  const denied = { code: "42501" };
  const secret = { code: "room999", password: "private999" };
  const setup = async () => {
    await act("close");
    await act("save_room", secret);
  };
  await t.test(
    "RLS, private schema, Admin MFA and restricted writes",
    async () => {
      assert.equal(
        await q(
          "select count(*)::int v from pg_class where relnamespace='single_match'::regnamespace and relkind='r' and relrowsecurity",
        ),
        6,
      );
      await db.exec("set role anon");
      await assert.rejects(list(), denied);
      for (const i of [8, 3, 1, 2]) {
        await login(i, i <= 2 ? "aal1" : "aal2");
        await assert.rejects(create(), denied);
        await assert.rejects(list(true), denied);
        await assert.rejects(q("select * from single_match.rooms"), denied);
      }
      await login(1);
      await assert.rejects(create({ fee: -1 }));
      await assert.rejects(create({ deadline: "2001-01-01" }));
      await create();
      await assert.rejects(list(), denied);
      await login(3);
      assert.equal((await list()).matches.length, 0);
      await login(1);
      await act("edit", { ...config, title: "Edited" });
      await act("publish");
      await act("unpublish");
      await act("publish");
      await assert.rejects(act("cancel", {}, rev - 1), /changed/);
    },
  );
  await t.test(
    "registration, capacity, authorization, publication, updates, hiding and cancellation",
    async () => {
      await login(8);
      await assert.rejects(join(), /eligible/);
      await login(3);
      assert.equal((await list()).matches[0].title, "Edited");
      await join();
      await assert.rejects(join(), /already/i);
      await assert.rejects(act("save_room", secret), denied);
      await login(4);
      await assert.rejects(join(), /full/);
      await login(1);
      await assert.rejects(act("unpublish"));
      await assert.rejects(act("complete", { confirmed: true }));
      await setup();
      await login(3);
      await assert.rejects(room(), denied);
      await login(1);
      await act("show");
      await act("save_room", { ...secret, password: "replacement" });
      await login(4);
      await assert.rejects(room(), denied);
      await login(3);
      assert.equal((await room()).password, "replacement");
      assert.deepEqual(
        await q("select single_match_room($1,$2,true) v", [id, rev]),
        { authorized: true },
      );
      await assert.rejects(
        q("select single_match_room($1,$2,true) v", [id, rev - 1]),
        denied,
      );
      for (const [change, restore] of [
        [
          "update auth.sessions set not_after=now()",
          "update auth.sessions set not_after=null",
        ],
        [
          "update auth.users set banned_until=now()+interval '1 hour'",
          "update auth.users set banned_until=null",
        ],
        [
          "update auth.users set deleted_at=now()",
          "update auth.users set deleted_at=null",
        ],
        [
          "update user_roles set role='moderator' where user_id=auth.uid()",
          "update user_roles set role='player' where user_id=auth.uid()",
        ],
      ]) {
        await db.exec("reset role;" + change);
        await login(3);
        await assert.rejects(room(), denied);
        await db.exec("reset role;" + restore);
        await login(3);
      }
      assert.doesNotMatch(JSON.stringify(await list()), /replacement|room999/);
      await login(1);
      await act("hide");
      await login(3);
      await assert.rejects(room(), denied);
      await login(1);
      await act("show");
      await act("cancel");
      await assert.rejects(act("show"));
      await login(3);
      await assert.rejects(room(), denied);
      await db.exec("reset role");
      assert.equal(await q("select count(*)::int v from wallets"), 0);
    },
  );
  await t.test(
    "Duo & Squad require leader and exact roster, manual fee confirmation and immutable access",
    async () => {
      for (const mode of ["Duo", "Squad"]) {
        await login(2);
        await create({ mode, fee: 100 });
        await act("publish");
        await login(4);
        await assert.rejects(join(mode.toLowerCase()), /leader/);
        await login(3);
        await assert.rejects(join(mode === "Duo" ? "squad" : "duo"), /exactly/);
        await join(mode.toLowerCase());
        await login(1);
        await setup();
        await assert.rejects(act("show"), /Confirm/);
        const entry = (await list(true)).matches[0].entries[0].id;
        await assert.rejects(
          act("confirm", { entry, amount: 100 }),
          /reference/,
        );
        await assert.rejects(
          act("confirm", {
            entry,
            amount: 99,
            evidence: "PAYMENT",
            provider: "jazzcash",
            verified: true,
          }),
          /exact/,
        );
        if (mode === "Squad")
          await assert.rejects(
            act("confirm", {
              entry,
              amount: 100,
              evidence: " duo-001 ",
              provider: "easypaisa",
              verified: true,
            }),
            { code: "23505" },
          );
        await act("confirm", {
          entry,
          amount: 100,
          evidence: mode + "-001",
          provider: "jazzcash",
          verified: true,
        });
        await act("show");
        await db.exec(
          "reset role;update team_members set user_id=md5('7')::uuid where team_id=md5('" +
            mode.toLowerCase() +
            "')::uuid and user_id=md5('4')::uuid",
        );
        await login(7);
        await assert.rejects(room(), denied);
        await login(4);
        assert.deepEqual(await room(), secret);
        await login(2);
        await act("cancel");
        await act("settle", {
          entry,
          decision: "refunded_externally",
          evidence: mode + "-refund",
          provider: "jazzcash",
          verified: true,
        });
        await assert.rejects(
          act("settle", {
            entry,
            decision: "retained",
            evidence: "other",
            provider: "jazzcash",
            verified: true,
          }),
          { code: "23505" },
        );
      }
      await db.exec("reset role");
      assert.equal(
        await q("select count(*)::int v from wallet_transactions"),
        0,
      );
    },
  );

  await t.test(
    "deadlines, finalization, atomic payout, duplicate rejection and tournament isolation",
    async () => {
      await login(1);
      await create();
      await act("publish");
      await db.exec(
        "reset role;update single_match.events set deadline=now()-interval '1 minute' where status='Upcoming'",
      );
      await login(3);
      await assert.rejects(join(), /closed/);
      await login(1);
      await act("cancel");
      await create();
      await act("publish");
      await login(3);
      await join();
      await login(1);
      await setup();
      await act("show");
      await assert.rejects(act("live"));
      await db.exec(
        "reset role;update single_match.events set starts=now(),deadline=now() where status='Room Published'",
      );
      await login(1);
      await act("live");
      const entry = (await list(true)).matches[0].entries[0].id;
      const result = { entry, name: "p3", position: 1, kills: 2, coins: 1500 };
      await assert.rejects(
        act("complete", {
          confirmed: true,
          results: [{ ...result, name: "p4" }],
        }),
      );
      await assert.rejects(
        act("complete", {
          confirmed: true,
          results: [{ ...result, coins: -1 }],
        }),
      );
      await act("complete", {
        confirmed: true,
        results: [result],
        notes: "GG",
      });
      await login(3);
      await assert.rejects(room(), denied);
      assert.equal(
        (await list(false, true)).matches.find((m) => m.id === id).results[0]
          .coins,
        1500,
      );
      const pay = () => act("pay", { position: 1, confirmed: true });
      await assert.rejects(pay(), denied);
      await db.exec(
        "reset role;alter table audit_logs add constraint fail_credit check(action<>'single.credit')",
      );
      await login(1);
      await assert.rejects(pay(), { code: "23514" });
      await db.exec("reset role");
      assert.equal(await q("select count(*)::int v from wallets"), 0);
      await db.exec("alter table audit_logs drop constraint fail_credit");
      await login(2);
      await pay();
      await assert.rejects(pay(), /already paid/);
      await db.exec("reset role");
      assert.equal(await q("select balance v from wallets"), 1500);
      assert.equal(
        await q("select count(*)::int v from wallet_transactions"),
        1,
      );
      assert.equal(await q("select total_prize_distributed() v"), "0");
      assert.deepEqual((await q("select prize_leaderboard() v")).entries, []);
      assert.equal(
        await q(
          "select count(*)::int v from notifications where message like '%private999%' or message like '%room999%'",
        ),
        0,
      );
      assert.equal(
        await q(
          "select count(distinct notification_type)::int v from notifications where notification_type in ('single.registration','single.show','single.cancel','single.complete')",
        ),
        4,
      );
    },
  );
  await t.test(
    "fee reconciliation, withdrawal, cancellation and immutable declined rosters",
    async () => {
      const report = () => q("select single_match_report() v");
      await login(3);
      await assert.rejects(report(), denied);
      await login(1);
      await create({ fee: 175 });
      await act("publish");
      await login(3);
      await join();
      const current = async () =>
        (await list(true)).matches
          .find((m) => m.id === id)
          .entries.find((x) => !x.closed);
      await login(1);
      assert.equal(
        (await q("select single_match_list(true) v")).matches.find(
          (x) => x.id === id,
        ).entries.length,
        0,
      );
      const first = (await current()).id;
      await act("decline", { entry: first });
      await login(3);
      await join();
      await login(1);
      const entry = (await current()).id;
      await act("confirm", {
        entry,
        amount: 175,
        evidence: "cash-018",
        provider: "easypaisa",
        verified: true,
      });
      await login(4);
      const withdraw = () =>
        q("select single_match_withdraw($1,$2) v", [id, entry]);
      await assert.rejects(withdraw(), denied);
      await login(3);
      await withdraw();
      rev++;
      await login(1);
      assert.equal((await report()).pending, "175");
      await assert.rejects(
        act("settle", {
          entry,
          evidence: "refund-98",
          decision: "refunded_externally",
        }),
        /Verify/,
      );
      await act("settle", {
        entry,
        verified: true,
        evidence: "case-018",
        provider: "easypaisa",
        decision: "retained",
      });
      const rows = (await list(true)).matches.find((m) => m.id === id).entries;
      assert.equal(rows.length, 2);
      assert.ok(rows.every((x) => x.names[0] === "p3"));
      assert.equal(rows.find((x) => x.id === first).closed, "declined");
      const archived = rows.find((x) => x.id === entry);
      assert.equal(archived.closed, "withdrawn");
      assert.equal(archived.review.length, 3);
      assert.equal(archived.review[0].actor, "p1");
      assert.ok(archived.review[0].at);
      assert.equal(archived.review[0].evidence, "cash-018");
      assert.deepEqual(await report(), {
        verified: "375",
        refunded: "200",
        retained: "175",
        pending: "0",
        resolved: "0",
        paid: "1500",
      });
      await act("cancel");
      await assert.rejects(q("delete from single_match.decisions"), denied);
      await db.exec("reset role");
      await assert.rejects(
        q("delete from single_match.decisions"),
        /append-only/,
      );
      await assert.rejects(
        q("update single_match.decisions set amount=50"),
        /append-only/,
      );
      assert.equal(
        await q("select count(*)::int v from wallet_transactions"),
        1,
      );
    },
  );
  await t.test(
    "multiple winners, budget, wallet bounds, late rollback and dashboard isolation",
    async () => {
      await login(1);
      for (const budget of [-1, 0.5, null, 100000001])
        await assert.rejects(create({ budget }));
      await create({ capacity: 2, budget: 300 });
      await act("publish");
      for (const i of [4, 5]) {
        await login(i);
        await join();
      }
      await login(1);
      await setup();
      await act("show");
      await db.exec(
        "reset role;update single_match.events set starts=now(),deadline=now() where status='Room Published'",
      );
      await login(1);
      await act("live");
      const entries = (await list(true)).matches.find(
        (x) => x.id === id,
      ).entries;
      const results = entries.map((e, i) => ({
        entry: e.id,
        name: e.names[0],
        position: i + 1,
        coins: 150,
      }));
      await assert.rejects(
        act("complete", {
          confirmed: true,
          results: [results[0], { ...results[1], coins: 151 }],
        }),
        /budget/,
      );
      await act("complete", { confirmed: true, results });
      await assert.rejects(
        act("edit", { ...config, budget: 1 }),
        /unavailable/,
      );
      const recipient = results[0].name;
      const pay = () => act("pay", { confirmed: true, position: 1 });
      const setBalance = async (balance) => {
        await db.exec("reset role");
        await db.query(
          "insert into wallets(user_id,balance) select id,$2 from profiles where username=$1 on conflict(user_id) do update set balance=excluded.balance",
          [recipient, balance],
        );
        await login(1);
      };
      for (const invalid of [null, "-1", "9007199254740842"]) {
        await setBalance(invalid);
        await assert.rejects(pay(), { code: "22003" });
      }
      await setBalance("9007199254740841");
      for (const bad of [null, -1, "9007199254740842"]) {
        await db.exec("reset role");
        await db.query(
          "update wallets set reserved_balance=$1 where user_id=(select id from profiles where username=$2)",
          [bad, recipient],
        );
        await login(1);
        await assert.rejects(pay(), { code: "22003" });
      }
      await db.exec("reset role;update wallets set reserved_balance=0");
      await assert.rejects(
        db.query("delete from profiles where username=$1", [recipient]),
        { code: "23503" },
      );
      await db.exec(
        "reset role;alter table notifications add constraint fail_prize check(notification_type<>'wallet.prize') not valid",
      );
      await login(1);
      await assert.rejects(pay(), { code: "23514" });
      await db.exec(
        "reset role;alter table notifications drop constraint fail_prize",
      );
      assert.equal(
        await q("select count(*)::int v from wallet_transactions"),
        1,
      );
      await login(1);
      await pay();
      await assert.rejects(pay(), /already paid/);
      await assert.rejects(
        act("edit", { ...config, budget: 100 }),
        /unavailable/,
      );
      await act("pay", { confirmed: true, position: 2 });
      await db.exec("reset role");
      assert.equal(
        await q("select max(balance)::text v from wallets"),
        "9007199254740991",
      );
      assert.equal(await q("select total_prize_distributed() v"), "0");
      assert.deepEqual((await q("select prize_leaderboard() v")).entries, []);
      await db.exec(
        "insert into wallet_transactions(transaction_type,status,amount,reference) values ('tournament_entry','completed',500,'entry:old'),('refund','completed',50,'refund:old'),('prize','completed',80,'old-award'),('prize','pending',5,'pending-award')",
      );
      await login(1);
      assert.equal(
        (await q("select admin_get_dashboard_stats() v")).platform_revenue_pkr,
        370,
      );
      assert.equal((await q("select single_match_report() v")).paid, "1800");
    },
  );
  await t.test(
    "all six ACLs, private functions and tables, inactive and mixed accounts",
    async () => {
      await db.exec("reset role");
      assert.equal(
        await q(`select count(*)::int v from pg_proc p
      where pronamespace='public'::regnamespace and proname like 'single_match%'
        and prosecdef and proconfig @> array['search_path=""','row_security=off']
        and has_function_privilege('authenticated',p.oid,'execute')
        and not has_function_privilege('anon',p.oid,'execute')
        and not has_function_privilege('service_role',p.oid,'execute')`),
        6,
      );
      for (const role of ["anon", "authenticated", "service_role"]) {
        assert.equal(
          await q(`select has_schema_privilege('${role}','single_match','usage') or
        exists(select from pg_proc where pronamespace='single_match'::regnamespace and has_function_privilege('${role}',oid,'execute')) or
        exists(select from pg_class where relnamespace='single_match'::regnamespace and relkind='r' and has_table_privilege('${role}',oid,'select,insert,update,delete')) v`),
          false,
        );
      }
      await db.exec(
        "insert into user_roles values(md5('7')::uuid,'moderator')",
      );
      await login(7);
      await assert.rejects(list(), denied);
      await db.exec(
        "reset role;delete from user_roles where role='moderator' and user_id=md5('7')::uuid",
      );
      await login(1, "aal1");
      await assert.rejects(q("select single_match_report() v"), denied);
    },
  );
  await t.test(
    "one draft per retry token, retained history, closed entry lock and retirement",
    async () => {
      await login(1);
      const creationToken = crypto.randomUUID();
      await create({ creationToken });
      const orig = id;
      await assert.rejects(create({ creationToken }), { code: "23505" });
      id = orig;
      rev = 1;
      await act("publish");
      await login(6);
      await join();
      const entry = (await list()).matches[0].captainEntry;
      await db.exec("reset role");
      const retire = () => q("delete from profiles where username='p6'");
      await assert.rejects(retire(), { code: "23503" });
      await login(6);
      await q("select single_match_withdraw($1,$2)", [id, entry]);
      rev++;
      await login(1);
      const m = (await list(true)).matches[0];
      assert.equal(m.used, 0);
      assert.equal(m.hasEntries, true);
      await assert.rejects(act("unpublish"), /unavailable/);
      await assert.rejects(
        act("edit", { ...config, mode: "Duo" }),
        /registered mode/,
      );
      await db.exec("reset role");
      await retire();
      assert.equal(
        await q("select count(*)::int v from profiles where username='p6'"),
        0,
      );
      await login(1);
      const archived = (await list(true)).matches[0].entries[0];
      assert.deepEqual(archived.names, ["p6"]);
      assert.equal(archived.review[0].decision, "withdrawn");
    },
  );
  await t.test(
    "withdrawal churn is bounded per captain and match and recovers",
    async () => {
      await login(1);
      await create();
      await act("publish");
      await login(7);
      for (let i = 0; i < 5; i++) {
        await join();
        const entry = (await list()).matches[0].captainEntry;
        await q("select single_match_withdraw($1,$2)", [id, entry]);
        rev++;
      }
      await assert.rejects(join(), /Too many registrations/);
      await db.exec("reset role");
      await db.query(
        "update single_match.entries set registered_at=now()-interval '11 min' where event=$1",
        [id],
      );
      await login(7);
      await join();
      await login(1);
      await act("cancel");
    },
  );
  await t.test(
    "verified receipt and match evidence are mutually exclusive in either order",
    async () => {
      await login(7);
      const deposit = (n) =>
        q(
          "select wallet_create_deposit(125,'jazzcash','fixture',null,md5('7')::uuid::text||'/'||$1) v",
          [String(n)],
        );
      const d1 = await deposit(1),
        d2 = await deposit(2);
      const approve = (req, ref) =>
        q("select admin_approve_deposit_receipt($1,$2)", [req, ref]);
      await login(1);
      await approve(d1, "EA-7001");
      await create({ fee: 125, budget: 0 });
      await act("publish");
      await login(7);
      await join();
      await login(2);
      const entry = (await list(true)).matches[0].entries[0].id;
      const verification = {
        entry,
        amount: 125,
        verified: true,
        provider: "easypaisa",
        evidence: "ea7001",
      };
      await assert.rejects(
        act("confirm", { ...verification, provider: null }),
        /provider/,
      );
      await assert.rejects(
        act("confirm", { ...verification, verified: false }),
        /Verify/,
      );
      await assert.rejects(act("confirm", verification), { code: "23505" });
      await act("confirm", { ...verification, evidence: "txn-7002" });
      await assert.rejects(approve(d2, " JazzCash: TxN 7002 "), {
        code: "23505",
      });
      await db.exec("reset role");
      assert.equal(
        await q("select status v from deposit_requests where id=$1", [d2]),
        "pending",
      );
      assert.equal(
        await q("select balance v from wallets where user_id=md5('7')::uuid"),
        125,
      );
      assert.equal(
        await q(
          "select count(*)::int v from wallet_transactions where transaction_type='deposit'",
        ),
        1,
      );
      await login(2);
      await act("cancel");
      await login(7);
      const mine = (await list(false, true)).matches[0];
      assert.equal(mine.myHistory[0].payment, "pending_review");
      assert.doesNotMatch(
        JSON.stringify(mine),
        /txn-7002|easypaisa|creation_token/,
      );
      await db.exec(
        "reset role;update user_roles set role='admin' where user_id=md5('7')::uuid",
      );
      await login(7);
      const settlement = {
        ...verification,
        decision: "refunded_externally",
        evidence: "refund-7002",
      };
      await assert.rejects(act("settle", settlement), denied);
      await db.exec("reset role");
      await assert.rejects(q("delete from profiles where username='p7'"), {
        code: "23503",
      });
      await login(1);
      await assert.rejects(
        act("settle", { ...settlement, provider: "jazzcash" }),
        /verified fee/,
      );
      await act("settle", settlement);
      await db.exec("reset role");
      assert.equal(
        await q(
          "select held_profile is null v from single_match.members where entry=$1",
          [entry],
        ),
        true,
      );
      assert.equal(
        await q("select balance v from wallets where user_id=md5('7')::uuid"),
        125,
      );
      await login(1);
      await approve(d2, "unused-7003");
    },
  );
  await t.test(
    "registration identity survives rename, zero budget, final result retention",
    async () => {
      await login(1);
      await create({ budget: 0 });
      await act("publish");
      await login(3);
      await join();
      await login(1);
      await setup();
      await act("show");
      await db.exec(
        "reset role;update profiles set username='renamed' where username='p3';update single_match.events set starts=now(),deadline=now() where status='Room Published'",
      );
      await login(1);
      await act("live");
      const entry = (await list(true)).matches[0].entries[0].id;
      const finish = (name, coins) =>
        act("complete", {
          confirmed: true,
          results: [{ entry, name, position: 1, coins }],
        });
      await assert.rejects(finish("renamed", 0), /registered winner/);
      await assert.rejects(finish("p3", 1), /budget/);
      await finish("p3", 0);
      await assert.rejects(
        act("pay", { position: 1, confirmed: true }),
        /unavailable/,
      );
      await db.exec("reset role;delete from profiles where username='renamed'");
      await login(1);
      assert.equal((await list(true, true)).matches[0].results[0].name, "p3");
      assert.equal((await q("select single_match_report() v")).paid, "1800");
    },
  );
});

test("late dashboard drift rolls back schema and deposit trigger", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(fixture);
  await db.exec(
    "create or replace function admin_get_dashboard_stats() returns jsonb language sql as $$select '{}'::jsonb$$",
  );
  await assert.rejects(
    db.exec(migration("20261228120000_single_matches")),
    /Unexpected dashboard/,
  );
  await db.exec("rollback");
  const { rows } = await db.query(
    "select to_regnamespace('single_match') is null and not exists(select from pg_trigger where tgname='reconcile_single_deposit') ok",
  );
  assert.equal(rows[0].ok, true);
});

test("installation aborts on inherited anonymous RPC access", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(fixture);
  await db.exec("grant authenticated to anon");
  await assert.rejects(
    db.exec(migration("20261228120000_single_matches")),
    /Unsafe Single Match privileges/,
  );
  await db.exec("rollback");
  assert.equal(
    (await db.query("select to_regnamespace('single_match') n")).rows[0].n,
    null,
  );
});
