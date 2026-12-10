-- Migration 3: Paid tournaments, atomic refunds, prize payouts, payout references, and super admin role governance

alter table public.tournaments
  add column if not exists season text not null default 'Season 1',
  add column if not exists is_featured boolean not null default false,
  add column if not exists prize_distribution jsonb not null default '[]'::jsonb,
  add column if not exists scoring_rules jsonb not null default '{"kill_points":1,"placement_points":{"1":15,"2":12,"3":10,"4":8,"5":6,"6":4,"7":2,"8":1}}'::jsonb;

alter table public.tournament_registrations
  add column if not exists paid_amount bigint not null default 0 check (paid_amount >= 0);

alter table public.withdrawal_requests
  add column if not exists payout_reference text;

alter table public.wallet_transactions
  drop constraint if exists wallet_transactions_transaction_type_check;

alter table public.wallet_transactions
  add constraint wallet_transactions_transaction_type_check
  check (transaction_type = any (array[
    'deposit'::text,
    'withdrawal'::text,
    'withdrawal_release'::text,
    'tournament_entry'::text,
    'prize'::text,
    'refund'::text,
    'reversal'::text,
    'adjustment'::text
  ]));

create unique index if not exists deposit_requests_method_tx_ref_active_idx
  on public.deposit_requests (payment_method, lower(btrim(transaction_reference)))
  where (status <> 'rejected');

create or replace function public.current_user_is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = 'off'
as $$
  select (select auth.uid()) is not null
     and coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
     and exists (
       select 1 from public.user_roles r
       where r.user_id = (select auth.uid())
         and r.role = 'super_admin'
     );
$$;

grant execute on function public.current_user_is_super_admin() to authenticated;

create or replace function public.super_admin_set_user_role(
  p_target_user_id uuid,
  p_role text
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
  if not public.current_user_is_super_admin() then
    raise exception 'Super Admin AAL2 access required.' using errcode = '42501';
  end if;
  if p_target_user_id = uid then
    raise exception 'Cannot modify your own role.' using errcode = '42501';
  end if;
  if p_role not in ('player', 'moderator', 'admin') then
    raise exception 'Invalid target role. Super Admin role can only be provisioned via database owner process.' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_target_user_id) then
    raise exception 'Target user not found.' using errcode = 'P0002';
  end if;

  -- Prevent modifying another super_admin via UI
  if exists (select 1 from public.user_roles where user_id = p_target_user_id and role = 'super_admin') then
    raise exception 'Super Admin role cannot be modified through application UI.' using errcode = '42501';
  end if;

  delete from public.user_roles where user_id = p_target_user_id;
  insert into public.user_roles (user_id, role) values (p_target_user_id, p_role);

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (uid, 'user_role.updated', 'user', p_target_user_id, jsonb_build_object('role', p_role));

  insert into public.notifications (user_id, title, message, notification_type)
  values (p_target_user_id, 'Account role updated', 'Your platform role was updated to ' || p_role || '.', 'account.role');
end;
$$;

grant execute on function public.super_admin_set_user_role(uuid, text) to authenticated;

create or replace function public.admin_save_tournament(p_id uuid, p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  id_out uuid;
  oldrow public.tournaments;
  cap int;
  st text;
  rs text;
  v_season text := coalesce(nullif(btrim(p_data->>'season'), ''), 'Season 1');
  v_featured boolean := coalesce((p_data->>'is_featured')::boolean, false);
  v_prize_dist jsonb := coalesce(p_data->'prize_distribution', '[]'::jsonb);
  v_scoring jsonb := coalesce(p_data->'scoring_rules', '{"kill_points":1,"placement_points":{"1":15,"2":12,"3":10,"4":8,"5":6,"6":4,"7":2,"8":1}}'::jsonb);
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_id is null then
    insert into public.tournaments (
      title, slug, description, tournament_type, entry_fee, prize_pool,
      total_slots, map_name, match_type, registration_opens_at,
      registration_closes_at, tournament_starts_at, status, registration_status,
      manual_review, banner_url, rules, created_by,
      season, is_featured, prize_distribution, scoring_rules
    )
    values (
      p_data->>'title',
      p_data->>'slug',
      p_data->>'description',
      p_data->>'tournament_type',
      coalesce(trunc((p_data->>'entry_fee')::numeric), 0),
      coalesce(trunc((p_data->>'prize_pool')::numeric), 0),
      (p_data->>'total_slots')::int,
      p_data->>'map_name',
      p_data->>'match_type',
      (p_data->>'registration_opens_at')::timestamptz,
      (p_data->>'registration_closes_at')::timestamptz,
      (p_data->>'tournament_starts_at')::timestamptz,
      coalesce(nullif(p_data->>'status', ''), 'draft'),
      coalesce(nullif(p_data->>'registration_status', ''), 'closed'),
      coalesce((p_data->>'manual_review')::boolean, false),
      nullif(p_data->>'banner_url', ''),
      coalesce(p_data->>'rules', ''),
      auth.uid(),
      v_season,
      v_featured,
      v_prize_dist,
      v_scoring
    )
    returning id into id_out;

    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (auth.uid(), 'tournament.created', 'tournament', id_out, '{}'::jsonb);
  else
    select * into oldrow from public.tournaments where id = p_id for update;
    if not found then
      raise exception 'Tournament not found' using errcode = 'P0002';
    end if;

    cap := (p_data->>'total_slots')::int;
    if cap < oldrow.registered_slots then
      raise exception 'Capacity below reserved registrations' using errcode = '23514';
    end if;

    st := coalesce(nullif(p_data->>'status', ''), oldrow.status);
    rs := coalesce(nullif(p_data->>'registration_status', ''), oldrow.registration_status);

    update public.tournaments
    set
      title = p_data->>'title',
      slug = p_data->>'slug',
      description = p_data->>'description',
      tournament_type = p_data->>'tournament_type',
      entry_fee = trunc((p_data->>'entry_fee')::numeric),
      prize_pool = trunc((p_data->>'prize_pool')::numeric),
      total_slots = cap,
      map_name = p_data->>'map_name',
      match_type = p_data->>'match_type',
      registration_opens_at = (p_data->>'registration_opens_at')::timestamptz,
      registration_closes_at = (p_data->>'registration_closes_at')::timestamptz,
      tournament_starts_at = (p_data->>'tournament_starts_at')::timestamptz,
      status = st,
      registration_status = rs,
      manual_review = coalesce((p_data->>'manual_review')::boolean, false),
      banner_url = nullif(p_data->>'banner_url', ''),
      rules = coalesce(p_data->>'rules', ''),
      season = v_season,
      is_featured = v_featured,
      prize_distribution = v_prize_dist,
      scoring_rules = v_scoring,
      updated_at = now()
    where id = p_id
    returning id into id_out;

    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (
      auth.uid(),
      case when st <> oldrow.status or rs <> oldrow.registration_status then 'tournament.state_changed' else 'tournament.edited' end,
      'tournament',
      id_out,
      jsonb_build_object('status', st, 'registration_status', rs)
    );
  end if;

  return id_out;
end;
$$;

create or replace function public.register_tournament(p_tournament_id uuid, p_team_id uuid default null)
returns public.tournament_registrations
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  v_user uuid := auth.uid();
  v_t public.tournaments;
  v_slots integer;
  v_fee bigint;
  v_reg public.tournament_registrations;
  v_previous public.tournament_registrations;
  v_has_previous boolean := false;
  v_wallet public.wallets%rowtype;
  v_new_status text;
  v_tx_ref text;
begin
  if v_user is null then
    raise exception 'Sign in to register' using errcode = '42501';
  end if;

  select * into v_t from public.tournaments where id = p_tournament_id for update;
  if not found then
    raise exception 'Tournament not found' using errcode = 'P0002';
  end if;

  if v_t.status <> 'registration_open'
     or v_t.registration_status <> 'open'
     or now() < v_t.registration_opens_at
     or now() >= v_t.registration_closes_at then
    raise exception 'Registration is not open' using errcode = 'P0001';
  end if;

  v_slots := case v_t.tournament_type when 'solo' then 1 when 'duo' then 2 else 4 end;
  v_fee := coalesce(trunc(v_t.entry_fee)::bigint, 0);

  if v_slots = 1 then
    if p_team_id is not null then
      raise exception 'Solo does not use a team' using errcode = '23514';
    end if;
    if exists (
      select 1 from public.profiles p
      where p.id = v_user and (p.pubg_uid is null or btrim(p.pubg_uid) = '')
    ) then
      raise exception 'Set your PUBG Mobile Character ID (UID) in your profile before registering' using errcode = '23514';
    end if;
  else
    if p_team_id is null or not exists (
      select 1 from public.teams where id = p_team_id and leader_id = v_user
    ) then
      raise exception 'Only the team captain can register a team' using errcode = '42501';
    end if;
    if (select count(*) from public.team_members where team_id = p_team_id) <> v_slots then
      raise exception 'Team roster size does not match the tournament format' using errcode = '23514';
    end if;
    if exists (
      select 1 from public.team_members tm
      left join public.profiles p on p.id = tm.user_id
      where tm.team_id = p_team_id and (p.pubg_uid is null or btrim(p.pubg_uid) = '')
    ) then
      raise exception 'All team players must have a PUBG UID in their profile' using errcode = '23514';
    end if;
    if exists (
      select 1 from public.tournament_registrations r
      join public.team_members oldm on oldm.team_id = r.team_id
      join public.team_members newm on newm.user_id = oldm.user_id
      where r.tournament_id = p_tournament_id
        and r.registration_status in ('pending', 'confirmed')
        and newm.team_id = p_team_id
    ) then
      raise exception 'A team player is already registered' using errcode = '23505';
    end if;
    if exists (
      select 1 from public.tournament_registrations r
      join public.team_members tm on tm.user_id = r.user_id
      where r.tournament_id = p_tournament_id
        and tm.team_id = p_team_id
        and r.registration_status in ('pending', 'confirmed')
    ) then
      raise exception 'A team member has an existing solo registration' using errcode = '23505';
    end if;
  end if;

  if exists (
    select 1 from public.tournament_registrations r
    where r.tournament_id = p_tournament_id
      and r.registration_status in ('pending', 'confirmed')
      and (
        r.user_id = v_user
        or (
          r.team_id is not null
          and exists (select 1 from public.team_members tm where tm.team_id = r.team_id and tm.user_id = v_user)
        )
      )
  ) then
    raise exception 'Already registered directly or as a team member' using errcode = '23505';
  end if;

  select * into v_previous
  from public.tournament_registrations
  where tournament_id = p_tournament_id and user_id = v_user
  for update;
  v_has_previous := found;

  if v_has_previous and v_previous.registration_status not in ('cancelled', 'rejected') then
    raise exception 'Already registered' using errcode = '23505';
  end if;

  if v_t.registered_slots + v_slots > v_t.total_slots then
    raise exception 'Tournament is full' using errcode = '23514';
  end if;

  if v_fee > 0 then
    insert into public.wallets (user_id) values (v_user) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_user for update;
    if (v_wallet.balance - v_wallet.reserved_balance) < v_fee then
      raise exception 'Insufficient wallet balance. Deposit PKR to register.' using errcode = '23514';
    end if;
    update public.wallets
    set balance = balance - v_fee, updated_at = now()
    where id = v_wallet.id;
  end if;

  v_new_status := case when v_t.manual_review then 'pending' else 'confirmed' end;

  if v_has_previous then
    update public.tournament_registrations
    set
      team_id = p_team_id,
      registration_status = v_new_status,
      reserved_slots = v_slots,
      paid_amount = v_fee,
      registered_at = now(),
      updated_at = now()
    where id = v_previous.id
    returning * into v_reg;
  else
    insert into public.tournament_registrations (
      tournament_id, user_id, team_id, registration_status, reserved_slots, paid_amount
    )
    values (p_tournament_id, v_user, p_team_id, v_new_status, v_slots, v_fee)
    returning * into v_reg;
  end if;

  if v_fee > 0 then
    v_tx_ref := 'entry:' || v_reg.id::text || ':' || replace(gen_random_uuid()::text, '-', '');
    insert into public.wallet_transactions (
      wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
      status, reference, description, processed_at
    )
    values (
      v_wallet.id, v_user, 'tournament_entry', v_fee, v_wallet.balance, v_wallet.balance - v_fee,
      'completed', v_tx_ref, 'Entry fee for ' || v_t.title, now()
    );
  end if;

  update public.tournaments
  set registered_slots = registered_slots + v_slots, updated_at = now()
  where id = p_tournament_id;

  insert into public.notifications (user_id, title, message, notification_type)
  values (
    v_user,
    case when v_new_status = 'confirmed' then 'Registration confirmed' else 'Registration submitted' end,
    'You are registered for ' || v_t.title || case when v_fee > 0 then ' (PKR ' || v_fee || ' paid).' else '.' end,
    'tournament.registration'
  );

  return v_reg;
end;
$$;

create or replace function public.cancel_tournament_registration(p_registration_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  v_r public.tournament_registrations;
  v_t public.tournaments;
  v_tournament_id uuid;
  v_wallet public.wallets%rowtype;
  v_uid uuid := (select auth.uid());
begin
  select tournament_id into v_tournament_id from public.tournament_registrations where id = p_registration_id;
  if not found then
    raise exception 'Registration not found.' using errcode = 'P0002';
  end if;

  select * into v_t from public.tournaments where id = v_tournament_id for update;
  if not found then
    raise exception 'Tournament not found.' using errcode = 'P0002';
  end if;

  select * into v_r from public.tournament_registrations where id = p_registration_id for update;
  if not found then
    raise exception 'Registration not found.' using errcode = 'P0002';
  end if;

  if v_r.user_id <> v_uid and not public.current_user_is_admin() then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;

  if v_r.registration_status not in ('pending', 'confirmed') then
    raise exception 'This registration cannot be cancelled.' using errcode = 'P0001';
  end if;

  if v_r.user_id = v_uid and not public.current_user_is_admin() and (
    now() >= v_t.registration_closes_at or v_t.status in ('ongoing', 'completed', 'cancelled')
  ) then
    raise exception 'Cancellation is no longer available.' using errcode = 'P0001';
  end if;

  if v_r.paid_amount > 0 then
    insert into public.wallets (user_id) values (v_r.user_id) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_r.user_id for update;

    update public.wallets
    set balance = balance + v_r.paid_amount, updated_at = now()
    where id = v_wallet.id;

    insert into public.wallet_transactions (
      wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
      status, reference, description, processed_at, processed_by
    )
    values (
      v_wallet.id, v_r.user_id, 'refund', v_r.paid_amount, v_wallet.balance, v_wallet.balance + v_r.paid_amount,
      'completed', 'refund:' || v_r.id::text || ':' || replace(gen_random_uuid()::text, '-', ''),
      'Refund for cancelled registration in ' || v_t.title, now(), v_uid
    );
  end if;

  update public.tournament_registrations
  set registration_status = 'cancelled', paid_amount = 0, updated_at = now()
  where id = p_registration_id;

  update public.tournaments
  set registered_slots = greatest(0, registered_slots - v_r.reserved_slots), updated_at = now()
  where id = v_tournament_id;

  insert into public.notifications (user_id, title, message, notification_type)
  values (
    v_r.user_id,
    'Registration cancelled',
    'Your registration for ' || v_t.title || ' was cancelled' || case when v_r.paid_amount > 0 then ' and PKR ' || v_r.paid_amount || ' was refunded.' else '.' end,
    'tournament.registration'
  );

  if public.current_user_is_admin() and v_r.user_id <> v_uid then
    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (v_uid, 'registration.cancelled', 'tournament', v_tournament_id, jsonb_build_object('registration_id', v_r.id, 'refunded', v_r.paid_amount));
  end if;
end;
$$;

create or replace function public.admin_set_registration(p_registration_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  v_r public.tournament_registrations;
  v_t public.tournaments;
  v_tournament_id uuid;
  v_wallet public.wallets%rowtype;
  v_uid uuid := (select auth.uid());
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;
  if p_status not in ('confirmed', 'rejected', 'cancelled') then
    raise exception 'Invalid registration status.' using errcode = '23514';
  end if;

  select tournament_id into v_tournament_id from public.tournament_registrations where id = p_registration_id;
  if not found then
    raise exception 'Registration not found.' using errcode = 'P0002';
  end if;

  select * into v_t from public.tournaments where id = v_tournament_id for update;
  if not found then
    raise exception 'Tournament not found.' using errcode = 'P0002';
  end if;

  select * into v_r from public.tournament_registrations where id = p_registration_id for update;
  if not found then
    raise exception 'Registration not found.' using errcode = 'P0002';
  end if;

  if v_r.registration_status in ('pending', 'confirmed') and p_status in ('rejected', 'cancelled') then
    update public.tournaments
    set registered_slots = greatest(0, registered_slots - v_r.reserved_slots)
    where id = v_tournament_id;

    if v_r.paid_amount > 0 then
      insert into public.wallets (user_id) values (v_r.user_id) on conflict (user_id) do nothing;
      select * into v_wallet from public.wallets where user_id = v_r.user_id for update;
      update public.wallets set balance = balance + v_r.paid_amount, updated_at = now() where id = v_wallet.id;
      insert into public.wallet_transactions (
        wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
        status, reference, description, processed_at, processed_by
      )
      values (
        v_wallet.id, v_r.user_id, 'refund', v_r.paid_amount, v_wallet.balance, v_wallet.balance + v_r.paid_amount,
        'completed', 'refund:' || v_r.id::text || ':' || replace(gen_random_uuid()::text, '-', ''),
        'Refund for ' || p_status || ' registration in ' || v_t.title, now(), v_uid
      );
    end if;

    update public.tournament_registrations
    set registration_status = p_status, paid_amount = 0, updated_at = now()
    where id = p_registration_id;
  elsif v_r.registration_status in ('rejected', 'cancelled') and p_status = 'confirmed' then
    if v_t.registered_slots + v_r.reserved_slots > v_t.total_slots then
      raise exception 'Tournament capacity is full.' using errcode = '23514';
    end if;
    update public.tournaments
    set registered_slots = registered_slots + v_r.reserved_slots
    where id = v_tournament_id;
    update public.tournament_registrations
    set registration_status = p_status, updated_at = now()
    where id = p_registration_id;
  else
    update public.tournament_registrations
    set registration_status = p_status, updated_at = now()
    where id = p_registration_id;
  end if;

  insert into public.notifications (user_id, title, message, notification_type)
  values (
    v_r.user_id,
    'Registration ' || p_status,
    'Your registration for ' || v_t.title || ' is now ' || p_status || '.',
    'tournament.registration'
  );

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (v_uid, 'registration.' || p_status, 'tournament', v_tournament_id, jsonb_build_object('registration_id', p_registration_id));
end;
$$;

create or replace function public.admin_cancel_tournament(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  v_t public.tournaments;
  v_reg record;
  v_wallet public.wallets%rowtype;
  v_uid uuid := auth.uid();
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into v_t from public.tournaments where id = p_id for update;
  if not found then
    raise exception 'Tournament not found' using errcode = 'P0002';
  end if;

  -- Refund all active paid registrations atomically
  for v_reg in
    select * from public.tournament_registrations
    where tournament_id = p_id
      and registration_status in ('pending', 'confirmed')
    for update
  loop
    if v_reg.paid_amount > 0 then
      insert into public.wallets (user_id) values (v_reg.user_id) on conflict (user_id) do nothing;
      select * into v_wallet from public.wallets where user_id = v_reg.user_id for update;
      update public.wallets set balance = balance + v_reg.paid_amount, updated_at = now() where id = v_wallet.id;
      insert into public.wallet_transactions (
        wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
        status, reference, description, processed_at, processed_by
      )
      values (
        v_wallet.id, v_reg.user_id, 'refund', v_reg.paid_amount, v_wallet.balance, v_wallet.balance + v_reg.paid_amount,
        'completed', 'cancel-refund:' || v_reg.id::text || ':' || replace(gen_random_uuid()::text, '-', ''),
        'Tournament cancelled refund: ' || v_t.title, now(), v_uid
      );
    end if;

    update public.tournament_registrations
    set registration_status = 'cancelled', paid_amount = 0, updated_at = now()
    where id = v_reg.id;

    insert into public.notifications (user_id, title, message, notification_type)
    values (
      v_reg.user_id,
      'Tournament cancelled',
      v_t.title || ' was cancelled.' || case when v_reg.paid_amount > 0 then ' PKR ' || v_reg.paid_amount || ' has been refunded to your wallet.' else '' end,
      'tournament.cancelled'
    );
  end loop;

  update public.tournaments
  set status = 'cancelled', registration_status = 'closed', registered_slots = 0, updated_at = now()
  where id = p_id;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (v_uid, 'tournament.cancelled', 'tournament', p_id, '{}'::jsonb);
end;
$$;

drop function if exists public.admin_review_withdrawal(uuid, text, text);
create or replace function public.admin_review_withdrawal(
  p_id uuid,
  p_action text,
  p_note text default null,
  p_payout_reference text default null
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  r public.withdrawal_requests%rowtype;
  w public.wallets%rowtype;
  uid uuid := auth.uid();
  before_balance bigint;
  clean_ref text := nullif(btrim(coalesce(p_payout_reference, '')), '');
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;
  if p_action not in ('approve', 'reject', 'complete') then
    raise exception 'Invalid action.' using errcode = '22023';
  end if;

  select * into r from public.withdrawal_requests where id = p_id for update;
  if not found then
    raise exception 'Withdrawal not found.' using errcode = 'P0002';
  end if;

  select * into w from public.wallets where user_id = r.user_id for update;

  if p_action = 'approve' then
    if r.status <> 'pending' then
      raise exception 'Only pending withdrawals can be approved.' using errcode = '40001';
    end if;
    update public.withdrawal_requests
    set status = 'approved', admin_note = nullif(btrim(p_note), ''), reviewed_by = uid, reviewed_at = now()
    where id = p_id;
  elsif p_action = 'reject' then
    if r.status not in ('pending', 'approved') then
      raise exception 'Withdrawal cannot be rejected in its current state.' using errcode = '40001';
    end if;
    update public.wallets
    set reserved_balance = reserved_balance - r.amount, updated_at = now()
    where id = w.id and reserved_balance >= r.amount;
    if not found then
      raise exception 'Reserved funds are inconsistent.' using errcode = '23514';
    end if;
    before_balance := w.balance;
    update public.withdrawal_requests
    set status = 'rejected', admin_note = nullif(btrim(p_note), ''), reviewed_by = uid, reviewed_at = now()
    where id = p_id;
    insert into public.wallet_transactions (
      wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
      status, reference, description, processed_at, processed_by
    )
    values (
      w.id, r.user_id, 'withdrawal_release', r.amount, before_balance, before_balance,
      'released', 'release:' || p_id::text, 'Withdrawal reservation released', now(), uid
    );
  else
    if r.status <> 'approved' then
      raise exception 'Only approved withdrawals can be marked completed after manual payment.' using errcode = '40001';
    end if;
    if clean_ref is null or char_length(clean_ref) < 3 then
      raise exception 'Payment reference is required when marking withdrawal paid.' using errcode = '22023';
    end if;
    if w.balance < r.amount or w.reserved_balance < r.amount then
      raise exception 'Reserved funds are inconsistent.' using errcode = '23514';
    end if;
    update public.wallets
    set balance = balance - r.amount, reserved_balance = reserved_balance - r.amount, updated_at = now()
    where id = w.id;
    update public.withdrawal_requests
    set
      status = 'completed',
      completed_at = now(),
      completed_by = uid,
      payout_reference = clean_ref,
      admin_note = coalesce(nullif(btrim(p_note), ''), admin_note)
    where id = p_id;
    insert into public.wallet_transactions (
      wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
      status, reference, description, processed_at, processed_by
    )
    values (
      w.id, r.user_id, 'withdrawal', r.amount, w.balance, w.balance - r.amount,
      'completed', 'withdrawal-completed:' || p_id::text,
      'Manually paid withdrawal (Ref: ' || clean_ref || ')', now(), uid
    );
  end if;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    uid,
    'payment.withdrawal.' || case p_action when 'approve' then 'approved' when 'reject' then 'rejected' else 'completed' end,
    'withdrawal',
    p_id,
    jsonb_build_object('amount', r.amount, 'note', nullif(btrim(p_note), ''), 'payout_reference', clean_ref)
  );

  insert into public.notifications (user_id, title, message, notification_type)
  values (
    r.user_id,
    case p_action when 'approve' then 'Withdrawal approved' when 'complete' then 'Withdrawal paid' else 'Withdrawal rejected' end,
    'Your PKR ' || r.amount || ' withdrawal is ' ||
    case p_action
      when 'approve' then 'approved for manual payment; funds remain reserved.'
      when 'complete' then 'marked paid (Ref: ' || clean_ref || ').'
      else 'rejected and reserved funds released.'
    end,
    'wallet.withdrawal'
  );
end;
$$;

grant execute on function public.admin_review_withdrawal(uuid, text, text, text) to authenticated;

create or replace function public.admin_distribute_prizes(
  p_tournament_id uuid,
  p_payouts jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
  v_t public.tournaments%rowtype;
  item jsonb;
  v_target_user uuid;
  v_amount bigint;
  v_rank text;
  v_ref text;
  v_wallet public.wallets%rowtype;
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select * into v_t from public.tournaments where id = p_tournament_id for update;
  if not found then
    raise exception 'Tournament not found.' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_payouts) <> 'array' then
    raise exception 'Payouts must be an array.' using errcode = '22023';
  end if;

  for item in select * from jsonb_array_elements(p_payouts)
  loop
    v_target_user := (item->>'user_id')::uuid;
    v_amount := (item->>'amount')::bigint;
    v_rank := coalesce(nullif(btrim(item->>'rank_label'), ''), 'Winner');

    if v_amount is null or v_amount <= 0 then
      raise exception 'Prize amount must be positive.' using errcode = '22023';
    end if;

    v_ref := 'prize:' || p_tournament_id::text || ':' || v_target_user::text || ':' || lower(regexp_replace(v_rank, '[^a-zA-Z0-9_-]', '', 'g'));
    if exists (select 1 from public.wallet_transactions where reference = v_ref) then
      raise exception 'Prize already distributed for % (%).', v_target_user, v_rank using errcode = '23505';
    end if;

    insert into public.wallets (user_id) values (v_target_user) on conflict (user_id) do nothing;
    select * into v_wallet from public.wallets where user_id = v_target_user for update;

    update public.wallets set balance = balance + v_amount, updated_at = now() where id = v_wallet.id;

    insert into public.wallet_transactions (
      wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
      status, reference, description, processed_at, processed_by
    )
    values (
      v_wallet.id, v_target_user, 'prize', v_amount, v_wallet.balance, v_wallet.balance + v_amount,
      'completed', v_ref, v_rank || ' prize for ' || v_t.title, now(), uid
    );

    insert into public.notifications (user_id, title, message, notification_type)
    values (
      v_target_user,
      'Prize credited',
      'PKR ' || v_amount || ' (' || v_rank || ') from ' || v_t.title || ' was credited to your wallet.',
      'wallet.prize'
    );
  end loop;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (uid, 'tournament.prizes_distributed', 'tournament', p_tournament_id, jsonb_build_object('payouts', p_payouts));
end;
$$;

grant execute on function public.admin_distribute_prizes(uuid, jsonb) to authenticated;

create or replace function public.admin_adjust_wallet(
  p_target_user_id uuid,
  p_amount bigint,
  p_direction text,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $$
declare
  uid uuid := auth.uid();
  w public.wallets%rowtype;
  clean_reason text := btrim(coalesce(p_reason, ''));
  new_bal bigint;
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount must be positive.' using errcode = '22023';
  end if;
  if p_direction not in ('credit', 'reversal') then
    raise exception 'Invalid adjustment direction.' using errcode = '22023';
  end if;
  if char_length(clean_reason) < 4 then
    raise exception 'Reason is required for audit trail.' using errcode = '22023';
  end if;

  insert into public.wallets (user_id) values (p_target_user_id) on conflict (user_id) do nothing;
  select * into w from public.wallets where user_id = p_target_user_id for update;

  if p_direction = 'credit' then
    new_bal := w.balance + p_amount;
  else
    if (w.balance - w.reserved_balance) < p_amount then
      raise exception 'Available balance too low for reversal.' using errcode = '23514';
    end if;
    new_bal := w.balance - p_amount;
  end if;

  update public.wallets set balance = new_bal, updated_at = now() where id = w.id;

  insert into public.wallet_transactions (
    wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
    status, reference, description, processed_at, processed_by
  )
  values (
    w.id,
    p_target_user_id,
    case when p_direction = 'credit' then 'adjustment' else 'reversal' end,
    p_amount,
    w.balance,
    new_bal,
    'completed',
    p_direction || ':' || replace(gen_random_uuid()::text, '-', ''),
    clean_reason,
    now(),
    uid
  );

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    uid,
    'wallet.' || p_direction,
    'wallet',
    w.id,
    jsonb_build_object('target_user_id', p_target_user_id, 'amount', p_amount, 'reason', clean_reason)
  );

  insert into public.notifications (user_id, title, message, notification_type)
  values (
    p_target_user_id,
    case when p_direction = 'credit' then 'Wallet credited' else 'Wallet reversal applied' end,
    'PKR ' || p_amount || ' ' || case when p_direction = 'credit' then 'added to' else 'reversed from' end || ' your wallet: ' || clean_reason,
    'wallet.adjustment'
  );
end;
$$;

grant execute on function public.admin_adjust_wallet(uuid, bigint, text, text) to authenticated;
