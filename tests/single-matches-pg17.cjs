const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  crypto = require("node:crypto"),
  net = require("node:net"),
  assert = require("node:assert/strict"),
  { execFileSync } = require("node:child_process"),
  { Client } = require("pg");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "bbz-single-local-")),
  data = path.join(temp, "data"),
  pass = crypto.randomBytes(32).toString("hex"),
  pwf = path.join(temp, "init");
const clients = [];
function run(bin, args) {
  return execFileSync(
    "C:/Program Files/PostgreSQL/17/bin/" + bin + ".exe",
    args,
    {
      windowsHide: true,
      env: Object.fromEntries(
        Object.entries(process.env).filter(([k]) => !k.startsWith("PG")),
      ),
      stdio: "ignore",
      timeout: 45000,
    },
  );
}
(async () => {
  let started = false;
  try {
    const s = net.createServer();
    await new Promise((r) => s.listen(0, "127.0.0.1", r));
    const port = s.address().port;
    await new Promise((r) => s.close(r));
    fs.writeFileSync(pwf, pass + "\n", { flag: "wx", mode: 0o600 });
    run("initdb", [
      "-U",
      "postgres",
      "-D",
      data,
      "--no-locale",
      "-E",
      "UTF8",
      "-A",
      "scram-sha-256",
      "--pwfile=" + pwf,
    ]);
    fs.unlinkSync(pwf);
    run("pg_ctl", [
      "-w",
      "-D",
      data,
      "start",
      "-l",
      path.join(temp, "log"),
      "-o",
      "-h 127.0.0.1 -p " + port,
    ]);
    started = true;
    async function connect() {
      const c = new Client({
        host: "127.0.0.1",
        port,
        user: "postgres",
        database: "postgres",
        password: pass,
        ssl: false,
        statement_timeout: 8000,
      });
      await c.connect();
      clients.push(c);
      const {
        rows: [r],
      } = await c.query(
        "select current_setting('data_directory') dir,current_setting('server_version') v",
      );
      assert.equal(fs.realpathSync(r.dir), fs.realpathSync(data));
      assert.match(r.v, /^17\./);
      console.log("Verified local", r.v);
      return c;
    }
    const a = await connect(),
      b = await connect(),
      { fixture, migration } = require("./single-matches-fixture.cjs");
    await a.query(fixture);
    await a.query(migration("20261228120000_single_matches"));
    const login = (c, i) =>
      c.query(
        "reset role;select set_config('test.viewer',md5('" +
          i +
          "')::uuid::text,false);set test.aal='aal2';set role authenticated",
      );
    await login(a, 1);
    let id = null;
    const admin = (c, x, rev, d = {}) =>
      c.query("select single_match_manage($1,$2,$3,$4) v", [x, id, rev, d]);

    const owner = await connect();
    async function blockedBy(waiter, blocker) {
      for (let i = 0; i < 150; i++) {
        const check = await owner.query(
          "select $1=any(pg_blocking_pids($2)) v",
          [blocker.processID, waiter.processID],
        );
        if (check.rows[0].v) return;
        await new Promise((r) => setTimeout(r, 20));
      }
      throw Error("Expected lock wait did not occur");
    }
    const join = (c) => c.query("select single_match_join($1,2)", [id]);
    async function prepare(size, first) {
      id = null;
      await login(a, 1);
      id = (
        await admin(a, "create", 0, {
          title: "Local test",
          creationToken: crypto.randomUUID(),
          starts: new Date(Date.now() + 7200000),
          deadline: new Date(Date.now() + 3600000),
          mode: "Solo",
          map: "Erangel",
          capacity: size,
          budget: size * 200,
          fee: 0,
          rules: "Free",
        })
      ).rows[0].v;
      await admin(a, "publish", 1);
      await login(a, first);
      await login(b, first + 1);
      if (size === 1) {
        await a.query("begin");
        await join(a);
        const pending = assert.rejects(join(b), /full/);
        await blockedBy(b, a);
        await a.query("commit");
        await pending;
      } else {
        await join(a);
        await join(b);
      }
      await login(a, 1);
      await login(b, 2);
      await admin(a, "close", 2);
      await admin(a, "save_room", 3, { code: "room", password: "local" });
      await admin(a, "show", 4);
      if (first === 3) {
        await login(b, 3);
        await owner.query("begin");
        await owner.query(
          "select from single_match.events where id=$1 for update",
          [id],
        );
        const reveal = assert.rejects(
          b.query("select single_match_room($1)", [id]),
          { code: "42501" },
        );
        await blockedBy(b, owner);
        await owner.query(
          "update auth.sessions set not_after=clock_timestamp() where id=md5('3')::uuid;commit",
        );
        await reveal;
        await owner.query("update auth.sessions set not_after=null");
        await login(b, 2);
        console.log("Session expired during room wait: denied");
      }
      await owner.query(
        "update single_match.events set starts=now(),deadline=now() where id=$1",
        [id],
      );
      const results = (
        await owner.query(
          "select s.entry,p.username name from single_match.members s join profiles p on p.id=s.player where event=$1 order by p.username",
          [id],
        )
      ).rows.map((r, i) => ({ ...r, position: i + 1, coins: 200 }));
      await admin(a, "live", 5);
      await admin(a, "complete", 6, { confirmed: true, results });
      return id;
    }
    const pay = (c, position = 1, rev = 7) =>
      admin(c, "pay", rev, { confirmed: true, position });
    await prepare(1, 3);
    await owner.query("insert into wallets(user_id) values (md5('3')::uuid)");
    async function waitThenChange(lock, change, restore) {
      await owner.query("begin");
      await owner.query(lock);
      const denied = assert.rejects(pay(b), /access|eligible/);
      await blockedBy(b, owner);
      await owner.query(change);
      await owner.query("commit");
      await denied;
      await owner.query(restore);
      assert.equal(
        (await owner.query("select count(*)::int n from wallet_transactions"))
          .rows[0].n,
        0,
      );
    }
    const remove = "delete from user_roles where user_id=md5('2')::uuid";
    const restore =
      "insert into user_roles values(md5('2')::uuid,'super_admin')";
    const walletLock = "select from wallets for update";
    await waitThenChange(
      "select from single_match.events for update",
      remove,
      restore,
    );
    await waitThenChange(walletLock, remove, restore);
    await waitThenChange(
      walletLock,
      "update auth.users set banned_until='infinity' where id=md5('2')::uuid",
      "update auth.users set banned_until=null",
    );
    await waitThenChange(
      walletLock,
      "update auth.users set banned_until='infinity' where id=md5('3')::uuid",
      "update auth.users set banned_until=null",
    );
    await waitThenChange(
      walletLock,
      "update user_roles set role='moderator' where user_id=md5('3')::uuid",
      "update user_roles set role='player' where user_id=md5('3')::uuid",
    );
    await owner.query("begin");
    await owner.query(remove);
    await assert.rejects(pay(b), { code: "55P03" });
    await owner.query("rollback");
    console.log(
      "Event and wallet lock waits: admin revocation, actor and recipient suspension, recipient role change, uncommitted role fence passed",
    );
    await a.query("begin");
    await pay(a);
    const dup = assert.rejects(pay(b), /changed/);
    await blockedBy(b, a);
    await a.query("commit");
    await dup;
    await assert.rejects(pay(b, 1, 8), /already paid/);
    console.log("Last slot and duplicate credit races passed");
    await prepare(2, 4);
    await a.query("begin");
    await pay(a);
    const stale = assert.rejects(pay(b, 2), /changed/);
    await blockedBy(b, a);
    await a.query("commit");
    await stale;
    await pay(b, 2, 8);
    assert.equal(
      (
        await owner.query(
          "select sum(coins)::int n from single_match.results where event=$1 and ledger is not null",
          [id],
        )
      ).rows[0].n,
      400,
    );
    console.log(
      "Concurrent winners required fresh revision and stayed within budget",
    );
    const first = await prepare(1, 6);
    await prepare(1, 6);
    await owner.query(
      "insert into wallets(user_id,balance) values(md5('6')::uuid,9007199254740791)",
    );
    await a.query("begin");
    await a.query("select single_match_manage('pay',$1,7,$2)", [
      first,
      { confirmed: true, position: 1 },
    ]);
    const overflow = assert.rejects(pay(b), { code: "22003" });
    await blockedBy(b, a);
    await a.query("commit");
    await overflow;
    assert.equal(
      (
        await owner.query(
          "select balance::text v from wallets where user_id=md5('6')::uuid",
        )
      ).rows[0].v,
      "9007199254740991",
    );
    assert.equal(
      (await owner.query("select count(*)::int n from wallet_transactions"))
        .rows[0].n,
      4,
    );
    console.log(
      "Concurrent matches on one wallet: exact ceiling accepted, next credit rolled back",
    );
    // Both directions use the actual receipt-only approval RPC. Hold the first
    // transaction open to ensure the peer cannot rely on snapshot visibility.
    for (const matchFirst of [true, false]) {
      id = null;
      const suffix = matchFirst ? "101" : "102";
      await login(a, 1);
      id = (
        await admin(a, "create", 0, {
          creationToken: crypto.randomUUID(),
          title: "Local reconciliation",
          map: "Livik",
          mode: "Solo",
          starts: new Date(Date.now() + 7200000),
          deadline: new Date(Date.now() + 3600000),
          capacity: 1,
          budget: 0,
          fee: 125,
          rules: "Local verification",
        })
      ).rows[0].v;
      await admin(a, "publish", 1);
      await login(a, 7);
      await join(a);
      const req = (
        await a.query(
          "select wallet_create_deposit(125,'jazzcash','fixture',null,md5('7')::uuid::text||'/'||$1) v",
          [matchFirst ? "1" : "2"],
        )
      ).rows[0].v;
      const entry = (
        await owner.query(
          "select id from single_match.entries where event=$1",
          [id],
        )
      ).rows[0].id;
      await login(a, 1);
      await login(b, 2);
      const verify = () =>
        admin(a, "confirm", 2, {
          entry,
          provider: "easypaisa",
          verified: true,
          amount: 125,
          evidence: "pay-" + suffix,
        });
      const deposit = () =>
        b.query("select admin_approve_deposit_receipt($1,$2)", [
          req,
          " PaY " + suffix,
        ]);
      const [leader, win, lose] = matchFirst
        ? [a, verify, deposit]
        : [b, deposit, verify];
      await leader.query("begin");
      await win();
      try {
        await assert.rejects(lose(), { code: "55P03" });
      } finally {
        await leader.query("commit");
      }
      await assert.rejects(lose(), { code: "23505" });
      const result = (
        await owner.query(
          `select
        (select confirmed from single_match.entries where id=$1) confirmed,
        (select status from deposit_requests where id=$2) status,
        (select count(*)::int from wallet_transactions where reference='deposit:'||$2::uuid::text) credits,
        (select count(*)::int from audit_logs where target_id=$2 and action='payment.deposit.approved') approvals`,
          [entry, req],
        )
      ).rows[0];
      assert.deepEqual(result, {
        confirmed: matchFirst,
        status: matchFirst ? "pending" : "approved",
        credits: matchFirst ? 0 : 1,
        approvals: matchFirst ? 0 : 1,
      });
    }
    console.log(
      "Concurrent external reference arbitration passed in both orders, loser rolled back",
    );
  } finally {
    for (const c of clients) await c.end();
    if (started || fs.existsSync(path.join(data, "postmaster.pid")))
      run("pg_ctl", ["-D", data, "-w", "stop", "-m", "fast"]);
    if (
      path.dirname(temp) === os.tmpdir() &&
      path.basename(temp).startsWith("bbz-single-local-") &&
      fs.realpathSync(temp) === temp
    )
      fs.rmSync(temp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.log(e.code, e.message.slice(0, 150));
  process.exitCode = 1;
});
