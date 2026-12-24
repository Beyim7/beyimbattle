-- Local candidate, PostgreSQL 17. Requires the activated M05 definitions.
-- Install the companion Cron job before enabling admin scheduling.
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog;
lock table public.matches, public.match_credentials, public.notifications in share row exclusive mode;
do $guard$
begin
 if current_user <> 'postgres' or not exists(select from pg_roles where rolname=current_user and rolbypassrls)
 or exists(select from public.match_credentials)
 or (select count(*) from pg_class where oid in ('public.match_credentials'::regclass,
    'public.matches'::regclass,'public.notifications'::regclass) and relrowsecurity) <> 3
 or exists(select from pg_policy where polrelid='public.match_credentials'::regclass)
 or exists(select from pg_proc where pronamespace='public'::regnamespace and proname in
    ('room_recipients','dispatch_room_events','admin_manage_room','guard_room_schedule'))
 -- One exact overload per baseline routine. Include argument names, defaults,
 -- result columns, settings, ACLs and inherited execution rights.
 or exists (
  select 1 from (values
   ('admin_save_match','p_match_id uuid, p_tournament_id uuid, p_match_number integer, p_title text, p_map_name text, p_scheduled_at timestamp with time zone, p_credentials_release_at timestamp with time zone, p_status text DEFAULT ''scheduled''::text','uuid',
    'plpgsql','v','off','03f9e3335143140dc4612a4e71d55330','{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}'),
   ('admin_set_match_credentials','p_match_id uuid, p_room_id text, p_room_password text, p_notify boolean DEFAULT false','void',
    'plpgsql','v','off','aa71b38ea01745e56097a1fd0de172c1','{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}'),
   ('current_user_is_admin','','boolean',
    'sql','s','off','f8b8c6c5ff9a817d0747dcf9d960e60c','{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}'),
   ('get_match_room_credentials','p_match_id uuid','TABLE(match_id uuid, room_id text, room_password text, released boolean, release_at timestamp with time zone)',
    'plpgsql','s','on','7f511072612def853e3519a4e66f9794','{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}'),
   ('my_room_tournaments','','TABLE(tournament_id uuid)',
    'sql','s','on','f8737e448f9e4c7dfa39a81067e5e21c','{postgres=X/postgres,authenticated=X/postgres}')
  ) e(fn,args,result_type,lang,vol,rsec,body_hash,acl)
  left join pg_proc p on p.pronamespace='public'::regnamespace and p.proname=e.fn
  left join pg_language l on l.oid=p.prolang
  where p.oid is null or p.prokind<>'f' or p.proowner<>'postgres'::regrole or not p.prosecdef
   or pg_get_function_arguments(p.oid) is distinct from e.args
   or pg_get_function_result(p.oid) is distinct from e.result_type
   or l.lanname<>e.lang or p.provolatile::text<>e.vol
   or p.proconfig is distinct from array['search_path=""','row_security='||e.rsec]
   or md5(p.prosrc)<>e.body_hash or p.proacl::text is distinct from e.acl
   or has_function_privilege('anon',p.oid,'execute')
   or not has_function_privilege('authenticated',p.oid,'execute')
   or has_function_privilege('service_role',p.oid,'execute')<>(e.fn<>'my_room_tournaments')
 )
 then raise exception 'Room baseline changed. Stop and review existing credentials, functions and RLS.'; end if;
end $guard$;

do $security$
begin
 if (select count(*) from pg_policy where polrelid in ('public.matches'::regclass,'public.notifications'::regclass))<>3
 or not exists(select from pg_policies where schemaname='public' and tablename='matches'
  and policyname='matches_public_read' and cmd='SELECT' and permissive='PERMISSIVE'
  and roles=array['anon','authenticated']::name[] and with_check is null
  and regexp_replace(qual,'[[:space:]]','','g')=
  '(EXISTS(SELECT1FROMpublic.tournamentstWHERE((t.id=matches.tournament_id)AND((t.status<>''draft''::text)OR(SELECTpublic.current_user_is_admin()AScurrent_user_is_admin)))))')
 or (select count(*) from pg_policies where schemaname='public' and tablename='notifications'
  and roles=array['authenticated']::name[] and permissive='PERMISSIVE'
  and qual='(user_id = ( SELECT auth.uid() AS uid))'
  and ((policyname='notifications_select_own' and cmd='SELECT' and with_check is null)
    or (policyname='notifications_mark_own_read' and cmd='UPDATE' and with_check=qual)))<>2
 then raise exception 'Unexpected room read or write policy'; end if;
 if exists(select from pg_roles r where rolname in ('anon','authenticated') and
   (rolsuper or rolbypassrls or pg_has_role(r.oid,'postgres','USAGE')
    or not has_table_privilege(r.oid,'public.matches','SELECT')
    -- Existing anon/authenticated SELECT, INSERT, UPDATE, DELETE, TRIGGER and
    -- REFERENCES are tolerated, not granted here. RLS restricts row writes;
    -- TRIGGER is separate DDL authority and needs independent privilege review.
    or has_table_privilege(r.oid,'public.matches','TRUNCATE')
    or has_table_privilege(r.oid,'public.matches','MAINTAIN')
    or has_table_privilege(r.oid,'public.notifications','DELETE,TRUNCATE,TRIGGER,MAINTAIN')
    or has_any_column_privilege(r.oid,'public.notifications','INSERT')
    or has_table_privilege(r.oid,'public.notifications','SELECT')<>(rolname='authenticated')
    or exists(select from pg_attribute a where attrelid='public.notifications'::regclass and attnum>0 and not attisdropped
      and (has_column_privilege(r.oid,a.attrelid,a.attnum,'UPDATE')<>(r.rolname='authenticated' and attname='is_read')
       or has_column_privilege(r.oid,a.attrelid,a.attnum,'SELECT')<>(r.rolname='authenticated')))))
 or exists(select from pg_class where oid in ('public.matches'::regclass,'public.match_credentials'::regclass,'public.notifications'::regclass)
   and (relowner<>'postgres'::regrole or relforcerowsecurity or relkind<>'r' or relreplident<>'d'))
 then raise exception 'Unexpected room ownership or client privileges'; end if;
 if not exists(select from pg_trigger t join pg_proc p on p.oid=t.tgfoid
   where tgrelid='public.tournament_registrations'::regclass and tgname='zz_m05_validate_capture'
   and tgenabled='O' and tgtype=21 and not tgisinternal
   and pg_get_triggerdef(t.oid)='CREATE TRIGGER zz_m05_validate_capture AFTER INSERT OR UPDATE OF registration_status, registered_at, tournament_id, team_id, user_id, reserved_slots ON public.tournament_registrations FOR EACH ROW EXECUTE FUNCTION public.m05_validate_capture()'
   and p.oid='public.m05_validate_capture()'::regprocedure and p.proowner='postgres'::regrole
   and p.prosecdef and p.proconfig=array['search_path=""','row_security=on'] and p.proacl::text='{postgres=X/postgres}'
   and md5(p.prosrc)='6a29c5b8a8277e34b53c3c0ddc7b0d29')
 then raise exception 'Unexpected M05 validator or trigger'; end if;
 if (select count(*) from pg_trigger where tgrelid in ('public.matches'::regclass,'public.match_credentials'::regclass,'public.notifications'::regclass) and not tgisinternal)<>1
 or not exists(select from pg_trigger where tgrelid='public.matches'::regclass and tgenabled='O'
    and pg_get_triggerdef(oid)='CREATE TRIGGER matches_set_updated_at BEFORE UPDATE ON public.matches FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()')
 or exists(select from (values
   ('matches','PRIMARY KEY (id)'),('matches','UNIQUE (tournament_id, match_number)'),
   ('matches','FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE'),
   ('match_credentials','PRIMARY KEY (match_id)'),
   ('match_credentials','FOREIGN KEY (match_id) REFERENCES public.matches(id) ON DELETE CASCADE'),
   ('match_credentials','FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL'),
   ('notifications','PRIMARY KEY (id)'),('notifications','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE')
 ) e(rel,def) where not exists(select from pg_constraint c where conrelid=('public.'||e.rel)::regclass
   and convalidated and not condeferrable and pg_get_constraintdef(c.oid)=e.def))
 then raise exception 'Unexpected room trigger or constraint'; end if;
 -- The shared publication also publishes deletes. Keep private alerts on authenticated polling.
 if not exists(select from pg_publication where pubname='supabase_realtime' and pubowner='postgres'::regrole
   and not puballtables and pubinsert and pubupdate and pubdelete and pubtruncate)
 or exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public'
   and tablename in ('matches','notifications','match_credentials'))
 then raise exception 'Unexpected room publication baseline'; end if;
end $security$;

alter table public.matches
 add column room_version uuid not null default gen_random_uuid(),
 add column reminder_enabled boolean not null default false,
 add column room_retry_after timestamptz,
 add column reminded_for timestamptz;
alter table public.match_credentials
 add column publication text not null default 'draft' check(publication in ('draft','enabled','revoked')),
 add column event_id uuid not null default gen_random_uuid(),
 add column notified boolean not null default false,
 add column is_update boolean not null default false;
alter table public.notifications add column room_match_id uuid,
 add column room_event text;
create unique index notifications_one_room_event on public.notifications(user_id,room_event)
 where room_event is not null;
create index room_due on public.match_credentials(match_id) where publication='enabled' and not notified;
create index reminders_due on public.matches(scheduled_at) where reminder_enabled;
-- No client needs direct access, including through table grants.
revoke all on public.match_credentials from public,anon,authenticated;

-- Internal inverse of M05. Only the latest complete attempt can contribute recipients.
create function public.room_recipients(tid uuid) returns table(player uuid)
language sql stable security definer set search_path='' set row_security=on as $audience$
 with active as (
   select r.*,t.tournament_type from public.tournament_registrations r
   join public.tournaments t on t.id=r.tournament_id
   where t.id=tid and t.status not in ('draft','cancelled') and r.registration_status='confirmed'
 )
 select r.user_id from active r where r.tournament_type='solo' and r.team_id is null
 and r.reserved_slots=1 and r.registered_at is not null
 and not exists(select from public.tournament_registration_roster_snapshots x where x.registration_id=r.id)
 union
 select unnest(array_agg(sm.user_id)) from active r
 join lateral (select * from public.tournament_registration_roster_snapshots x
    where x.registration_id=r.id order by attempt_number desc limit 1) s on true
 join public.tournament_registration_roster_snapshot_members sm on sm.snapshot_id=s.id
 where s.captured_at>=r.registered_at and s.tournament_id=r.tournament_id
 and s.team_id is not distinct from r.team_id and s.captain_user_id=r.user_id
 and (r.team_id is null)=(r.tournament_type='solo')
 and r.reserved_slots=case r.tournament_type when 'solo' then 1 when 'duo' then 2 when 'squad' then 4 end
 group by r.id,r.reserved_slots,s.id
 having count(*)=r.reserved_slots and count(distinct sm.user_id)=r.reserved_slots and bool_or(sm.user_id=r.user_id)
$audience$;
revoke all on function public.room_recipients(uuid) from public,anon,authenticated,service_role;

-- Retain the M05 authorization checks and exact getter signature.
CREATE OR REPLACE FUNCTION public.get_match_room_credentials(p_match_id uuid)
 RETURNS TABLE(match_id uuid, room_id text, room_password text, released boolean, release_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'on'
AS $function$
declare
  uid uuid := auth.uid();
  v_m public.matches%rowtype;
  v_c public.match_credentials%rowtype;
  v_is_admin boolean := public.current_user_is_admin();
  v_is_participant boolean := false;
begin
  if uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into v_m from public.matches where id = p_match_id;
  if not found then
    raise exception 'Match not found.' using errcode = 'P0002';
  end if;

  if v_m.status IS NULL OR v_m.status='cancelled' OR v_m.credentials_release_at IS NULL
     OR NOT EXISTS (SELECT FROM public.tournaments t WHERE t.id=v_m.tournament_id AND t.status <> 'cancelled') then
    raise exception 'Match unavailable' using errcode='42501';
  end if;

  if v_is_admin IS NOT TRUE then
    SELECT EXISTS (SELECT FROM public.my_room_tournaments() e
                   WHERE e.tournament_id=v_m.tournament_id) INTO v_is_participant;

    if not v_is_participant then
      raise exception 'Only confirmed participants can view room credentials.' using errcode = '42501';
    end if;

    if now() < v_m.credentials_release_at then
      return query select p_match_id, null::text, null::text, false, v_m.credentials_release_at;
      return;
    end if;
  end if;

  select * into v_c from public.match_credentials where match_credentials.match_id = p_match_id;
  if not found or (v_is_admin is not true and v_c.publication <> 'enabled') then
    return query select p_match_id, null::text, null::text, false, v_m.credentials_release_at;
    return;
  end if;

  return query select p_match_id, v_c.room_id, v_c.room_password, true, v_m.credentials_release_at;
end;
$function$;

-- Only the management RPC rotates room_version. Ordinary match edits must not
-- accidentally release a scheduled room or move a credential to another tournament.
create function public.guard_room_schedule() returns trigger language plpgsql security definer
set search_path='' set row_security=on as $guard$
begin
 if exists(select from public.match_credentials where match_id=old.id) and
   (new.tournament_id is distinct from old.tournament_id or
    (new.credentials_release_at is distinct from old.credentials_release_at and new.room_version=old.room_version))
 then raise exception 'Use Room Management to change publication time.' using errcode='23514'; end if;
 if new.scheduled_at is distinct from old.scheduled_at
    and new.credentials_release_at > new.scheduled_at
    and exists(select from public.match_credentials where match_id=old.id and publication='enabled')
 then raise exception 'Reschedule or withdraw the room release before changing match start.' using errcode='23514'; end if;
 return new;
end $guard$;
revoke all on function public.guard_room_schedule() from public,anon,authenticated,service_role;
create trigger guard_room_schedule before update of scheduled_at,tournament_id,credentials_release_at on public.matches
 for each row execute function public.guard_room_schedule();

-- Scheduled access is computed by the getter even if the worker is temporarily down.
-- Lock in match order. Retry markers and notifications commit atomically.
create function public.dispatch_room_events(only_match uuid default null) returns void
language plpgsql security definer set search_path='' set row_security=on as $worker$
declare m public.matches%rowtype; c public.match_credentials%rowtype;
 failed boolean; processed integer:=0;
begin
 for m in select x.* from public.matches x join public.tournaments t on t.id=x.tournament_id
  where (only_match is null or x.id=only_match) and x.status in ('scheduled','live')
   and t.status not in ('draft','cancelled','completed')
   and (x.room_retry_after is null or x.room_retry_after<=now())
   and ((x.credentials_release_at<=now() and exists(select from public.match_credentials y
      where y.match_id=x.id and y.publication='enabled' and not y.notified))
     or (x.reminder_enabled and x.scheduled_at>now() and x.scheduled_at<=now()+interval '15 minutes'
       and x.reminded_for is distinct from x.scheduled_at))
  order by coalesce(x.room_retry_after,least(x.credentials_release_at,x.scheduled_at)),x.id for update of x skip locked
 loop
  failed:=false;
  begin
   perform 1 from public.tournaments where id=m.tournament_id and status not in ('draft','cancelled','completed') for share;
   if not found then continue; end if;
   select * into c from public.match_credentials where match_id=m.id and publication='enabled' and not notified for update;
   if found and m.credentials_release_at<=now() then
    begin
     insert into public.notifications(user_id,title,message,notification_type,room_match_id,room_event)
       select player,case when c.is_update then 'Room Details Updated!' else 'Room Details Available!' end,
         case when c.is_update then 'Your room details have changed. Check Player Hub for the latest details.'
           else 'Your tournament room is now open. Room ID and Password are ready.' end,
         'match.credentials',m.id,'room:'||c.event_id::text from public.room_recipients(m.tournament_id)
       on conflict (user_id,room_event) where room_event is not null do nothing;
     update public.match_credentials set notified=true where match_id=m.id;
    exception when others then
     failed:=true;
     raise warning 'room publication failed match=% sqlstate=%',m.id,sqlstate;
    end;
   end if;
   if m.reminder_enabled and m.scheduled_at>now() and m.scheduled_at<=now()+interval '15 minutes'
      and m.reminded_for is distinct from m.scheduled_at then
    begin
     insert into public.notifications(user_id,title,message,notification_type,room_match_id,room_event)
       select player,'Match starts soon','Your match starts at '||to_char(m.scheduled_at at time zone 'Asia/Karachi','HH24:MI')||' PKT. Check Player Hub.',
        'match.reminder',m.id,'reminder:'||m.id::text||':'||extract(epoch from m.scheduled_at)::text
       from public.room_recipients(m.tournament_id)
       on conflict (user_id,room_event) where room_event is not null do nothing;
     update public.matches set reminded_for=m.scheduled_at where id=m.id;
    exception when others then
     failed:=true;
     raise warning 'room reminder failed match=% sqlstate=%',m.id,sqlstate;
    end;
   end if;
  exception when others then
   failed:=true;
   raise warning 'room dispatch failed match=% sqlstate=%',m.id,sqlstate;
  end;
  -- Rate-limit persistent failures. Keep undelivered markers retryable.
  if failed or m.room_retry_after is not null then
   begin
    update public.matches set room_retry_after=case when failed then clock_timestamp()+interval '30 seconds' end
      where id=m.id;
   exception when others then
    raise warning 'room retry scheduling failed match=% sqlstate=%',m.id,sqlstate;
    -- A failed backoff cannot consume the batch budget. Advance this cursor.
    continue;
   end;
  end if;
  processed:=processed+1;
  exit when processed>=100;
 end loop;
end $worker$;
revoke all on function public.dispatch_room_events(uuid) from public,anon,authenticated,service_role;

create function public.admin_manage_room(p_match_id uuid, p_action text, p_version uuid default null,
 p_room_id text default null, p_password text default null, p_release timestamptz default null,
 p_reminder boolean default null)
returns table(version uuid, state text, release_at timestamptz, reminder boolean, room_id text, room_password text)
language plpgsql security definer set search_path='' set row_security=on as $manage$
declare
 m public.matches%rowtype; c public.match_credentials%rowtype;
 old_live boolean; changed boolean; target timestamptz; parent_status text;
begin
 if auth.uid() is null or public.current_user_is_admin() is not true then
  raise exception 'MFA administrator required' using errcode='42501'; end if;
 if p_action is null or p_action not in ('inspect','draft','publish','schedule','revoke','reminder') then
  raise exception 'Invalid room action' using errcode='22023'; end if;
 select * into strict m from public.matches where id=p_match_id for update;
 select status into strict parent_status from public.tournaments where id=m.tournament_id for share;
 select * into c from public.match_credentials where match_id=m.id;
 if p_action<>'inspect' then
  if p_version is distinct from m.room_version then
    raise exception 'Room changed. Reload before saving.' using errcode='40001'; end if;
  if p_action<>'revoke' and (m.status not in ('scheduled','live') or parent_status in ('cancelled','completed')
     or (parent_status='draft' and p_action='publish')) then
    raise exception 'Match unavailable' using errcode='22023'; end if;
  old_live := c.match_id is not null and c.publication='enabled' and m.credentials_release_at<=now();
  target := m.credentials_release_at;
  if p_action='reminder' then
   if p_reminder is null or (p_reminder and m.scheduled_at<=now()) then
     raise exception 'Invalid reminder' using errcode='22023'; end if;
  elsif p_action='revoke' then
   if c.match_id is null then raise exception 'No room configured' using errcode='22023'; end if;
   update public.match_credentials set publication='revoked',updated_at=now(),updated_by=auth.uid() where match_id=m.id;
  else
   p_room_id:=btrim(p_room_id); p_password:=btrim(p_password);
   if coalesce(length(p_room_id),0) not between 1 and 64 or coalesce(length(p_password),0) not between 1 and 64
     or p_room_id ~ '[[:cntrl:]]' or p_password ~ '[[:cntrl:]]' then
    raise exception 'Invalid room fields' using errcode='22023'; end if;
   if p_action='schedule' then
     if p_release is null or not isfinite(p_release) or p_release<=clock_timestamp() or p_release>m.scheduled_at then
       raise exception 'Choose a future release no later than match start' using errcode='22023'; end if;
     target:=p_release;
   elsif p_action='publish' then target:=now();
   end if;
   changed:=c.room_id is distinct from p_room_id or c.room_password is distinct from p_password;
   if p_action='publish' and old_live and not changed then
    raise exception 'Already published' using errcode='22023'; end if;
   insert into public.match_credentials(match_id,room_id,room_password,updated_by,updated_at,publication,is_update)
   values(m.id,p_room_id,p_password,auth.uid(),now(),case when p_action='draft' then 'draft' else 'enabled' end,
     (old_live and changed) or (coalesce(c.is_update,false) and not coalesce(c.notified,false)))
   on conflict(match_id) do update set room_id=excluded.room_id,room_password=excluded.room_password,
     publication=excluded.publication,event_id=excluded.event_id,notified=false,is_update=excluded.is_update,
     updated_at=excluded.updated_at,updated_by=excluded.updated_by;
  end if;
  if p_action in ('draft','schedule','revoke','publish') then
    update public.notifications set room_match_id=null,is_read=true,title='Previous room notice',
      message='This notice is no longer current.' where room_match_id=m.id and notification_type='match.credentials';
  end if;
  update public.matches set credentials_release_at=target,room_retry_after=null,room_version=gen_random_uuid(),
    reminder_enabled=case when p_action='reminder' then p_reminder else reminder_enabled end
    where id=m.id returning * into m;
  insert into public.audit_logs(actor_id,action,target_type,target_id,metadata)
   values(auth.uid(),'match.credentials_updated','match',m.id,jsonb_build_object('action',p_action,'release_at',target));
  perform public.dispatch_room_events(m.id);
  select * into c from public.match_credentials where match_id=m.id;
 end if;
 return query select m.room_version,case
  when m.status='cancelled' or parent_status='cancelled' then 'Unavailable'
  when c.match_id is null then 'Not configured'
  when c.publication='revoked' then 'Revoked' when c.publication='draft' then 'Draft'
  when m.credentials_release_at>now() or parent_status='draft' then 'Scheduled' else 'Published' end,
  m.credentials_release_at,m.reminder_enabled,c.room_id,c.room_password;
end $manage$;
revoke all on function public.admin_manage_room(uuid,text,uuid,text,text,timestamptz,boolean) from public,anon,authenticated,service_role;
grant execute on function public.admin_manage_room(uuid,text,uuid,text,text,timestamptz,boolean) to authenticated;

-- Preserve the four-argument ABI. Legacy callers may only initialize a room;
-- never allow an old client to undo a draft, reschedule or revocation.
create or replace function public.admin_set_match_credentials(p_match_id uuid,p_room_id text,p_room_password text,p_notify boolean default false)
returns void language plpgsql security definer set search_path='' set row_security=on as $legacy$
declare m public.matches%rowtype;
begin
 if public.current_user_is_admin() is not true then raise exception 'Admin required' using errcode='42501'; end if;
 select * into strict m from public.matches where id=p_match_id for update;
 if exists(select from public.match_credentials where match_id=m.id) then
   raise exception 'Edit the room in Room Management' using errcode='40001'; end if;
 raise warning 'Deprecated setter: automatic alerts at release regardless of p_notify. Use admin_manage_room.';
 perform public.admin_manage_room(m.id,case when m.credentials_release_at>now() then 'schedule' else 'publish' end,
  m.room_version,p_room_id,p_room_password,m.credentials_release_at);
end $legacy$;

-- Publish only match invalidation metadata, never the credential relation.
-- Existing membership is left unchanged. Require id for filtered events.
do $events$
begin
 if not exists (select from pg_publication where pubname='supabase_realtime' and pubupdate) then
   raise exception 'Review Supabase Realtime publication before installation';
 end if;
 if not exists (select from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='matches') then
   alter publication supabase_realtime add table public.matches (id,room_version,status);
 end if;
 if not exists (select from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='matches' and rowfilter is null
      and attnames @> array['id','room_version','status']::name[]) then
   raise exception 'Room invalidation metadata unavailable';
 end if;
end $events$;

do $verify$
begin
 if has_function_privilege('anon','public.admin_manage_room(uuid,text,uuid,text,text,timestamptz,boolean)','execute')
 or has_function_privilege('anon','public.get_match_room_credentials(uuid)','execute')
 or exists(select from pg_roles where rolname in ('anon','authenticated') and (
   has_function_privilege(oid,'public.dispatch_room_events(uuid)','execute')
   or has_function_privilege(oid,'public.room_recipients(uuid)','execute')
   or has_any_column_privilege(oid,'public.match_credentials','SELECT')
   or has_column_privilege(oid,'public.notifications','room_event','UPDATE')))
 then raise exception 'Unexpected room privileges'; end if;
end $verify$;
commit;
