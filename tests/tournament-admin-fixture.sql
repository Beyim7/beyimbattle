-- In-memory only. Synthetic tables and application RPC definitions from the reviewed schema.
alter table tournaments alter id set default gen_random_uuid(), add slug text unique, add description text, add entry_fee numeric, add prize_pool numeric, add total_slots int, add registered_slots int default 0, add map_name text, add match_type text, add registration_opens_at timestamptz, add registration_closes_at timestamptz, add tournament_starts_at timestamptz, add registration_status text, add manual_review boolean, add banner_url text, add rules text, add created_by uuid, add season text, add is_featured boolean, add prize_distribution jsonb, add scoring_rules jsonb, add updated_at timestamptz default now();
alter table tournament_registrations add paid_amount bigint default 0,add updated_at timestamptz;
alter table matches add foreign key(tournament_id) references tournaments(id) on delete cascade;
create table wallets(id uuid,user_id uuid,balance numeric);
create table wallet_transactions(transaction_type text,status text,reference text,amount numeric);
create table tournament_manual_coin_credits(tournament_id uuid);
create table leaderboard_entries(tournament_id uuid);
insert into user_roles values ('00000000-0000-0000-0000-000000000099','admin');
set test.uid='00000000-0000-0000-0000-000000000099';
set test.aal='aal2';
CREATE OR REPLACE FUNCTION public.admin_cancel_tournament(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.admin_save_tournament(p_id uuid, p_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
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

  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Pool operations require READ COMMITTED' USING ERRCODE='0A000';
  END IF;
  IF (p_data->>'prize_pool') IS NULL OR (p_data->>'prize_pool') !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'Whole nonnegative pool required' USING ERRCODE='22023';
  END IF;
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

    IF (p_data->>'prize_pool')::numeric < (
      SELECT coalesce(sum(w.amount::numeric),0) FROM public.wallet_transactions w
      WHERE w.transaction_type='prize' AND w.status='completed'
        AND w.reference LIKE 'prize:' || p_id::text || ':%'
    ) THEN
      RAISE EXCEPTION 'Pool below distributed amount' USING ERRCODE='23514';
    END IF;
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
$function$
;
