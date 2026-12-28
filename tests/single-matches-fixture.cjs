const fs = require("node:fs");
const originalStats = fs
  .readFileSync(
    "supabase/migrations/20261210124000_m5_platform_settings_and_support.sql",
    "utf8",
  )
  .match(
    /create or replace function public\.admin_get_dashboard_stats\(\)[\s\S]*?\$\$;/i,
  )[0];
const fixture = `
create role anon;create role authenticated;create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select current_setting('test.viewer')::uuid $$;
create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('exp',floor(extract(epoch from now()))+3600,'session_id',auth.uid(),'aal',current_setting('test.aal')) $$;
create table auth.users(id uuid primary key, is_anonymous boolean default false,deleted_at timestamptz,banned_until timestamptz);
create table auth.sessions(id uuid,user_id uuid,not_after timestamptz);
create table user_roles(user_id uuid,role text);
create function current_user_is_admin() returns boolean language sql security definer as $$
select auth.jwt()->>'aal'='aal2' and exists(select from public.user_roles where user_id=auth.uid() and role in ('admin','super_admin')) $$;
create table profiles(id uuid primary key,username text,profile_complete boolean default true,pubg_uid text);
create view public_profiles as select id,username from profiles;
insert into profiles(id,username,pubg_uid) select md5(i::text)::uuid,'p'||i,i::text from generate_series(1,8)i;
insert into auth.users(id) select id from profiles;
insert into auth.sessions select id,id from profiles;
insert into user_roles select id,case username when 'p1' then 'admin' when 'p2' then 'super_admin' when 'p8' then 'moderator' else 'player' end from profiles;
create table teams(id uuid primary key,leader_id uuid,name text);
create table team_members(team_id uuid,user_id uuid);
insert into teams select md5('duo')::uuid,md5('3')::uuid,'Duo A' union all select md5('squad')::uuid,md5('3')::uuid,'Squad A';
insert into team_members select md5('duo')::uuid,md5(i::text)::uuid from generate_series(3,4)i;
insert into team_members select md5('squad')::uuid,md5(i::text)::uuid from generate_series(3,6)i;
create table notifications(user_id uuid,title text,message text,notification_type text);
create table audit_logs(actor_id uuid,action text,target_type text,target_id uuid,metadata jsonb);
create table wallets(id uuid primary key default gen_random_uuid(),user_id uuid unique,balance bigint default 0,reserved_balance bigint default 0,updated_at timestamptz);
create table wallet_transactions(id uuid primary key default gen_random_uuid(),wallet_id uuid,user_id uuid,transaction_type text,amount bigint,balance_before bigint,balance_after bigint,status text,reference text unique,description text,processed_at timestamptz,processed_by uuid);
create table tournaments(id uuid,status text,season text);
create schema player_push;
create function player_push.role_fence() returns trigger language plpgsql as $$
begin
 if tg_op<>'INSERT' then perform pg_advisory_xact_lock_shared(hashtextextended('player_push.role:'||old.user_id::text,0)); end if;
 if tg_op<>'DELETE' then perform pg_advisory_xact_lock_shared(hashtextextended('player_push.role:'||new.user_id::text,0)); end if;
 return null;
end $$;
create trigger player_push_role_fence after insert or update or delete on user_roles for each row execute function player_push.role_fence();
alter table user_roles enable always trigger player_push_role_fence;
create schema storage;
create table storage.objects(bucket_id text,name text);
insert into storage.objects select 'payment-receipts',md5('7')::uuid::text||'/'||i from generate_series(1,6)i;
create table payment_settings(id boolean,deposits_enabled boolean,easypaisa_account text,easypaisa_title text,
 jazzcash_account text,jazzcash_title text,min_deposit bigint,max_deposit bigint);
insert into payment_settings values(true,true,'test','test','test','test',1,500);
create table deposit_requests(id uuid primary key default gen_random_uuid(),user_id uuid,amount bigint,
 payment_method text,sender_account_reference text,transaction_reference text not null,receipt_path text,
 status text default 'pending',reviewed_by uuid,admin_note text,reviewed_at timestamptz,
 unique(user_id,receipt_path),unique(payment_method,transaction_reference));
alter table deposit_requests enable row level security;
create function wallet_create_deposit(p_amount bigint,p_method text,p_sender_reference text,p_transaction_reference text,p_receipt_path text)
 returns uuid language sql as $$ select null::uuid $$;
create function admin_review_deposit(p_id uuid,p_approve boolean,p_note text default null)
 returns void language plpgsql as $$ begin return; end $$;
${fs.readFileSync("supabase/migrations/20261228090000_receipt_only_deposits.sql", "utf8")}
create table withdrawal_requests(status text);
${originalStats}
create table tournament_manual_coin_credits(wallet_transaction_id uuid);
`;
const migration = (file) =>
  fs.readFileSync("supabase/migrations/" + file + ".sql", "utf8");
module.exports = { fixture, migration };
