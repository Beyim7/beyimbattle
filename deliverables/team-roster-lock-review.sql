-- Manual migration only. Run as an existing authorized owner/DBA.
-- The restricted writer must use its explicit SELECT/UPDATE policies for
-- FOR UPDATE. row_security=off raises 42501 when RLS applies to the writer.
-- No role, table, grant, policy, ownership or trigger attachment changes.
begin;
set local search_path = pg_catalog;
do $guard$
declare
  writer oid := 'task3_roster_snapshot_writer'::regrole;
  fn oid := 'public.lock_team_for_roster_snapshot()'::regprocedure;
begin
  if not pg_has_role(current_user,writer,'USAGE') then
    raise exception 'Requires existing function-owner authority. No permissions were changed.'
      using errcode = '42501';
  end if;
  if not exists (
    select 1 from pg_proc p join pg_roles r on r.oid=p.proowner
    join pg_trigger t on t.tgfoid=p.oid
    where p.oid=fn and p.prosecdef and p.proowner=writer
      and not (r.rolsuper or r.rolbypassrls or r.rolcanlogin)
      and 'row_security=off'=any(p.proconfig)
      and t.tgrelid='public.team_members'::regclass
      and t.tgname='team_members_roster_snapshot_lock' and t.tgenabled in ('O','A')
      -- BEFORE ROW for INSERT, DELETE and UPDATE, with no WHEN filter.
      and t.tgtype=31 and t.tgqual is null and not t.tgisinternal
      and p.prorettype='trigger'::regtype
  ) or not exists (select 1 from pg_class where oid='public.teams'::regclass
                    and relrowsecurity and not pg_has_role(writer,relowner,'USAGE'))
    or not has_column_privilege(writer,'public.teams','id','SELECT')
    or not has_column_privilege(writer,'public.teams','id','UPDATE')
    or exists (select 1 from pg_policy where polrelid='public.teams'::regclass
               and not polpermissive and polcmd in ('*','r','w'))
    or (select count(distinct polcmd) from pg_policy
        where polrelid='public.teams'::regclass and polpermissive and writer=any(polroles)
          and polcmd in ('r','w') and pg_get_expr(polqual,polrelid)='true') <> 2
  then raise exception 'Unexpected roster lock owner, settings, permissions or policies. Stop for review.';
  end if;
end;
$guard$;
-- Keep FOR UPDATE and the original trigger body. Enforce existing writer policies.
alter function public.lock_team_for_roster_snapshot() set row_security = on;
commit;
