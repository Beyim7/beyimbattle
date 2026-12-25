const { readFileSync } = require("node:fs");
const { PGlite } = require("@electric-sql/pglite");
const migration = readFileSync("supabase/migrations/20261225160000_admin_inbox.sql", "utf8");
// Use the project's captured MFA helper unchanged. Only JWT and user identity are local fixtures.
const adminHelper = readFileSync("tests/room-baseline.sql","utf8")
  .match(/CREATE OR REPLACE FUNCTION public\.current_user_is_admin\(\)[\s\S]*?\$function\$;/i)[0];
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");

async function fixture(beforeInstall="") {
  const db = new PGlite();
  const run = sql => db.exec(sql);
  await run(`
    create role authenticated; create role anon; create schema auth;
    create publication supabase_realtime;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${id(1)}'),('${id(2)}'),('${id(3)}'),('${id(4)}');
    create table user_roles(user_id uuid, role text);
    insert into user_roles values ('${id(1)}','admin'),('${id(2)}','super_admin'),('${id(4)}','moderator');
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    create function auth.jwt() returns jsonb language sql as $$
      select jsonb_build_object('aal',current_setting('test.aal',true))
    $$;
    ${adminHelper}
    revoke all on function current_user_is_admin() from public, anon;
    grant execute on function current_user_is_admin() to authenticated;
    create table profiles(id uuid primary key);
    create table teams(id uuid primary key);
    create table contact_messages(id uuid primary key,status text,created_at timestamptz default now(),message text);
    create table support_tickets(like contact_messages including all);
    create table deposit_requests(like contact_messages including all);
    create table withdrawal_requests(like contact_messages including all);
    create table tournament_registrations(id uuid primary key,registration_status text,registered_at timestamptz default now());
    create table tournaments(id uuid primary key,status text,prize_pool numeric,created_at timestamptz default now(),updated_at timestamptz);
    create table matches(id uuid primary key,status text);
    create table match_results(match_id uuid,is_verified boolean,created_at timestamptz default now());
    create table wallet_transactions(id uuid primary key,status text,transaction_type text,reference text,amount numeric,created_at timestamptz default now());
    create table audit_logs(id uuid primary key,action text,target_id uuid);
    create table admin_mfa_audit_events(id uuid primary key);
    insert into support_tickets values ('${id(8)}','open'),('${id(9)}','closed');
  `);
  if (beforeInstall) await run(beforeInstall);
  await run(migration);
  return db;
}
module.exports = { fixture, id };
