-- Migration 5: Platform settings, contact messages, notifications broadcast, and admin dashboard stats

create table if not exists public.platform_settings (
  id boolean primary key default true check (id),
  site_name text not null default 'BEYIM BATTLE ZONE',
  tagline text not null default 'Find your lobby. Bring your squad. Earn your place.',
  location_label text not null default 'ISLAMABAD, PAKISTAN',
  support_email text not null default 'support@beyimbattlezone.pk',
  support_phone text not null default '+92 300 0000000',
  discord_url text,
  featured_announcement text,
  default_rules text not null default 'Standard PUBG Mobile competitive rules apply. No emulators, no teaming, no cheats or third-party tools. Screen recording may be requested by tournament marshals.',
  maintenance_mode boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.platform_settings (id) values (true) on conflict (id) do nothing;

alter table public.platform_settings enable row level security;

drop policy if exists "platform_settings_public_read" on public.platform_settings;
create policy "platform_settings_public_read"
  on public.platform_settings for select
  to anon, authenticated
  using (true);

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  email text not null check (char_length(btrim(email)) between 5 and 160),
  subject text not null check (char_length(btrim(subject)) between 3 and 160),
  message text not null check (char_length(btrim(message)) between 10 and 4000),
  status text not null default 'new' check (status in ('new', 'in_review', 'resolved')),
  created_at timestamptz not null default now()
);

alter table public.contact_messages enable row level security;

drop policy if exists "contact_messages_admin_read" on public.contact_messages;
create policy "contact_messages_admin_read"
  on public.contact_messages for select
  to authenticated
  using ((select public.current_user_is_staff()));

drop policy if exists "contact_messages_admin_update" on public.contact_messages;
create policy "contact_messages_admin_update"
  on public.contact_messages for update
  to authenticated
  using ((select public.current_user_is_staff()))
  with check ((select public.current_user_is_staff()));

create or replace function public.admin_update_platform_settings(p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
begin
  if not public.current_user_is_super_admin() then
    raise exception 'Super Admin AAL2 access required for platform settings.' using errcode = '42501';
  end if;

  update public.platform_settings
  set
    site_name = coalesce(nullif(btrim(p_data->>'site_name'), ''), site_name),
    tagline = coalesce(nullif(btrim(p_data->>'tagline'), ''), tagline),
    location_label = coalesce(nullif(btrim(p_data->>'location_label'), ''), location_label),
    support_email = coalesce(nullif(btrim(p_data->>'support_email'), ''), support_email),
    support_phone = coalesce(nullif(btrim(p_data->>'support_phone'), ''), support_phone),
    discord_url = nullif(btrim(p_data->>'discord_url'), ''),
    featured_announcement = nullif(btrim(p_data->>'featured_announcement'), ''),
    default_rules = coalesce(nullif(btrim(p_data->>'default_rules'), ''), default_rules),
    maintenance_mode = coalesce((p_data->>'maintenance_mode')::boolean, maintenance_mode),
    updated_at = now(),
    updated_by = uid
  where id = true;

  insert into public.audit_logs (actor_id, action, target_type, metadata)
  values (uid, 'platform.settings_updated', 'platform_settings', jsonb_build_object('updated_by', uid));
end;
$$;

grant execute on function public.admin_update_platform_settings(jsonb) to authenticated;

create or replace function public.admin_broadcast_notification(
  p_title text,
  p_message text,
  p_type text default 'announcement',
  p_target_user_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
  v_count integer := 0;
  v_clean_title text := btrim(coalesce(p_title, ''));
  v_clean_msg text := btrim(coalesce(p_message, ''));
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;
  if char_length(v_clean_title) < 2 or char_length(v_clean_msg) < 2 then
    raise exception 'Title and message are required.' using errcode = '22023';
  end if;

  if p_target_user_id is not null then
    insert into public.notifications (user_id, title, message, notification_type)
    values (p_target_user_id, v_clean_title, v_clean_msg, p_type);
    v_count := 1;
  else
    insert into public.notifications (user_id, title, message, notification_type)
    select p.id, v_clean_title, v_clean_msg, p_type
    from public.profiles p
    where p.profile_complete = true;
    get diagnostics v_count = row_count;
  end if;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (uid, 'notification.broadcast', 'notification', p_target_user_id, jsonb_build_object('count', v_count, 'title', v_clean_title));

  return v_count;
end;
$$;

grant execute on function public.admin_broadcast_notification(text, text, text, uuid) to authenticated;

create or replace function public.admin_get_dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  v_total_users bigint;
  v_active_players bigint;
  v_total_tournaments bigint;
  v_upcoming_tournaments bigint;
  v_live_tournaments bigint;
  v_total_deposits bigint;
  v_pending_deposits bigint;
  v_pending_withdrawals bigint;
  v_entry_revenue bigint;
  v_refunds_and_prizes bigint;
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select count(*) into v_total_users from public.profiles;
  select count(*) into v_active_players from public.profiles where pubg_uid is not null and btrim(pubg_uid) <> '';
  select count(*) into v_total_tournaments from public.tournaments;
  select count(*) into v_upcoming_tournaments from public.tournaments where status in ('published', 'registration_open', 'registration_closed');
  select count(*) into v_live_tournaments from public.tournaments where status = 'ongoing';
  select coalesce(sum(amount), 0) into v_total_deposits from public.deposit_requests where status = 'approved';
  select count(*) into v_pending_deposits from public.deposit_requests where status = 'pending';
  select count(*) into v_pending_withdrawals from public.withdrawal_requests where status in ('pending', 'approved');
  select coalesce(sum(amount), 0) into v_entry_revenue from public.wallet_transactions where transaction_type = 'tournament_entry' and status = 'completed';
  select coalesce(sum(amount), 0) into v_refunds_and_prizes from public.wallet_transactions where transaction_type in ('refund', 'prize') and status = 'completed';

  return jsonb_build_object(
    'total_users', v_total_users,
    'active_players', v_active_players,
    'total_tournaments', v_total_tournaments,
    'upcoming_tournaments', v_upcoming_tournaments,
    'live_tournaments', v_live_tournaments,
    'total_deposits_pkr', v_total_deposits,
    'pending_deposits', v_pending_deposits,
    'pending_withdrawals', v_pending_withdrawals,
    'entry_fees_collected_pkr', v_entry_revenue,
    'platform_revenue_pkr', greatest(0, v_entry_revenue - v_refunds_and_prizes)
  );
end;
$$;

grant execute on function public.admin_get_dashboard_stats() to authenticated;
