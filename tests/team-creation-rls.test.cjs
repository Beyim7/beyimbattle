// Isolated PostgreSQL only. With @electric-sql/pglite@0.3.14 on NODE_PATH:
// node --test tests/team-creation-rls.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { functions, triggers } = require("./team-lock-fixture.json");
const migration = fs.readFileSync(path.join(__dirname, "../deliverables/team-roster-lock-review.sql"), "utf8");
const routine = (name) => functions.find((f) => f.routine === name).definition;
const trigger = (name) => triggers.find((t) => t.pg_get_triggerdef.startsWith("CREATE TRIGGER " + name + " ")).pg_get_triggerdef;

test("team creation locks the parent using existing writer policies", async (t) => {
  try {
    require.resolve("@electric-sql/pglite");
  } catch (error) {
    if (error.code !== "MODULE_NOT_FOUND") throw error;
    return t.skip("Provide @electric-sql/pglite@0.3.14 via NODE_PATH for isolated PostgreSQL");
  }
  const { PGlite } = require("@electric-sql/pglite");
  const db = new PGlite("memory://");
  t.after(() => db.close());
  const uid = "00000000-0000-4000-8000-000000000001";
  const create = "select public.create_team('Test Team') as id";
  // Minimal tables, simulated auth.uid() and the observed leader insert.
  // The two functions under test and both trigger attachments are from the export.
  await db.exec(`
    create role authenticated;
    create role anon;
    create role task3_roster_snapshot_writer nologin noinherit nobypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    create table teams(id uuid primary key default gen_random_uuid(), name text,
      description text, logo_url text, leader_id uuid not null);
    create table team_members(team_id uuid references teams, user_id uuid,
      member_role text, unique(team_id,user_id));
    create table audit_logs(actor_id uuid, action text, target_type text, target_id uuid, metadata jsonb);
    alter table teams enable row level security;
    alter table team_members enable row level security;
    grant select(id,leader_id), update(id) on teams to task3_roster_snapshot_writer;
    create policy writer_read on teams for select to task3_roster_snapshot_writer using(true);
    create policy writer_lock on teams for update to task3_roster_snapshot_writer using(true) with check(true);
    create function add_team_leader_as_member() returns trigger language plpgsql as $$
    begin
      insert into public.team_members(team_id,user_id,member_role) values(new.id,new.leader_id,'leader');
      return new;
    end $$;
    ${routine("create_team(text,text,text)")};
    revoke all on function public.create_team(text,text,text) from public;
    grant execute on function public.create_team(text,text,text) to authenticated;
    ${routine("lock_team_for_roster_snapshot()")};
    revoke all on function public.lock_team_for_roster_snapshot() from public;
    alter function public.lock_team_for_roster_snapshot() owner to task3_roster_snapshot_writer;
    ${trigger("teams_add_leader_membership")};
    ${trigger("team_members_roster_snapshot_lock")};
    set test.uid = '${uid}';
    set role authenticated;
  `);
  await assert.rejects(db.query(create), (e) =>
    e.code === "42501" && /query would be affected by row-level security policy for table "teams"/.test(e.message)
    && e.where.includes("lock_team_for_roster_snapshot"));
  await db.exec("reset role");
  assert.equal((await db.query("select * from teams")).rows.length, 0);
  const boundary = async () => (await db.query(`
    select proowner::regrole::text,prosecdef,proacl::text,prosrc,relrowsecurity,
      (select jsonb_agg(to_jsonb(p) order by policyname) from pg_policies p where tablename='teams') policies
    from pg_proc cross join pg_class
    where pg_proc.oid='public.lock_team_for_roster_snapshot()'::regprocedure
      and pg_class.oid='public.teams'::regclass
  `)).rows;
  const before = await boundary();
  await db.exec("set role authenticated");
  await assert.rejects(db.exec(migration), /Requires existing function-owner authority/);
  await db.exec("rollback; reset role");
  // Simulate policy drift inside the disposable database. A filtered-out
  // parent row would silently skip the lock, so the migration must abort.
  await db.exec("begin; alter policy writer_lock on teams using (false)");
  await assert.rejects(db.exec(migration.replace(/^begin;$/m, "")), /Unexpected roster lock/);
  await db.exec("rollback");
  await db.exec(migration);
  assert.deepEqual(await boundary(), before);
  const config = await db.query(`
    select proconfig from pg_proc
    where oid='public.lock_team_for_roster_snapshot()'::regprocedure
  `);
  assert.deepEqual(config.rows[0].proconfig.sort(), ['row_security=on', 'search_path=""']);
  await db.exec("set role anon");
  await assert.rejects(db.query(create), { code: "42501" });
  await db.exec("reset role; set role authenticated");
  await assert.rejects(db.query("insert into teams(name) values ('direct')"), { code: "42501" });
  const { id } = (await db.query(create)).rows[0];
  await db.exec("reset role");
  const rows = (await db.query(`
    select t.id,t.leader_id,m.user_id,m.member_role,a.actor_id
    from teams t join team_members m on m.team_id=t.id
    join audit_logs a on a.target_id=t.id and a.action='team.created'
  `)).rows;
  assert.deepEqual(rows, [{ id, leader_id: uid, user_id: uid, member_role: "leader", actor_id: uid }]);
});
