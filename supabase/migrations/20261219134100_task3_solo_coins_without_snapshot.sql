-- DRAFT - NOT APPLIED. Do not run on Production without explicit approval.
-- Task 3 fix: solo registrations could never receive manual tournament Coins because
-- admin_add_tournament_coins demanded a roster snapshot before reaching its solo-user rule.
-- Solo registrations created before the snapshot trigger existed have no snapshot at all.
--
-- Changes (everything else in the function is byte-for-byte the reviewed Task 3 version):
--   * team_id IS NULL  -> solo path: tournament must be 'solo', reserved_slots = 1, and the
--                         recipient must be the registered user. No snapshot is consulted.
--   * team_id NOT NULL -> the existing snapshot checks, unchanged and still fail-closed.
-- Unchanged on purpose: admin AAL2 gate, amount validation, confirmed-only rule, advisory lock,
-- one-credit-per-player-per-tournament, wallet row lock, ledger/audit/notification inserts, the
-- tournament-payout reference namespace (keeps awards out of reconciliation), and grants.
-- Requires 20261219133943 and 20261219134032 to be applied. Signature is unchanged.
BEGIN;

CREATE OR REPLACE FUNCTION public.admin_add_tournament_coins(
  p_tournament_id uuid,
  p_registration_id uuid,
  p_recipient_user_id uuid,
  p_amount numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_registration public.tournament_registrations%ROWTYPE;
  v_snapshot public.tournament_registration_roster_snapshots%ROWTYPE;
  v_snapshot_member_count integer;
  v_snapshot_has_captain boolean;
  v_snapshot_has_recipient boolean;
  v_tournament_type text;
  v_credit public.tournament_manual_coin_credits%ROWTYPE;
  v_wallet public.wallets%ROWTYPE;
  v_amount bigint;
  v_balance_after bigint;
  v_credit_id uuid := gen_random_uuid();
  v_reference text;
  v_wallet_transaction_id uuid;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.current_user_is_admin()
     OR coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'Admin AAL2 access required.' USING ERRCODE = '42501';
  END IF;

  IF p_amount IS NULL
     OR p_amount <> trunc(p_amount)
     OR p_amount < 1
     OR p_amount > 9007199254740991::numeric THEN
    RAISE EXCEPTION 'Coins amount must be a positive safe whole number.' USING ERRCODE = '22023';
  END IF;
  v_amount := p_amount::bigint;

  SELECT r.* INTO v_registration
  FROM public.tournament_registrations AS r
  WHERE r.id = p_registration_id
    AND r.tournament_id = p_tournament_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration was not found in this tournament.' USING ERRCODE = 'P0002';
  END IF;
  IF v_registration.registration_status IS DISTINCT FROM 'confirmed' THEN
    RAISE EXCEPTION 'Only confirmed tournament registrations can receive Coins.' USING ERRCODE = '22023';
  END IF;

  IF v_registration.team_id IS NULL THEN
    -- Solo path. A solo registration has no roster: its own user_id is the exact registered
    -- identity (active registration identity is immutable). No snapshot is required, and the
    -- live team_members table is never consulted. Fail closed if a team-less registration
    -- sits in a non-solo tournament, because its roster would then be unknown.
    SELECT t.tournament_type INTO v_tournament_type
    FROM public.tournaments AS t
    WHERE t.id = p_tournament_id;
    IF v_tournament_type IS DISTINCT FROM 'solo' OR v_registration.reserved_slots IS DISTINCT FROM 1 THEN
      RAISE EXCEPTION 'A registration without a team can only receive Coins in a solo tournament.' USING ERRCODE = '42501';
    END IF;
    IF p_recipient_user_id IS DISTINCT FROM v_registration.user_id THEN
      RAISE EXCEPTION 'A solo registration may only award Coins to its registered user.' USING ERRCODE = '42501';
    END IF;
  ELSE
    -- Team path: unchanged. Requires the immutable registration-time roster snapshot.
    SELECT s.* INTO v_snapshot
    FROM public.tournament_registration_roster_snapshots AS s
    WHERE s.registration_id = p_registration_id
    ORDER BY s.attempt_number DESC
    LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No immutable roster snapshot exists for this registration.' USING ERRCODE = '42501';
    END IF;

    IF v_snapshot.registration_id IS DISTINCT FROM p_registration_id
       OR v_snapshot.tournament_id IS DISTINCT FROM p_tournament_id
       OR v_snapshot.team_id IS DISTINCT FROM v_registration.team_id
       OR v_snapshot.captain_user_id IS DISTINCT FROM v_registration.user_id THEN
      RAISE EXCEPTION 'Latest roster snapshot identity does not match the requested registration.' USING ERRCODE = '42501';
    END IF;

    SELECT count(*)::integer,
           coalesce(bool_or(sm.user_id = v_registration.user_id), false),
           coalesce(bool_or(sm.user_id = p_recipient_user_id), false)
    INTO v_snapshot_member_count, v_snapshot_has_captain, v_snapshot_has_recipient
    FROM public.tournament_registration_roster_snapshot_members AS sm
    WHERE sm.snapshot_id = v_snapshot.id;

    IF v_snapshot_member_count <> v_registration.reserved_slots THEN
      RAISE EXCEPTION 'Latest roster snapshot is incomplete: member count does not match reserved slots.' USING ERRCODE = '23514';
    END IF;
    IF NOT v_snapshot_has_captain THEN
      RAISE EXCEPTION 'Latest roster snapshot is invalid: registration captain is missing.' USING ERRCODE = '23514';
    END IF;
    IF NOT v_snapshot_has_recipient THEN
      RAISE EXCEPTION 'Selected player is not present in the latest captured roster.' USING ERRCODE = '42501';
    END IF;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      p_tournament_id::text || ':' || p_recipient_user_id::text,
      0
    )
  );

  SELECT c.* INTO v_credit
  FROM public.tournament_manual_coin_credits AS c
  WHERE c.tournament_id = p_tournament_id
    AND c.recipient_user_id = p_recipient_user_id;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'already_credited',
      'credit_id', v_credit.id,
      'amount', v_credit.amount,
      'wallet_transaction_id', v_credit.wallet_transaction_id,
      'reference', (SELECT wt.reference FROM public.wallet_transactions AS wt WHERE wt.id = v_credit.wallet_transaction_id)
    );
  END IF;

  INSERT INTO public.wallets (user_id)
  VALUES (p_recipient_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT w.* INTO STRICT v_wallet
  FROM public.wallets AS w
  WHERE w.user_id = p_recipient_user_id
  FOR UPDATE;

  IF v_wallet.balance < 0
     OR v_wallet.balance > 9007199254740991::bigint - v_amount THEN
    RAISE EXCEPTION 'Credit would exceed the safe wallet balance limit.' USING ERRCODE = '22003';
  END IF;
  v_balance_after := v_wallet.balance + v_amount;

  UPDATE public.wallets
  SET balance = v_balance_after,
      updated_at = now()
  WHERE id = v_wallet.id;

  v_reference := 'tournament-payout:manual-coins:' || v_credit_id::text;
  INSERT INTO public.wallet_transactions (
    wallet_id,
    user_id,
    transaction_type,
    amount,
    balance_before,
    balance_after,
    status,
    reference,
    description,
    processed_at,
    processed_by
  ) VALUES (
    v_wallet.id,
    p_recipient_user_id,
    'prize',
    v_amount,
    v_wallet.balance,
    v_balance_after,
    'completed',
    v_reference,
    'Manual tournament Coins award',
    now(),
    v_actor_id
  ) RETURNING id INTO v_wallet_transaction_id;

  INSERT INTO public.tournament_manual_coin_credits (
    id, tournament_id, registration_id, recipient_user_id, amount, status,
    wallet_transaction_id, created_by
  ) VALUES (
    v_credit_id, p_tournament_id, p_registration_id, p_recipient_user_id, v_amount, 'credited',
    v_wallet_transaction_id, v_actor_id
  );

  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, metadata)
  VALUES (
    v_actor_id,
    'tournament.manual_coins_credited',
    'user',
    p_recipient_user_id,
    jsonb_build_object(
      'tournament_id', p_tournament_id,
      'registration_id', p_registration_id,
      'amount', v_amount,
      'wallet_transaction_id', v_wallet_transaction_id,
      'reference', v_reference
    )
  );

  INSERT INTO public.notifications (user_id, title, message, notification_type)
  VALUES (
    p_recipient_user_id,
    'Tournament Coins added',
    v_amount::text || ' Coins (PKR ' || v_amount::text || ') were added to your wallet.',
    'wallet.prize'
  );

  RETURN jsonb_build_object(
    'status', 'credited',
    'credit_id', v_credit_id,
    'amount', v_amount,
    'wallet_transaction_id', v_wallet_transaction_id,
    'reference', v_reference,
    'balance_after', v_balance_after
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_add_tournament_coins(uuid, uuid, uuid, numeric)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_add_tournament_coins(uuid, uuid, uuid, numeric)
  TO authenticated;

COMMIT;
