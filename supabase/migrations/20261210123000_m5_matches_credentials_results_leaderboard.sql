-- Migration 4: Matches, time-gated Room ID/Password credentials, match results, and verified leaderboards

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  match_number integer not null check (match_number >= 1),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  map_name text not null check (char_length(btrim(map_name)) between 2 and 48),
  scheduled_at timestamptz not null,
  credentials_release_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tournament_id, match_number)
);

create index if not exists matches_tournament_scheduled_idx
  on public.matches (tournament_id, scheduled_at asc);

alter table public.matches enable row level security;

drop policy if exists "matches_public_read" on public.matches;
create policy "matches_public_read"
  on public.matches for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.tournaments t
      where t.id = matches.tournament_id
        and (t.status <> 'draft' or (select public.current_user_is_admin()))
    )
  );

create trigger matches_set_updated_at
  before update on public.matches
  for each row execute function public.set_updated_at();

-- Strictly isolated room credentials table (no client RLS policies)
create table if not exists public.match_credentials (
  match_id uuid primary key references public.matches(id) on delete cascade,
  room_id text not null check (char_length(btrim(room_id)) between 1 and 64),
  room_password text not null check (char_length(btrim(room_password)) between 1 and 64),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.match_credentials enable row level security;

create table if not exists public.match_participants (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  registration_id uuid not null references public.tournament_registrations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  slot_number integer not null check (slot_number >= 1),
  created_at timestamptz not null default now(),
  unique (match_id, registration_id),
  unique (match_id, slot_number)
);

create index if not exists match_participants_match_idx on public.match_participants (match_id, slot_number);

alter table public.match_participants enable row level security;

drop policy if exists "match_participants_public_read" on public.match_participants;
create policy "match_participants_public_read"
  on public.match_participants for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.matches m
      join public.tournaments t on t.id = m.tournament_id
      where m.id = match_participants.match_id
        and (t.status <> 'draft' or (select public.current_user_is_admin()))
    )
  );

create table if not exists public.match_results (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  registration_id uuid not null references public.tournament_registrations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  placement integer not null check (placement >= 1),
  kills integer not null default 0 check (kills >= 0),
  placement_points integer not null default 0 check (placement_points >= 0),
  kill_points integer not null default 0 check (kill_points >= 0),
  total_points integer not null default 0 check (total_points >= 0),
  is_verified boolean not null default false,
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (match_id, registration_id)
);

create index if not exists match_results_match_points_idx
  on public.match_results (match_id, total_points desc, placement asc);

alter table public.match_results enable row level security;

drop policy if exists "match_results_public_verified_or_admin" on public.match_results;
create policy "match_results_public_verified_or_admin"
  on public.match_results for select
  to anon, authenticated
  using (
    is_verified = true
    or (select public.current_user_is_admin())
  );

create table if not exists public.leaderboard_entries (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  season text not null default 'Season 1',
  mode text not null check (mode in ('solo', 'duo', 'squad')),
  entity_type text not null check (entity_type in ('player', 'team')),
  user_id uuid references auth.users(id) on delete set null,
  team_id uuid references public.teams(id) on delete set null,
  display_name text not null,
  matches_played integer not null default 0 check (matches_played >= 0),
  wins integer not null default 0 check (wins >= 0),
  kills integer not null default 0 check (kills >= 0),
  placement_points integer not null default 0 check (placement_points >= 0),
  total_points integer not null default 0 check (total_points >= 0),
  achievements jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create unique index if not exists leaderboard_entries_tournament_entity_idx
  on public.leaderboard_entries (tournament_id, coalesce(team_id, user_id));

create index if not exists leaderboard_entries_filter_idx
  on public.leaderboard_entries (season, mode, total_points desc, wins desc, kills desc);

alter table public.leaderboard_entries enable row level security;

drop policy if exists "leaderboard_entries_public_read" on public.leaderboard_entries;
create policy "leaderboard_entries_public_read"
  on public.leaderboard_entries for select
  to anon, authenticated
  using (true);

create or replace function public.admin_save_match(
  p_match_id uuid,
  p_tournament_id uuid,
  p_match_number integer,
  p_title text,
  p_map_name text,
  p_scheduled_at timestamptz,
  p_credentials_release_at timestamptz,
  p_status text default 'scheduled'
)
returns uuid
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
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
$$;

grant execute on function public.admin_save_match(uuid, uuid, integer, text, text, timestamptz, timestamptz, text) to authenticated;

create or replace function public.admin_set_match_credentials(
  p_match_id uuid,
  p_room_id text,
  p_room_password text,
  p_notify boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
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
$$;

grant execute on function public.admin_set_match_credentials(uuid, text, text, boolean) to authenticated;

create or replace function public.admin_assign_match_participants(p_match_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
  v_m public.matches%rowtype;
  v_reg record;
  v_slot integer := 0;
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select * into v_m from public.matches where id = p_match_id;
  if not found then
    raise exception 'Match not found.' using errcode = 'P0002';
  end if;

  delete from public.match_participants where match_id = p_match_id;

  for v_reg in
    select id, user_id, team_id
    from public.tournament_registrations
    where tournament_id = v_m.tournament_id
      and registration_status = 'confirmed'
    order by registered_at asc
  loop
    v_slot := v_slot + 1;
    insert into public.match_participants (match_id, registration_id, user_id, team_id, slot_number)
    values (p_match_id, v_reg.id, v_reg.user_id, v_reg.team_id, v_slot);
  end loop;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (uid, 'match.participants_assigned', 'match', p_match_id, jsonb_build_object('assigned_count', v_slot));

  return v_slot;
end;
$$;

grant execute on function public.admin_assign_match_participants(uuid) to authenticated;

create or replace function public.get_match_room_credentials(p_match_id uuid)
returns table (
  match_id uuid,
  room_id text,
  room_password text,
  released boolean,
  release_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
set row_security = 'off'
as $$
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

  if not v_is_admin then
    select exists (
      select 1 from public.tournament_registrations r
      where r.tournament_id = v_m.tournament_id
        and r.registration_status = 'confirmed'
        and (
          r.user_id = uid
          or (r.team_id is not null and exists (
            select 1 from public.team_members tm where tm.team_id = r.team_id and tm.user_id = uid
          ))
        )
    ) into v_is_participant;

    if not v_is_participant then
      raise exception 'Only confirmed participants can view room credentials.' using errcode = '42501';
    end if;

    if v_m.status = 'cancelled' then
      return query select p_match_id, null::text, null::text, false, v_m.credentials_release_at;
      return;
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
$$;

grant execute on function public.get_match_room_credentials(uuid) to authenticated;

create or replace function public.recalculate_tournament_leaderboard(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  v_t public.tournaments%rowtype;
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select * into v_t from public.tournaments where id = p_tournament_id;
  if not found then
    raise exception 'Tournament not found.' using errcode = 'P0002';
  end if;

  -- Preserve achievements by entity before rebuilding aggregate totals
  create temp table if not exists tmp_achievements (
    entity_key uuid primary key,
    achievements jsonb
  ) on commit drop;
  truncate tmp_achievements;

  insert into tmp_achievements (entity_key, achievements)
  select coalesce(team_id, user_id), achievements
  from public.leaderboard_entries
  where tournament_id = p_tournament_id
    and coalesce(team_id, user_id) is not null;

  delete from public.leaderboard_entries where tournament_id = p_tournament_id;

  insert into public.leaderboard_entries (
    tournament_id, season, mode, entity_type, user_id, team_id, display_name,
    matches_played, wins, kills, placement_points, total_points, achievements, updated_at
  )
  select
    p_tournament_id,
    v_t.season,
    v_t.tournament_type,
    case when v_t.tournament_type = 'solo' then 'player' else 'team' end,
    case when v_t.tournament_type = 'solo' then mr.user_id else null end,
    case when v_t.tournament_type = 'solo' then null else mr.team_id end,
    case
      when v_t.tournament_type = 'solo' then coalesce(max(pp.pubg_player_name), max(pp.username), 'Player')
      else coalesce(max(tm.name), 'Squad')
    end,
    count(*)::int,
    count(*) filter (where mr.placement = 1)::int,
    coalesce(sum(mr.kills), 0)::int,
    coalesce(sum(mr.placement_points), 0)::int,
    coalesce(sum(mr.total_points), 0)::int,
    coalesce(max(ta.achievements), '[]'::jsonb),
    now()
  from public.match_results mr
  join public.matches m on m.id = mr.match_id
  left join public.public_profiles pp on pp.id = mr.user_id
  left join public.teams tm on tm.id = mr.team_id
  left join tmp_achievements ta on ta.entity_key = coalesce(case when v_t.tournament_type = 'solo' then null else mr.team_id end, mr.user_id)
  where m.tournament_id = p_tournament_id
    and mr.is_verified = true
  group by
    case when v_t.tournament_type = 'solo' then mr.user_id else null end,
    case when v_t.tournament_type = 'solo' then null else mr.team_id end;
end;
$$;

grant execute on function public.recalculate_tournament_leaderboard(uuid) to authenticated;

create or replace function public.admin_submit_match_results(
  p_match_id uuid,
  p_results jsonb,
  p_publish boolean default true
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
  v_m public.matches%rowtype;
  v_t public.tournaments%rowtype;
  v_kill_pts int;
  v_placement_map jsonb;
  item jsonb;
  v_reg_id uuid;
  v_reg public.tournament_registrations%rowtype;
  v_place int;
  v_kills int;
  v_p_pts int;
  v_k_pts int;
  v_total int;
  v_participant record;
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select * into v_m from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'Match not found.' using errcode = 'P0002';
  end if;

  select * into v_t from public.tournaments where id = v_m.tournament_id;
  v_kill_pts := coalesce((v_t.scoring_rules->>'kill_points')::int, 1);
  v_placement_map := coalesce(v_t.scoring_rules->'placement_points', '{}'::jsonb);

  if jsonb_typeof(p_results) <> 'array' then
    raise exception 'Results payload must be an array.' using errcode = '22023';
  end if;

  for item in select * from jsonb_array_elements(p_results)
  loop
    v_reg_id := (item->>'registration_id')::uuid;
    v_place := (item->>'placement')::int;
    v_kills := coalesce((item->>'kills')::int, 0);

    if v_place is null or v_place < 1 or v_kills < 0 then
      raise exception 'Invalid placement or kills value.' using errcode = '22023';
    end if;

    select * into v_reg
    from public.tournament_registrations
    where id = v_reg_id and tournament_id = v_m.tournament_id and registration_status = 'confirmed';

    if not found then
      raise exception 'Confirmed registration not found for result entry.' using errcode = 'P0002';
    end if;

    v_p_pts := coalesce((v_placement_map->>(v_place::text))::int, 0);
    v_k_pts := v_kills * v_kill_pts;
    v_total := v_p_pts + v_k_pts;

    insert into public.match_results (
      match_id, registration_id, user_id, team_id, placement, kills,
      placement_points, kill_points, total_points, is_verified, verified_by, verified_at
    )
    values (
      p_match_id, v_reg.id, v_reg.user_id, v_reg.team_id, v_place, v_kills,
      v_p_pts, v_k_pts, v_total, p_publish,
      case when p_publish then uid else null end,
      case when p_publish then now() else null end
    )
    on conflict (match_id, registration_id) do update
    set
      placement = excluded.placement,
      kills = excluded.kills,
      placement_points = excluded.placement_points,
      kill_points = excluded.kill_points,
      total_points = excluded.total_points,
      is_verified = excluded.is_verified,
      verified_by = excluded.verified_by,
      verified_at = excluded.verified_at;
  end loop;

  if p_publish then
    update public.matches set status = 'completed', updated_at = now() where id = p_match_id;
    perform public.recalculate_tournament_leaderboard(v_m.tournament_id);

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
        'Match results published',
        'Verified results for ' || v_t.title || ' (' || v_m.title || ') are now live on the leaderboard.',
        'match.results'
      );
    end loop;
  end if;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (uid, case when p_publish then 'match.results_published' else 'match.results_saved' end, 'match', p_match_id, jsonb_build_object('count', jsonb_array_length(p_results)));
end;
$$;

grant execute on function public.admin_submit_match_results(uuid, jsonb, boolean) to authenticated;

create or replace function public.admin_update_leaderboard_achievement(
  p_entry_id uuid,
  p_achievements jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_achievements) <> 'array' then
    raise exception 'Achievements must be a JSON array.' using errcode = '22023';
  end if;

  update public.leaderboard_entries
  set achievements = p_achievements, updated_at = now()
  where id = p_entry_id;

  if not found then
    raise exception 'Leaderboard entry not found.' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (uid, 'leaderboard.achievements_updated', 'leaderboard', p_entry_id, jsonb_build_object('achievements', p_achievements));
end;
$$;

grant execute on function public.admin_update_leaderboard_achievement(uuid, jsonb) to authenticated;
