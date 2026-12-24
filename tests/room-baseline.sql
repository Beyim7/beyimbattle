-- Synthetic relations and deployed function definitions captured by read-only catalog inspection.
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('aal',current_setting('test.aal',true))$$;
create table user_roles(user_id uuid,role text);
create table tournaments(id uuid primary key,tournament_type text,status text,title text);
create table tournament_registrations(id uuid primary key,tournament_id uuid,user_id uuid,team_id uuid,reserved_slots int,registration_status text,registered_at timestamptz default now());
create table tournament_registration_roster_snapshots(id uuid primary key,registration_id uuid,attempt_number int,team_id uuid,tournament_id uuid,captain_user_id uuid,captured_at timestamptz default now());
create table tournament_registration_roster_snapshot_members(snapshot_id uuid,user_id uuid,primary key(snapshot_id,user_id));
create table team_members(team_id uuid,user_id uuid);
create table matches(room_version uuid not null default gen_random_uuid(),room_retry_after timestamptz,reminder_enabled boolean default false,reminded_for timestamptz,id uuid primary key,tournament_id uuid,match_number int,title text,map_name text,scheduled_at timestamptz,credentials_release_at timestamptz,status text,updated_at timestamptz);
create table match_credentials(publication text not null default 'draft', event_id uuid default gen_random_uuid(),notified boolean default false,is_update boolean default false,match_id uuid primary key,room_id text not null,room_password text not null,updated_at timestamptz,updated_by uuid);
create table audit_logs(actor_id uuid,action text,target_type text,target_id uuid,metadata jsonb);
create table notifications(room_event text,room_match_id uuid,id uuid default gen_random_uuid(),user_id uuid,title text,message text,notification_type text,is_read boolean default false,created_at timestamptz default now());
create unique index fixture_event on notifications(user_id,room_event) where room_event is not null;
alter table notifications enable row level security;
alter table matches enable row level security;
alter table match_credentials enable row level security;
grant select on notifications to authenticated;
grant update(is_read) on notifications to authenticated;
create policy notifications_select_own on notifications for select to authenticated using (user_id=auth.uid());
CREATE OR REPLACE FUNCTION public.admin_save_match(p_match_id uuid, p_tournament_id uuid, p_match_number integer, p_title text, p_map_name text, p_scheduled_at timestamp with time zone, p_credentials_release_at timestamp with time zone, p_status text DEFAULT 'scheduled'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  uid uuid := auth.uid();
  out_id uuid;
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;
  if p_status not in ('scheduled', 'live', 'completed', 'cancelled') then
    raise exception 'Invalid match status.' using errcode = '22023';
  end if;

  if p_match_id is null then
    insert into public.matches (
      tournament_id, match_number, title, map_name, scheduled_at, credentials_release_at, status
    )
    values (
      p_tournament_id, p_match_number, btrim(p_title), btrim(p_map_name), p_scheduled_at, p_credentials_release_at, p_status
    )
    returning id into out_id;

    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (uid, 'match.created', 'match', out_id, jsonb_build_object('tournament_id', p_tournament_id, 'match_number', p_match_number));
  else
    update public.matches
    set
      match_number = p_match_number,
      title = btrim(p_title),
      map_name = btrim(p_map_name),
      scheduled_at = p_scheduled_at,
      credentials_release_at = p_credentials_release_at,
      status = p_status,
      updated_at = now()
    where id = p_match_id
    returning id into out_id;

    if not found then
      raise exception 'Match not found.' using errcode = 'P0002';
    end if;

    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (uid, 'match.updated', 'match', out_id, jsonb_build_object('status', p_status));
  end if;

  return out_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.admin_set_match_credentials(p_match_id uuid, p_room_id text, p_room_password text, p_notify boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  uid uuid := auth.uid();
  v_m public.matches%rowtype;
  v_t public.tournaments%rowtype;
  v_clean_id text := btrim(coalesce(p_room_id, ''));
  v_clean_pw text := btrim(coalesce(p_room_password, ''));
  v_participant record;
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;
  if char_length(v_clean_id) < 1 or char_length(v_clean_pw) < 1 then
    raise exception 'Room ID and Password are required.' using errcode = '22023';
  end if;

  select * into v_m from public.matches where id = p_match_id;
  if not found then
    raise exception 'Match not found.' using errcode = 'P0002';
  end if;
  select * into v_t from public.tournaments where id = v_m.tournament_id;

  insert into public.match_credentials (match_id, room_id, room_password, updated_at, updated_by)
  values (p_match_id, v_clean_id, v_clean_pw, now(), uid)
  on conflict (match_id) do update
  set room_id = excluded.room_id, room_password = excluded.room_password, updated_at = now(), updated_by = uid;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (uid, 'match.credentials_updated', 'match', p_match_id, jsonb_build_object('notify', p_notify));

  if p_notify then
    for v_participant in
      select distinct u_id
      from (
        select r.user_id as u_id
        from public.tournament_registrations r
        where r.tournament_id = v_m.tournament_id and r.registration_status = 'confirmed'
        union
        select tm.user_id as u_id
        from public.tournament_registrations r
        join public.team_members tm on tm.team_id = r.team_id
        where r.tournament_id = v_m.tournament_id and r.registration_status = 'confirmed'
      ) recipients
    loop
      insert into public.notifications (user_id, title, message, notification_type)
      values (
        v_participant.u_id,
        'Room details published',
        'Room credentials for ' || v_t.title || ' (' || v_m.title || ') are scheduled for release at ' || to_char(v_m.credentials_release_at at time zone 'Asia/Karachi', 'YYYY-MM-DD HH24:MI') || ' PKT.',
        'match.credentials'
      );
    end loop;
  end if;
end;
$function$;
CREATE OR REPLACE FUNCTION public.current_user_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
  select (select auth.uid()) is not null
     and coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
     and exists (
       select 1 from public.user_roles r
       where r.user_id = (select auth.uid())
         and r.role in ('admin', 'super_admin')
     );
$function$;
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
  if not found then
    return query select p_match_id, null::text, null::text, (now() >= v_m.credentials_release_at), v_m.credentials_release_at;
    return;
  end if;

  return query select p_match_id, v_c.room_id, v_c.room_password, true, v_m.credentials_release_at;
end;
$function$;
CREATE OR REPLACE FUNCTION public.my_room_tournaments()
 RETURNS TABLE(tournament_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'on'
AS $function$
SELECT DISTINCT r.tournament_id FROM public.tournament_registrations r
 JOIN public.tournaments t ON t.id=r.tournament_id
 WHERE t.status NOT IN ('draft','cancelled') AND auth.uid() IS NOT NULL AND r.registration_status='confirmed'
 AND (
   (t.tournament_type='solo' AND r.team_id IS NULL AND r.user_id=auth.uid()
     AND r.reserved_slots=1 AND r.registered_at IS NOT NULL
     AND NOT EXISTS (SELECT FROM public.tournament_registration_roster_snapshots x WHERE x.registration_id=r.id))
   OR ((r.team_id IS NULL)=(t.tournament_type='solo') AND r.reserved_slots=CASE t.tournament_type WHEN 'solo' THEN 1
       WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 END AND EXISTS (
     SELECT 1 FROM (
       SELECT s.* FROM public.tournament_registration_roster_snapshots s
       WHERE s.registration_id=r.id ORDER BY s.attempt_number DESC LIMIT 1
     ) latest
     JOIN public.tournament_registration_roster_snapshot_members sm ON sm.snapshot_id=latest.id
     WHERE latest.captured_at>=r.registered_at AND latest.tournament_id=r.tournament_id AND latest.team_id IS NOT DISTINCT FROM r.team_id
       AND latest.captain_user_id=r.user_id
     GROUP BY latest.id
     HAVING count(*)=r.reserved_slots AND count(DISTINCT sm.user_id)=r.reserved_slots AND bool_or(sm.user_id=r.user_id)
            AND bool_or(sm.user_id=auth.uid())
   ))
 )
;

$function$;
revoke all on all functions in schema public from public;
grant execute on function my_room_tournaments() to authenticated;
grant execute on function get_match_room_credentials(uuid),admin_set_match_credentials(uuid,text,text,boolean),current_user_is_admin(),admin_save_match(uuid,uuid,integer,text,text,timestamptz,timestamptz,text) to authenticated,service_role;
