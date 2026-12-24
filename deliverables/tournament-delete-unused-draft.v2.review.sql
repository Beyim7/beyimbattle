-- REVIEW ONLY. Retention interlock, NOT a deployable deletion RPC.
-- No permanent deletion path until immutable creation and lifetime evidence exists.
begin;
set local lock_timeout = '3s';
do $install$
begin
  if current_user <> 'postgres' or session_user <> 'postgres'
     or exists (select from pg_catalog.pg_proc
                where pronamespace='public'::regnamespace and proname='admin_delete_unused_draft')
  then raise exception 'Unexpected executor or existing routine'; end if;
end $install$;

create function public.admin_delete_unused_draft(p_id uuid,p_title text,p_updated_at timestamptz)
returns uuid language plpgsql security definer set search_path='' set row_security=on
as $guard$
declare
  t public.tournaments%rowtype;
  dep regclass;
begin
  if current_user <> 'postgres' or auth.uid() is null
     or (auth.jwt()->>'aal') is distinct from 'aal2'
     or not exists (
       select from pg_catalog.pg_proc p
       where p.oid='public.current_user_is_admin()'::regprocedure
         and p.proowner='postgres'::regrole and p.prosecdef
         and p.prorettype='boolean'::regtype and not p.proretset
         and p.prolang=(select oid from pg_catalog.pg_language where lanname='sql')
         and p.provolatile='s'
         and p.proconfig=array['search_path=""','row_security=off']
         and md5(p.prosrc)='f8b8c6c5ff9a817d0747dcf9d960e60c'
         and has_function_privilege(current_user,p.oid,'EXECUTE')
         and has_function_privilege('authenticated',p.oid,'EXECUTE')
         and not has_function_privilege('anon',p.oid,'EXECUTE'))
  then raise exception 'Authorization unavailable' using errcode='42501'; end if;
  if public.current_user_is_admin() is not true then
    raise exception 'MFA administrator required' using errcode='42501';
  end if;
  if current_setting('transaction_isolation') <> 'read committed'
     or current_setting('session_replication_role') <> 'origin'
  then raise exception 'Unexpected session'; end if;

  -- Require existing full owner visibility. Never change a table policy or role.
  foreach dep in array array[
    'public.tournaments'::regclass, 'public.tournament_registrations'::regclass,
    'public.tournament_registration_roster_snapshots'::regclass,
    'public.matches'::regclass, 'public.leaderboard_entries'::regclass,
    'public.tournament_manual_coin_credits'::regclass,
    'public.wallet_transactions'::regclass, 'public.audit_logs'::regclass
  ] loop
    if not exists (select from pg_catalog.pg_class c where c.oid=dep
       and c.relkind='r' and c.relowner='postgres'::regrole
       and c.relrowsecurity and not c.relforcerowsecurity
       and not row_security_active(c.oid)
       and has_table_privilege(current_user,c.oid,'SELECT'))
    then raise exception 'Incomplete dependency visibility'; end if;
  end loop;
  if not has_table_privilege(current_user,'public.tournaments','UPDATE')
     or p_id is null or p_title is null or p_updated_at is null
  then raise exception 'Missing lock privilege or confirmation'; end if;
  select * into strict t from public.tournaments where id=p_id for update;
  if t.status is distinct from 'draft' or t.registration_status is distinct from 'closed'
     or t.registered_slots is distinct from 0 or t.title is distinct from p_title
     or t.updated_at is distinct from p_updated_at
  then raise exception 'Draft changed' using errcode='40001'; end if;

  -- Exact incoming FK multiset, including RESTRICT and unexpected NO ACTION keys.
  if exists (
    with expected(child,action) as (values
      ('public.tournament_registrations'::regclass,'c'),
      ('public.matches'::regclass,'c'),
      ('public.leaderboard_entries'::regclass,'c'),
      ('public.tournament_registration_roster_snapshots'::regclass,'r'),
      ('public.tournament_manual_coin_credits'::regclass,'r')),
    actual as (
      select k.conrelid::regclass child,k.confdeltype::text action,
        k.convalidated and not k.condeferrable and not k.condeferred
        and k.conkey=array[a.attnum] and k.confkey=array[b.attnum] as valid
      from pg_catalog.pg_constraint k
      left join pg_catalog.pg_attribute a on a.attrelid=k.conrelid
        and a.attname='tournament_id' and not a.attisdropped
      left join pg_catalog.pg_attribute b on b.attrelid=k.confrelid
        and b.attname='id' and not b.attisdropped
      where k.contype='f' and k.confrelid='public.tournaments'::regclass)
    (select * from actual except all select *,true from expected)
    union all
    (select *,true from expected except all select * from actual)
  ) then raise exception 'Unexpected foreign key graph'; end if;

  -- Reject every registration irrespective of status or paid amount. Entry,
  -- refund and cancel-refund references use registration IDs. Reject every
  -- manual credit irrespective of wallet_transaction_id or settlement status.
  if exists(select from public.tournament_registrations where tournament_id=p_id)
     or exists(select from public.tournament_registration_roster_snapshots where tournament_id=p_id)
     or exists(select from public.matches where tournament_id=p_id)
     or exists(select from public.leaderboard_entries where tournament_id=p_id)
     or exists(select from public.tournament_manual_coin_credits where tournament_id=p_id)
     or exists(select from public.wallet_transactions w
               where starts_with(w.reference,'prize:'||p_id::text||':'))
     or exists(select from public.audit_logs where target_id=p_id
               and (target_type is distinct from 'tournament'
                    or action not in ('tournament.created','tournament.edited')))
  then raise exception 'Linked history' using errcode='23503'; end if;

  -- Absence of links cannot prove original state, audit completeness, or
  -- absence of orphaned ledger entries. Parent locks do not fence independent
  -- ledger or audit writers. No confirmation, metadata or role overrides this.
  raise exception 'Unproven lifetime history. Retain draft or cancel.' using errcode='55000';
end $guard$;
revoke all on function public.admin_delete_unused_draft(uuid,text,timestamptz)
  from public,anon,authenticated,service_role;
grant execute on function public.admin_delete_unused_draft(uuid,text,timestamptz) to authenticated;
do $verify$
declare f oid := 'public.admin_delete_unused_draft(uuid,text,timestamptz)'::regprocedure;
begin
  if not exists (select from pg_catalog.pg_proc p where p.oid=f
       and p.proowner='postgres'::regrole and p.prosecdef
       and p.proconfig=array['search_path=""','row_security=on']
       and not exists (select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
          where a.grantee not in (p.proowner,'authenticated'::regrole)
             or (a.grantee<>p.proowner and a.is_grantable)))
     or not has_function_privilege('authenticated',f,'EXECUTE')
     or has_function_privilege('anon',f,'EXECUTE')
     or has_function_privilege('service_role',f,'EXECUTE')
     or exists(select from pg_catalog.pg_roles r where not r.rolsuper
          and r.rolname not in ('postgres','authenticated')
          and has_function_privilege(r.oid,f,'EXECUTE'))
  then raise exception 'Unexpected owner or effective execution rights'; end if;
end $verify$;
rollback;
