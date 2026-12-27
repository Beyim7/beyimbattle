-- Requires Player Push and event dispatch. Apply as one migration transaction.
set local lock_timeout = '2s';
create table player_push.manual_sends (
  actor uuid not null,
  request_id uuid not null,
  recipient uuid not null,
  content_hash bytea not null,
  notification_id uuid not null unique,
  sent_at timestamptz not null default clock_timestamp(),
  primary key (actor, request_id)
);
alter table player_push.manual_sends enable row level security;
revoke all on player_push.manual_sends from public, anon, authenticated, service_role;
create index manual_sends_recent on player_push.manual_sends(recipient,sent_at desc);
create index manual_sends_actor on player_push.manual_sends(actor,sent_at desc);

create function public.admin_player_notice(
  p_username text, p_request uuid default null, p_binding text default null,
  p_title text default null, p_message text default null, p_page text default null
) returns jsonb language plpgsql security definer
set search_path = '' set row_security = on set lock_timeout = '1s' as $$
declare
  actor_id uuid := auth.uid();
  actor_session uuid := (auth.jwt()->>'session_id')::uuid;
  target_id uuid;
  canonical text;
  binding text;
  device_session uuid;
  notice uuid;
  digest bytea;
  prior player_push.manual_sends%rowtype;
begin
  if public.current_user_is_admin() is not true or actor_session is null or
     not exists (select from auth.sessions s join auth.users u on u.id=s.user_id
       join public.profiles p on p.id=u.id
       where s.user_id=actor_id and s.id=actor_session and p.profile_complete
       and (s.not_after is null or s.not_after>clock_timestamp())
       and not u.is_anonymous and u.deleted_at is null
       and (u.banned_until is null or u.banned_until<=clock_timestamp())
       and not exists(select from player_push.revocations where session_id=s.id)) then
    raise insufficient_privilege using message='Administrator MFA required';
  end if;
  if coalesce(lower(btrim(p_username)), '') !~ '^[a-z0-9_]{3,24}$' then return '"unavailable"'; end if;
  select id,username into target_id,canonical from public.profiles
    where lower(username)=lower(btrim(p_username)) and profile_complete;
  if target_id is null or not exists(select from public.user_roles where user_id=target_id and role='player')
     or exists(select from public.user_roles where user_id=target_id and role is distinct from 'player')
    then return '"unavailable"'; end if;
  binding:=encode(sha256(uuid_send(target_id)||uuid_send(actor_session)||convert_to(canonical,'UTF8')),'hex');
  if p_request is not null then
    p_title:=btrim(p_title);
    p_message:=btrim(p_message);
    if p_binding is distinct from binding or coalesce(length(p_title),0) not between 1 and 120
       or coalesce(length(p_message),0) not between 1 and 1000
       or p_title !~ '[^[:space:]]' or p_message !~ '[^[:space:]]'
       or coalesce(p_page,'') not in ('notifications','dashboard','tournaments','teams','wallet','settings')
       then return '"invalid"'; end if;
    perform pg_advisory_xact_lock(hashtextextended('notice.actor:'||actor_id::text,0));
    perform pg_advisory_xact_lock(hashtextextended('notice.recipient:'||target_id::text,0));
    digest:=sha256(convert_to(jsonb_build_array(p_title,p_message,p_page)::text,'UTF8'));
    select * into prior from player_push.manual_sends where actor=actor_id and request_id=p_request;
    if found then
      if prior.recipient=target_id and prior.content_hash=digest then return '"already_sent"'; end if;
      return '"invalid"';
    end if;
    if exists(select from player_push.manual_sends where recipient=target_id and content_hash=digest
       and sent_at>clock_timestamp()-interval '5 minutes') then return '"duplicate"'; end if;
    if (select count(*) from player_push.manual_sends where actor=actor_id and sent_at>clock_timestamp()-interval '1 minute')>=10
       or (select count(*) from player_push.manual_sends where recipient=target_id and sent_at>clock_timestamp()-interval '1 minute')>=3
       then return '"limited"'; end if;
  end if;
  select d.session_id into device_session from player_push.devices d
    where d.player=target_id and d.verified_at is not null and d.permit_until>clock_timestamp()+interval '5 seconds'
      and (d.expires_at is null or d.expires_at>clock_timestamp()+interval '5 seconds')
      and player_push.eligible(target_id,d.session_id)
    order by d.permit_until desc limit 1 for share nowait;
  if p_request is null then
    return jsonb_build_object('username',canonical,'binding',binding,'active',device_session is not null);
  end if;
  if device_session is null then return '"inactive"'; end if;
  if not exists(select from player_push.dispatch_config where enabled) then return '"paused"'; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('player_push.role:'||actor_id::text,0))
     or public.current_user_is_admin() is not true or not player_push.guard(target_id,device_session)
     or not exists(select from public.profiles where id=target_id and username=canonical)
     then return '"unavailable"'; end if;
  insert into public.notifications(user_id,title,message,notification_type)
    values(target_id,p_title,p_message,'manual.'||p_page) returning id into notice;
  if not exists(select from player_push.events where notification_id=notice) then
    raise exception 'Push capture unavailable';
  end if;
  insert into player_push.manual_sends(actor,request_id,recipient,content_hash,notification_id)
    values(actor_id,p_request,target_id,digest,notice);
  return '"queued"';
end $$;
revoke all on function public.admin_player_notice(text,uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.admin_player_notice(text,uuid,text,text,text,text) to authenticated;

-- Resolve only the authenticated display grant's destination. No content or device keys.
create function public.manual_notice_destination(p_job uuid,p_user uuid,p_session uuid)
returns text language sql stable security definer set search_path='' set row_security=on as $$
  select n.notification_type from player_push.jobs j
    join player_push.manual_sends m on m.notification_id=j.notification_id
    join public.notifications n on n.id=m.notification_id
    join player_push.devices d on d.id=j.device_id
    where j.id=p_job and j.state='shown' and j.expires_at>now()
      and n.user_id=p_user and d.player=p_user and d.session_id=p_session
$$;
revoke all on function public.manual_notice_destination(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.manual_notice_destination(uuid,uuid,uuid) to service_role;
