-- Migration 2: Team invitations and atomic team management RPCs

create table if not exists public.team_invitations (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  inviter_id uuid not null references auth.users(id) on delete cascade,
  invitee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

create unique index if not exists team_invitations_pending_unique_idx
  on public.team_invitations (team_id, invitee_id)
  where (status = 'pending');

create index if not exists team_invitations_invitee_idx
  on public.team_invitations (invitee_id, status, created_at desc);

alter table public.team_invitations enable row level security;

drop policy if exists "team_invitations_select_involved" on public.team_invitations;
create policy "team_invitations_select_involved"
  on public.team_invitations for select
  to authenticated
  using (
    invitee_id = (select auth.uid())
    or inviter_id = (select auth.uid())
    or exists (
      select 1 from public.teams t
      where t.id = team_invitations.team_id
        and t.leader_id = (select auth.uid())
    )
    or (select public.current_user_is_staff())
  );

create or replace function public.create_team(
  p_name text,
  p_description text default null,
  p_logo_url text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
  clean_name text := btrim(coalesce(p_name, ''));
  clean_desc text := nullif(btrim(coalesce(p_description, '')), '');
  clean_logo text := nullif(btrim(coalesce(p_logo_url, '')), '');
  v_team_id uuid;
begin
  if uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if char_length(clean_name) < 3 or char_length(clean_name) > 48 then
    raise exception 'Team name must be between 3 and 48 characters.' using errcode = '22023';
  end if;
  if clean_logo is not null and (clean_logo like '%://%' or left(clean_logo, 1) = '/') then
    raise exception 'Invalid team logo path.' using errcode = '22023';
  end if;

  insert into public.teams (name, description, logo_url, leader_id)
  values (clean_name, clean_desc, clean_logo, uid)
  returning id into v_team_id;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (uid, 'team.created', 'team', v_team_id, jsonb_build_object('name', clean_name));

  return v_team_id;
end;
$$;

create or replace function public.update_team_details(
  p_team_id uuid,
  p_name text,
  p_description text default null,
  p_logo_url text default null
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
  t public.teams%rowtype;
  clean_name text := btrim(coalesce(p_name, ''));
  clean_desc text := nullif(btrim(coalesce(p_description, '')), '');
  clean_logo text := nullif(btrim(coalesce(p_logo_url, '')), '');
begin
  if uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  select * into t from public.teams where id = p_team_id for update;
  if not found then
    raise exception 'Team not found.' using errcode = 'P0002';
  end if;
  if t.leader_id <> uid and not public.current_user_is_admin() then
    raise exception 'Only the team captain can edit team details.' using errcode = '42501';
  end if;
  if char_length(clean_name) < 3 or char_length(clean_name) > 48 then
    raise exception 'Team name must be between 3 and 48 characters.' using errcode = '22023';
  end if;
  if clean_logo is not null and (clean_logo like '%://%' or left(clean_logo, 1) = '/') then
    raise exception 'Invalid team logo path.' using errcode = '22023';
  end if;

  update public.teams
  set
    name = clean_name,
    description = clean_desc,
    logo_url = coalesce(clean_logo, logo_url),
    updated_at = now()
  where id = p_team_id;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (uid, 'team.updated', 'team', p_team_id, jsonb_build_object('name', clean_name));
end;
$$;

create or replace function public.invite_team_member(
  p_team_id uuid,
  p_target_username text
)
returns uuid
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
  t public.teams%rowtype;
  target_user uuid;
  member_count int;
  inv_id uuid;
  norm_username text := lower(btrim(coalesce(p_target_username, '')));
begin
  if uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  select * into t from public.teams where id = p_team_id for update;
  if not found then
    raise exception 'Team not found.' using errcode = 'P0002';
  end if;
  if t.leader_id <> uid then
    raise exception 'Only the team captain can send invitations.' using errcode = '42501';
  end if;

  select id into target_user
  from public.profiles
  where username = norm_username and profile_complete = true;

  if target_user is null then
    raise exception 'Player username not found.' using errcode = 'P0002';
  end if;
  if target_user = uid then
    raise exception 'You are already the captain of this team.' using errcode = '22023';
  end if;
  if exists (select 1 from public.team_members where team_id = p_team_id and user_id = target_user) then
    raise exception 'Player is already in this team.' using errcode = '23505';
  end if;

  select count(*) into member_count from public.team_members where team_id = p_team_id;
  if member_count >= 4 then
    raise exception 'Team roster is already at the maximum size of 4 players.' using errcode = '23514';
  end if;

  insert into public.team_invitations (team_id, inviter_id, invitee_id)
  values (p_team_id, uid, target_user)
  returning id into inv_id;

  insert into public.notifications (user_id, title, message, notification_type)
  values (
    target_user,
    'Team invitation received',
    'You were invited to join team ' || t.name || '.',
    'team.invitation'
  );

  return inv_id;
end;
$$;

create or replace function public.respond_team_invitation(
  p_invitation_id uuid,
  p_accept boolean
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
  inv public.team_invitations%rowtype;
  t public.teams%rowtype;
  member_count int;
  invitee_name text;
begin
  if uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into inv from public.team_invitations where id = p_invitation_id for update;
  if not found or inv.status <> 'pending' then
    raise exception 'Invitation not found or already resolved.' using errcode = '40001';
  end if;

  if inv.invitee_id <> uid and inv.inviter_id <> uid then
    raise exception 'Not authorized for this invitation.' using errcode = '42501';
  end if;

  select * into t from public.teams where id = inv.team_id for update;
  if not found then
    raise exception 'Team not found.' using errcode = 'P0002';
  end if;

  -- Captain cancelling own pending invitation
  if inv.inviter_id = uid and inv.invitee_id <> uid then
    if p_accept then
      raise exception 'Only the invited player can accept this invitation.' using errcode = '42501';
    end if;
    update public.team_invitations
    set status = 'cancelled', responded_at = now()
    where id = p_invitation_id;
    return;
  end if;

  select username into invitee_name from public.profiles where id = uid;

  if p_accept then
    select count(*) into member_count from public.team_members where team_id = inv.team_id;
    if member_count >= 4 then
      raise exception 'This team already has 4 players.' using errcode = '23514';
    end if;

    insert into public.team_members (team_id, user_id, member_role)
    values (inv.team_id, uid, 'member')
    on conflict do nothing;

    update public.team_invitations
    set status = 'accepted', responded_at = now()
    where id = p_invitation_id;

    insert into public.notifications (user_id, title, message, notification_type)
    values (
      t.leader_id,
      'Team invitation accepted',
      coalesce(invitee_name, 'A player') || ' joined team ' || t.name || '.',
      'team.invitation'
    );
  else
    update public.team_invitations
    set status = 'rejected', responded_at = now()
    where id = p_invitation_id;

    insert into public.notifications (user_id, title, message, notification_type)
    values (
      t.leader_id,
      'Team invitation declined',
      coalesce(invitee_name, 'A player') || ' declined the invitation to ' || t.name || '.',
      'team.invitation'
    );
  end if;
end;
$$;

create or replace function public.remove_team_member(
  p_team_id uuid,
  p_member_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
  t public.teams%rowtype;
begin
  if uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into t from public.teams where id = p_team_id for update;
  if not found then
    raise exception 'Team not found.' using errcode = 'P0002';
  end if;

  if t.leader_id <> uid and uid <> p_member_user_id and not public.current_user_is_admin() then
    raise exception 'Only the team captain can remove teammates.' using errcode = '42501';
  end if;

  if p_member_user_id = t.leader_id then
    raise exception 'Transfer team captaincy before removing the captain.' using errcode = '23514';
  end if;

  if exists (
    select 1 from public.tournament_registrations r
    join public.tournaments tr on tr.id = r.tournament_id
    where r.team_id = p_team_id
      and r.registration_status in ('pending', 'confirmed')
      and tr.status in ('registration_open', 'registration_closed', 'ongoing')
  ) then
    raise exception 'Roster is locked while registered for an active tournament.' using errcode = '55000';
  end if;

  delete from public.team_members
  where team_id = p_team_id and user_id = p_member_user_id;

  if not found then
    raise exception 'Team member not found.' using errcode = 'P0002';
  end if;

  if p_member_user_id <> uid then
    insert into public.notifications (user_id, title, message, notification_type)
    values (
      p_member_user_id,
      'Removed from team',
      'You were removed from team ' || t.name || '.',
      'team.roster'
    );
  end if;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (uid, 'team.member_removed', 'team', p_team_id, jsonb_build_object('removed_user_id', p_member_user_id));
end;
$$;

create or replace function public.transfer_team_captain(
  p_team_id uuid,
  p_new_leader_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
  t public.teams%rowtype;
begin
  if uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into t from public.teams where id = p_team_id for update;
  if not found then
    raise exception 'Team not found.' using errcode = 'P0002';
  end if;
  if t.leader_id <> uid and not public.current_user_is_admin() then
    raise exception 'Only the current captain can transfer captaincy.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.team_members where team_id = p_team_id and user_id = p_new_leader_id) then
    raise exception 'New captain must already be a member of the team.' using errcode = '22023';
  end if;

  update public.teams set leader_id = p_new_leader_id, updated_at = now() where id = p_team_id;
  update public.team_members set member_role = 'member' where team_id = p_team_id and user_id = t.leader_id;
  update public.team_members set member_role = 'leader' where team_id = p_team_id and user_id = p_new_leader_id;

  insert into public.notifications (user_id, title, message, notification_type)
  values (
    p_new_leader_id,
    'Team captaincy transferred',
    'You are now the captain of team ' || t.name || '.',
    'team.roster'
  );

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (uid, 'team.captain_transferred', 'team', p_team_id, jsonb_build_object('new_leader_id', p_new_leader_id));
end;
$$;

grant execute on function public.create_team(text, text, text) to authenticated;
grant execute on function public.update_team_details(uuid, text, text, text) to authenticated;
grant execute on function public.invite_team_member(uuid, text) to authenticated;
grant execute on function public.respond_team_invitation(uuid, boolean) to authenticated;
grant execute on function public.remove_team_member(uuid, uuid) to authenticated;
grant execute on function public.transfer_team_captain(uuid, uuid) to authenticated;
