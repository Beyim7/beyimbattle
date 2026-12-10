-- Migration 1: Storage buckets/policies + public player & team directory support

-- 1. Ensure public buckets for tournament banners and team logos exist
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('tournament-banners', 'tournament-banners', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('team-logos', 'team-logos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 2. Storage RLS policies on storage.objects
drop policy if exists "profile_images_owner_read" on storage.objects;
create policy "profile_images_owner_read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'profile-images'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.current_user_is_admin())
    )
  );

drop policy if exists "profile_images_owner_insert" on storage.objects;
create policy "profile_images_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "profile_images_owner_update" on storage.objects;
create policy "profile_images_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "profile_images_owner_delete" on storage.objects;
create policy "profile_images_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "payment_receipts_owner_or_admin_read" on storage.objects;
create policy "payment_receipts_owner_or_admin_read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'payment-receipts'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.current_user_is_admin())
    )
  );

drop policy if exists "payment_receipts_owner_insert" on storage.objects;
create policy "payment_receipts_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'payment-receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "tournament_banners_public_read" on storage.objects;
create policy "tournament_banners_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'tournament-banners');

drop policy if exists "tournament_banners_admin_write" on storage.objects;
create policy "tournament_banners_admin_write"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'tournament-banners'
    and (select public.current_user_is_admin())
  );

drop policy if exists "tournament_banners_admin_update" on storage.objects;
create policy "tournament_banners_admin_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'tournament-banners'
    and (select public.current_user_is_admin())
  )
  with check (
    bucket_id = 'tournament-banners'
    and (select public.current_user_is_admin())
  );

drop policy if exists "tournament_banners_admin_delete" on storage.objects;
create policy "tournament_banners_admin_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'tournament-banners'
    and (select public.current_user_is_admin())
  );

drop policy if exists "team_logos_public_read" on storage.objects;
create policy "team_logos_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'team-logos');

drop policy if exists "team_logos_owner_insert" on storage.objects;
create policy "team_logos_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'team-logos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "team_logos_owner_update" on storage.objects;
create policy "team_logos_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'team-logos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'team-logos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 3. Public profiles projection table kept in sync via trigger so private profiles remain strict
create table if not exists public.public_profiles (
  id uuid primary key references public.profiles(id) on delete cascade,
  username text not null unique,
  pubg_player_name text,
  pubg_uid text,
  avatar_url text,
  bio text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists public_profiles_username_idx on public.public_profiles (username);

alter table public.public_profiles enable row level security;

drop policy if exists "public_profiles_select_all" on public.public_profiles;
create policy "public_profiles_select_all"
  on public.public_profiles for select
  to anon, authenticated
  using (true);

create or replace function public.sync_public_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.public_profiles where id = old.id;
    return old;
  end if;

  if new.profile_complete then
    insert into public.public_profiles (id, username, pubg_player_name, pubg_uid, avatar_url, bio, created_at, updated_at)
    values (new.id, new.username, new.pubg_player_name, new.pubg_uid, new.avatar_url, new.bio, new.created_at, new.updated_at)
    on conflict (id) do update
    set
      username = excluded.username,
      pubg_player_name = excluded.pubg_player_name,
      pubg_uid = excluded.pubg_uid,
      avatar_url = excluded.avatar_url,
      bio = excluded.bio,
      updated_at = excluded.updated_at;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_sync_public_profile on public.profiles;
create trigger profiles_sync_public_profile
  after insert or update or delete on public.profiles
  for each row execute function public.sync_public_profile();

-- Backfill existing complete profiles safely
insert into public.public_profiles (id, username, pubg_player_name, pubg_uid, avatar_url, bio, created_at, updated_at)
select id, username, pubg_player_name, pubg_uid, avatar_url, bio, created_at, updated_at
from public.profiles
where profile_complete = true
on conflict (id) do update
set
  username = excluded.username,
  pubg_player_name = excluded.pubg_player_name,
  pubg_uid = excluded.pubg_uid,
  avatar_url = excluded.avatar_url,
  bio = excluded.bio,
  updated_at = excluded.updated_at;

-- 4. Allow public read of teams and team_members for public /teams and tournament rosters
drop policy if exists "teams_public_read" on public.teams;
create policy "teams_public_read"
  on public.teams for select
  to anon, authenticated
  using (true);

drop policy if exists "team_members_public_read" on public.team_members;
create policy "team_members_public_read"
  on public.team_members for select
  to anon, authenticated
  using (true);

-- 5. Safe public participant listing for tournament details pages
create or replace function public.get_tournament_participants(p_tournament_id uuid)
returns table (
  registration_id uuid,
  registration_status text,
  reserved_slots integer,
  registered_at timestamptz,
  team_id uuid,
  team_name text,
  team_logo_url text,
  user_id uuid,
  username text,
  pubg_player_name text
)
language sql
stable
security definer
set search_path = ''
set row_security = 'off'
as $$
  select
    r.id as registration_id,
    r.registration_status,
    r.reserved_slots,
    r.registered_at,
    tm.id as team_id,
    tm.name as team_name,
    tm.logo_url as team_logo_url,
    pp.id as user_id,
    pp.username,
    pp.pubg_player_name
  from public.tournament_registrations r
  join public.tournaments t on t.id = r.tournament_id
  left join public.teams tm on tm.id = r.team_id
  left join public.public_profiles pp on pp.id = r.user_id
  where r.tournament_id = p_tournament_id
    and r.registration_status in ('pending', 'confirmed')
    and (t.status <> 'draft' or public.current_user_is_admin())
  order by r.registered_at asc;
$$;

grant execute on function public.get_tournament_participants(uuid) to anon, authenticated;
