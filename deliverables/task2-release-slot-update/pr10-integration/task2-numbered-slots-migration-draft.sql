-- DRAFT ONLY — Task 2 numbered tournament slots.
-- This draft is intentionally outside supabase/migrations and MUST NOT be applied yet.
-- Production target mapping and a safe migration cutover remain unresolved.
-- No prize payout, Muhall, reconciliation, roster-snapshot, or Task 3 objects are included.

BEGIN;

ALTER TABLE public.tournament_registrations
  ADD COLUMN IF NOT EXISTS slot_number integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tournament_registrations'::regclass
      AND conname = 'tournament_registrations_slot_number_positive'
  ) THEN
    ALTER TABLE public.tournament_registrations
      ADD CONSTRAINT tournament_registrations_slot_number_positive
      CHECK (slot_number IS NULL OR slot_number > 0);
  END IF;
END;
$$;

-- Fail closed before backfilling if existing seat counters or roster sizes do not
-- support an unambiguous slot number assignment. Nothing below rewrites registration,
-- payment, or wallet history.
DO $$
DECLARE
  v_problem record;
BEGIN
  SELECT t.id, t.title, t.tournament_type, t.total_slots, t.registered_slots,
         count(r.id) FILTER (WHERE r.registration_status IN ('pending','confirmed')) AS active_rows,
         coalesce(sum(r.reserved_slots) FILTER (WHERE r.registration_status IN ('pending','confirmed')), 0) AS active_reserved
  INTO v_problem
  FROM public.tournaments t
  LEFT JOIN public.tournament_registrations r ON r.tournament_id = t.id
  GROUP BY t.id, t.title, t.tournament_type, t.total_slots, t.registered_slots
  HAVING CASE t.tournament_type WHEN 'solo' THEN 1 WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 ELSE 0 END = 0
      OR t.total_slots <= 0
      OR t.registered_slots <> coalesce(sum(r.reserved_slots) FILTER (WHERE r.registration_status IN ('pending','confirmed')), 0)
      OR coalesce(sum(r.reserved_slots) FILTER (WHERE r.registration_status IN ('pending','confirmed')), 0)
           <> count(r.id) FILTER (WHERE r.registration_status IN ('pending','confirmed'))
              * CASE t.tournament_type WHEN 'solo' THEN 1 WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 ELSE 0 END
      OR count(r.id) FILTER (WHERE r.registration_status IN ('pending','confirmed'))
           > floor(t.total_slots::numeric /
              nullif(CASE t.tournament_type WHEN 'solo' THEN 1 WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 ELSE 0 END, 0));

  IF FOUND THEN
    RAISE EXCEPTION 'Cannot backfill tournament % (%): format %, total player slots %, registered player slots %, active registrations %, reserved players %. Reconcile manually; no registration rows were changed.',
      v_problem.id, v_problem.title, v_problem.tournament_type, v_problem.total_slots,
      v_problem.registered_slots, v_problem.active_rows, v_problem.active_reserved
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tournament_registrations r
    JOIN public.tournaments t ON t.id = r.tournament_id
    WHERE r.registration_status IN ('pending','confirmed')
      AND r.reserved_slots IS DISTINCT FROM
        CASE t.tournament_type WHEN 'solo' THEN 1 WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 END
  ) THEN
    RAISE EXCEPTION 'Active registration player counts do not match tournament format; manual reconciliation is required.'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tournament_registrations
    WHERE registration_status IN ('pending','confirmed') AND slot_number IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Active slot_number values already exist. Review them before running this backfill.'
      USING ERRCODE = '23514';
  END IF;
END;
$$;

-- Existing active registrations receive stable lobby numbers, ordered by their
-- registration timestamp and then UUID. Number of lobby slots is derived from the
-- tournament's configured player capacity and Solo/Duo/Squad roster size.
WITH ranked AS (
  SELECT r.id,
         row_number() OVER (
           PARTITION BY r.tournament_id ORDER BY r.registered_at, r.id
         )::integer AS assigned_slot
  FROM public.tournament_registrations r
  WHERE r.registration_status IN ('pending','confirmed')
)
UPDATE public.tournament_registrations r
SET slot_number = ranked.assigned_slot
FROM ranked
WHERE ranked.id = r.id;

CREATE UNIQUE INDEX IF NOT EXISTS tournament_registrations_active_slot_unique
  ON public.tournament_registrations (tournament_id, slot_number)
  WHERE registration_status IN ('pending','confirmed') AND slot_number IS NOT NULL;

-- Transaction-scoped, one-use authorization for the Release Slot trigger bypass.
-- API roles cannot read or write this table; only postgres-owned SECURITY DEFINER code can.
CREATE TABLE IF NOT EXISTS public.tournament_slot_release_authorizations (
  transaction_id bigint NOT NULL,
  registration_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  PRIMARY KEY (transaction_id, registration_id)
);
ALTER TABLE public.tournament_slot_release_authorizations OWNER TO postgres;
ALTER TABLE public.tournament_slot_release_authorizations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tournament_slot_release_authorizations FROM PUBLIC, anon, authenticated, service_role;

-- Active registrations normally reserve one valid lobby slot. The dedicated admin
-- release RPC may leave an active registration unassigned without changing its status.
CREATE OR REPLACE FUNCTION public.enforce_active_tournament_slot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $$
DECLARE
  v_t public.tournaments%ROWTYPE;
  v_roster_size integer;
  v_capacity integer;
  v_selected_slot integer;
  v_candidate integer;
  v_slot_context text;
  v_admin_context text;
BEGIN
  IF NEW.registration_status NOT IN ('pending','confirmed') THEN
    NEW.slot_number := NULL;
    RETURN NEW;
  END IF;
  SELECT * INTO v_t FROM public.tournaments WHERE id = NEW.tournament_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tournament not found.' USING ERRCODE = '23503';
  END IF;
  v_roster_size := CASE v_t.tournament_type WHEN 'solo' THEN 1 WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 ELSE 0 END;
  IF v_roster_size = 0 OR v_t.total_slots < v_roster_size THEN
    RAISE EXCEPTION 'Tournament format/capacity cannot provide a lobby slot.' USING ERRCODE = '23514';
  END IF;
  IF NEW.reserved_slots IS DISTINCT FROM v_roster_size THEN
    RAISE EXCEPTION 'Registration player count does not match the tournament format.' USING ERRCODE = '23514';
  END IF;
  v_capacity := floor(v_t.total_slots::numeric / v_roster_size);
  v_slot_context := current_setting('app.tournament_selected_slot', true);
  v_admin_context := current_setting('app.tournament_admin_slot_assignment', true);

  -- Active NULL slots remain valid. Unrelated updates and status transitions preserve
  -- the unassigned state; clearing an assigned slot requires the authorized release RPC.
  IF TG_OP = 'UPDATE' AND NEW.slot_number IS NULL THEN
    IF OLD.slot_number IS NULL THEN
      IF NEW.tournament_id IS DISTINCT FROM OLD.tournament_id THEN
        RAISE EXCEPTION 'An unassigned active registration cannot be moved between tournaments.' USING ERRCODE = '42501';
      END IF;
      RETURN NEW;
    END IF;
    IF public.current_user_is_admin()
       AND coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
       AND NEW.tournament_id = OLD.tournament_id
       AND NEW.registration_status = OLD.registration_status THEN
      DELETE FROM public.tournament_slot_release_authorizations
      WHERE transaction_id = txid_current()
        AND registration_id = OLD.id
        AND actor_id = auth.uid();
      IF FOUND THEN RETURN NEW; END IF;
    END IF;
    RAISE EXCEPTION 'Active registrations may only release a slot through the authorized admin RPC.' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' AND NEW.slot_number IS NULL THEN
    v_selected_slot := nullif(v_slot_context, '')::integer;
    IF v_selected_slot IS NOT NULL THEN
      NEW.slot_number := v_selected_slot;
    ELSIF public.current_user_is_admin() THEN
      SELECT candidate INTO v_candidate
      FROM generate_series(1, v_capacity) candidate
      WHERE NOT EXISTS (
        SELECT 1 FROM public.tournament_registrations active
        WHERE active.tournament_id = NEW.tournament_id
          AND active.registration_status IN ('pending','confirmed')
          AND active.slot_number = candidate
          AND active.id IS DISTINCT FROM NEW.id
      )
      ORDER BY candidate LIMIT 1;
      NEW.slot_number := v_candidate;
    ELSE
      RAISE EXCEPTION 'Player registrations must use the guarded slot registration RPC.' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- An active unassigned registration still consumes its reserved player capacity.
  IF NEW.slot_number IS NULL THEN RETURN NEW; END IF;
  IF NEW.slot_number < 1 OR NEW.slot_number > v_capacity THEN
    RAISE EXCEPTION 'Lobby slot is outside the tournament capacity.' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' AND NOT public.current_user_is_admin()
     AND v_slot_context IS DISTINCT FROM NEW.slot_number::text THEN
    RAISE EXCEPTION 'Player registrations must use the guarded slot registration RPC.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.slot_number IS DISTINCT FROM OLD.slot_number
     AND v_slot_context IS DISTINCT FROM NEW.slot_number::text
     AND NOT (v_admin_context = 'on' AND public.current_user_is_admin() AND coalesce(auth.jwt() ->> 'aal', '') = 'aal2') THEN
    RAISE EXCEPTION 'Lobby slots may only be changed through an authorized registration workflow.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tournament_registrations active
    WHERE active.tournament_id = NEW.tournament_id
      AND active.registration_status IN ('pending','confirmed')
      AND active.slot_number = NEW.slot_number
      AND active.id IS DISTINCT FROM NEW.id
  ) THEN
    RAISE EXCEPTION 'Lobby slot % is no longer available.', NEW.slot_number USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION public.enforce_active_tournament_slot() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.enforce_active_tournament_slot() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.tournament_registrations'::regclass
      AND tgname = 'tournament_registrations_enforce_slot'
      AND NOT tgisinternal
      AND tgfoid <> 'public.enforce_active_tournament_slot()'::regprocedure
  ) THEN
    RAISE EXCEPTION 'Conflicting tournament_registrations_enforce_slot trigger; manual review required.';
  END IF;
END;
$$;
DROP TRIGGER IF EXISTS tournament_registrations_enforce_slot ON public.tournament_registrations;
CREATE TRIGGER tournament_registrations_enforce_slot
  BEFORE INSERT OR UPDATE OF tournament_id, registration_status, slot_number
  ON public.tournament_registrations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_active_tournament_slot();

-- Publicly expose only slot numbers and availability, never participant identities.
CREATE OR REPLACE FUNCTION public.get_tournament_slot_availability(p_tournament_id uuid)
RETURNS TABLE(slot_number integer, is_available boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $$
  SELECT slots.slot_number::integer,
         NOT EXISTS (
           SELECT 1 FROM public.tournament_registrations r
           WHERE r.tournament_id = t.id
             AND r.registration_status IN ('pending','confirmed')
             AND r.slot_number = slots.slot_number
         )
         AND t.registered_slots + roster.size <= t.total_slots AS is_available
  FROM public.tournaments t
  CROSS JOIN LATERAL (
    SELECT CASE t.tournament_type WHEN 'solo' THEN 1 WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 ELSE 0 END AS size
  ) roster
  CROSS JOIN LATERAL generate_series(
    1, floor(t.total_slots::numeric / nullif(roster.size, 0))::integer
  ) slots(slot_number)
  WHERE t.id = p_tournament_id
  ORDER BY slots.slot_number;
$$;
ALTER FUNCTION public.get_tournament_slot_availability(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_tournament_slot_availability(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_tournament_slot_availability(uuid) TO anon, authenticated;

-- Slot-aware replacement for the existing registration RPC. The tournament row lock
-- serializes all registrations for this tournament through slot validation, wallet debit,
-- registration write, and capacity-counter update. The partial unique index is a final
-- database-level duplicate guard.
CREATE OR REPLACE FUNCTION public.register_tournament_with_slot(
  p_tournament_id uuid,
  p_team_id uuid DEFAULT NULL,
  p_slot_number integer DEFAULT NULL
)
RETURNS public.tournament_registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_t public.tournaments%ROWTYPE;
  v_roster_size integer;
  v_capacity integer;
  v_fee bigint;
  v_reg public.tournament_registrations%ROWTYPE;
  v_previous public.tournament_registrations%ROWTYPE;
  v_has_previous boolean := false;
  v_wallet public.wallets%ROWTYPE;
  v_new_status text;
  v_tx_ref text;
  v_previous_slot_context text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Sign in to register.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_t
  FROM public.tournaments
  WHERE id = p_tournament_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tournament not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_t.status <> 'registration_open'
     OR v_t.registration_status <> 'open'
     OR now() < v_t.registration_opens_at
     OR now() >= v_t.registration_closes_at THEN
    RAISE EXCEPTION 'Registration is not open.' USING ERRCODE = 'P0001';
  END IF;

  v_roster_size := CASE v_t.tournament_type WHEN 'solo' THEN 1 WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 ELSE 0 END;
  IF v_roster_size = 0 THEN
    RAISE EXCEPTION 'Unsupported tournament format.' USING ERRCODE = '23514';
  END IF;
  v_capacity := floor(v_t.total_slots::numeric / v_roster_size);
  IF p_slot_number IS NULL OR p_slot_number < 1 OR p_slot_number > v_capacity THEN
    RAISE EXCEPTION 'Choose a valid numbered lobby slot.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tournament_registrations r
    WHERE r.tournament_id = p_tournament_id
      AND r.registration_status IN ('pending','confirmed')
      AND r.slot_number = p_slot_number
  ) THEN
    RAISE EXCEPTION 'That lobby slot has just been taken. Choose another.' USING ERRCODE = '23505';
  END IF;

  v_fee := coalesce(trunc(v_t.entry_fee)::bigint, 0);

  IF v_roster_size = 1 THEN
    IF p_team_id IS NOT NULL THEN
      RAISE EXCEPTION 'Solo does not use a team.' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = v_user AND (p.pubg_uid IS NULL OR btrim(p.pubg_uid) = '')
    ) THEN
      RAISE EXCEPTION 'Set your PUBG Mobile Character ID (UID) in your profile before registering.' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF p_team_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.teams WHERE id = p_team_id AND leader_id = v_user
    ) THEN
      RAISE EXCEPTION 'Only the team captain can register a team.' USING ERRCODE = '42501';
    END IF;
    IF (SELECT count(*) FROM public.team_members WHERE team_id = p_team_id) <> v_roster_size THEN
      RAISE EXCEPTION 'Team roster size does not match the tournament format.' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.team_members tm
      LEFT JOIN public.profiles p ON p.id = tm.user_id
      WHERE tm.team_id = p_team_id AND (p.pubg_uid IS NULL OR btrim(p.pubg_uid) = '')
    ) THEN
      RAISE EXCEPTION 'All team players must have a PUBG UID in their profile.' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.tournament_registrations r
      JOIN public.team_members oldm ON oldm.team_id = r.team_id
      JOIN public.team_members newm ON newm.user_id = oldm.user_id
      WHERE r.tournament_id = p_tournament_id
        AND r.registration_status IN ('pending','confirmed')
        AND newm.team_id = p_team_id
    ) THEN
      RAISE EXCEPTION 'A team player is already registered.' USING ERRCODE = '23505';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.tournament_registrations r
      JOIN public.team_members tm ON tm.user_id = r.user_id
      WHERE r.tournament_id = p_tournament_id
        AND tm.team_id = p_team_id
        AND r.registration_status IN ('pending','confirmed')
    ) THEN
      RAISE EXCEPTION 'A team member has an existing solo registration.' USING ERRCODE = '23505';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tournament_registrations r
    WHERE r.tournament_id = p_tournament_id
      AND r.registration_status IN ('pending','confirmed')
      AND (
        r.user_id = v_user
        OR (r.team_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.team_members tm
          WHERE tm.team_id = r.team_id AND tm.user_id = v_user
        ))
      )
  ) THEN
    RAISE EXCEPTION 'Already registered directly or as a team member.' USING ERRCODE = '23505';
  END IF;

  SELECT * INTO v_previous
  FROM public.tournament_registrations
  WHERE tournament_id = p_tournament_id AND user_id = v_user
  FOR UPDATE;
  v_has_previous := FOUND;
  IF v_has_previous AND v_previous.registration_status NOT IN ('cancelled','rejected') THEN
    RAISE EXCEPTION 'Already registered.' USING ERRCODE = '23505';
  END IF;

  IF v_t.registered_slots + v_roster_size > v_t.total_slots THEN
    RAISE EXCEPTION 'Tournament is full.' USING ERRCODE = '23514';
  END IF;

  IF v_fee > 0 THEN
    INSERT INTO public.wallets (user_id) VALUES (v_user) ON CONFLICT (user_id) DO NOTHING;
    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_user FOR UPDATE;
    IF (v_wallet.balance - v_wallet.reserved_balance) < v_fee THEN
      RAISE EXCEPTION 'Insufficient wallet balance. Deposit PKR to register.' USING ERRCODE = '23514';
    END IF;
    UPDATE public.wallets SET balance = balance - v_fee, updated_at = now() WHERE id = v_wallet.id;
  END IF;

  v_new_status := CASE WHEN v_t.manual_review THEN 'pending' ELSE 'confirmed' END;
  v_previous_slot_context := current_setting('app.tournament_selected_slot', true);
  PERFORM set_config('app.tournament_selected_slot', p_slot_number::text, true);

  IF v_has_previous THEN
    UPDATE public.tournament_registrations SET team_id = p_team_id,
      registration_status = v_new_status, reserved_slots = v_roster_size,
      paid_amount = v_fee, slot_number = p_slot_number, registered_at = now(), updated_at = now()
    WHERE id = v_previous.id RETURNING * INTO v_reg;
  ELSE
    INSERT INTO public.tournament_registrations (
      tournament_id, user_id, team_id, registration_status, reserved_slots, paid_amount, slot_number
    ) VALUES (
      p_tournament_id, v_user, p_team_id, v_new_status, v_roster_size, v_fee, p_slot_number
    ) RETURNING * INTO v_reg;
  END IF;

  PERFORM set_config('app.tournament_selected_slot', coalesce(v_previous_slot_context, ''), true);

  IF v_fee > 0 THEN
    v_tx_ref := 'entry:' || v_reg.id::text || ':' || replace(gen_random_uuid()::text, '-', '');
    INSERT INTO public.wallet_transactions (
      wallet_id, user_id, transaction_type, amount, balance_before, balance_after,
      status, reference, description, processed_at
    ) VALUES (
      v_wallet.id, v_user, 'tournament_entry', v_fee, v_wallet.balance, v_wallet.balance - v_fee,
      'completed', v_tx_ref, 'Entry fee for ' || v_t.title, now()
    );
  END IF;

  UPDATE public.tournaments
  SET registered_slots = registered_slots + v_roster_size, updated_at = now()
  WHERE id = p_tournament_id;

  INSERT INTO public.notifications (user_id, title, message, notification_type)
  VALUES (
    v_user,
    CASE WHEN v_new_status = 'confirmed' THEN 'Registration confirmed' ELSE 'Registration submitted' END,
    'You are registered for ' || v_t.title || CASE WHEN v_fee > 0 THEN ' (PKR ' || v_fee || ' paid).' ELSE '.' END,
    'tournament.registration'
  );

  RETURN v_reg;
END;
$$;
ALTER FUNCTION public.register_tournament_with_slot(uuid, uuid, integer) OWNER TO postgres;

-- Backward-compatible first-available-slot wrapper for existing clients using
-- register_tournament(uuid,uuid). It takes the same tournament lock, chooses a free slot,
-- then delegates all wallet/payment/registration logic to the slot-aware RPC.
CREATE OR REPLACE FUNCTION public.register_tournament(
  p_tournament_id uuid,
  p_team_id uuid DEFAULT NULL
)
RETURNS public.tournament_registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_t public.tournaments%ROWTYPE;
  v_roster_size integer;
  v_capacity integer;
  v_slot_number integer;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Sign in to register.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_t FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found.' USING ERRCODE = 'P0002'; END IF;
  v_roster_size := CASE v_t.tournament_type WHEN 'solo' THEN 1 WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 ELSE 0 END;
  IF v_roster_size = 0 THEN RAISE EXCEPTION 'Unsupported tournament format.' USING ERRCODE = '23514'; END IF;
  IF v_t.registered_slots + v_roster_size > v_t.total_slots THEN
    RAISE EXCEPTION 'Tournament is full.' USING ERRCODE = '23514';
  END IF;
  v_capacity := floor(v_t.total_slots::numeric / v_roster_size);
  SELECT candidate.slot_number INTO v_slot_number
  FROM generate_series(1, v_capacity) AS candidate(slot_number)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.tournament_registrations active
    WHERE active.tournament_id = p_tournament_id
      AND active.registration_status IN ('pending','confirmed')
      AND active.slot_number = candidate.slot_number
  )
  ORDER BY candidate.slot_number LIMIT 1;
  IF v_slot_number IS NULL THEN
    RAISE EXCEPTION 'No lobby slots are available.' USING ERRCODE = '23514';
  END IF;
  RETURN public.register_tournament_with_slot(p_tournament_id, p_team_id, v_slot_number);
END;
$$;
ALTER FUNCTION public.register_tournament(uuid, uuid) OWNER TO postgres;

-- Preserve the legacy signature for authenticated callers; keep the slot-aware RPC
-- authenticated-only and deny default/public/anon privileges.
REVOKE EXECUTE ON FUNCTION public.register_tournament(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_tournament(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.register_tournament_with_slot(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_tournament_with_slot(uuid, uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_assign_tournament_slot(
  p_registration_id uuid,
  p_slot_number integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $$
DECLARE
  v_tournament_id uuid;
  v_t public.tournaments%ROWTYPE;
  v_r public.tournament_registrations%ROWTYPE;
  v_max_slots integer;
  v_old_slot integer;
BEGIN
  IF NOT public.current_user_is_admin() OR coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'Administrator AAL2 authentication is required.' USING ERRCODE = '42501';
  END IF;

  SELECT tournament_id INTO v_tournament_id
  FROM public.tournament_registrations WHERE id = p_registration_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_t FROM public.tournaments WHERE id = v_tournament_id FOR UPDATE;
  SELECT * INTO v_r FROM public.tournament_registrations WHERE id = p_registration_id FOR UPDATE;
  IF v_r.registration_status NOT IN ('pending','confirmed') THEN
    RAISE EXCEPTION 'Only active registrations can have a lobby slot assigned.' USING ERRCODE = '23514';
  END IF;

  v_max_slots := floor(v_t.total_slots::numeric /
    CASE v_t.tournament_type WHEN 'solo' THEN 1 WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 ELSE 1 END);
  IF p_slot_number < 1 OR p_slot_number > v_max_slots THEN
    RAISE EXCEPTION 'Lobby slot is outside the tournament capacity.' USING ERRCODE = '22023';
  END IF;

  v_old_slot := v_r.slot_number;
  PERFORM set_config('app.tournament_admin_slot_assignment', 'on', true);
  UPDATE public.tournament_registrations
  SET slot_number = p_slot_number, updated_at = now()
  WHERE id = p_registration_id;

  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, metadata)
  VALUES (auth.uid(), 'registration.slot_assigned', 'tournament', v_tournament_id,
    jsonb_build_object('registration_id', p_registration_id, 'old_slot', v_old_slot, 'new_slot', p_slot_number));
END;
$$;
ALTER FUNCTION public.admin_assign_tournament_slot(uuid, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.admin_assign_tournament_slot(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_assign_tournament_slot(uuid, integer) TO authenticated;

-- Release a lobby slot without cancelling or otherwise changing the registration.
-- Tournament-first locking matches registration and admin assignment workflows.
CREATE OR REPLACE FUNCTION public.admin_release_tournament_slot(
  p_tournament_id uuid,
  p_registration_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $$
DECLARE
  v_t public.tournaments%ROWTYPE;
  v_r public.tournament_registrations%ROWTYPE;
  v_old_slot integer;
BEGIN
  IF NOT public.current_user_is_admin() OR coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'Administrator AAL2 authentication is required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_t
  FROM public.tournaments
  WHERE id = p_tournament_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tournament not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_r
  FROM public.tournament_registrations
  WHERE id = p_registration_id AND tournament_id = p_tournament_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration does not belong to this tournament.' USING ERRCODE = 'P0002';
  END IF;
  IF v_r.registration_status NOT IN ('pending','confirmed') THEN
    RAISE EXCEPTION 'Only active registrations can release a lobby slot.' USING ERRCODE = '23514';
  END IF;
  IF v_r.slot_number IS NULL THEN
    RAISE EXCEPTION 'This registration has no assigned lobby slot.' USING ERRCODE = '22023';
  END IF;

  v_old_slot := v_r.slot_number;
  INSERT INTO public.tournament_slot_release_authorizations (transaction_id, registration_id, actor_id)
  VALUES (txid_current(), p_registration_id, auth.uid());
  UPDATE public.tournament_registrations
  SET slot_number = NULL
  WHERE id = p_registration_id AND tournament_id = p_tournament_id
    AND registration_status IN ('pending','confirmed')
    AND slot_number = v_old_slot;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lobby slot changed before it could be released. Refresh and retry.' USING ERRCODE = '40001';
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, metadata)
  VALUES (auth.uid(), 'registration.slot_released', 'tournament', p_tournament_id,
    jsonb_build_object('registration_id', p_registration_id, 'released_slot', v_old_slot));
END;
$$;
ALTER FUNCTION public.admin_release_tournament_slot(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.admin_release_tournament_slot(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_release_tournament_slot(uuid, uuid) TO authenticated;

-- Keep later capacity/format edits consistent with every active reservation.
CREATE OR REPLACE FUNCTION public.guard_tournament_slot_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $$
DECLARE
  v_roster_size integer;
  v_capacity integer;
  v_active_reserved integer;
BEGIN
  v_roster_size := CASE NEW.tournament_type WHEN 'solo' THEN 1 WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 ELSE 0 END;
  IF v_roster_size = 0 OR NEW.total_slots < v_roster_size THEN
    RAISE EXCEPTION 'Tournament format/capacity cannot provide lobby slots.' USING ERRCODE = '23514';
  END IF;
  v_capacity := floor(NEW.total_slots::numeric / v_roster_size);
  SELECT coalesce(sum(r.reserved_slots), 0)::integer INTO v_active_reserved
  FROM public.tournament_registrations r
  WHERE r.tournament_id = NEW.id AND r.registration_status IN ('pending','confirmed');
  IF NEW.registered_slots > NEW.total_slots OR v_active_reserved > NEW.total_slots
     OR NEW.registered_slots IS DISTINCT FROM v_active_reserved THEN
    RAISE EXCEPTION 'Tournament capacity would invalidate active roster reservations.' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tournament_registrations r
    WHERE r.tournament_id = NEW.id AND r.registration_status IN ('pending','confirmed')
      AND (r.reserved_slots IS DISTINCT FROM v_roster_size
        OR (r.slot_number IS NOT NULL AND (r.slot_number < 1 OR r.slot_number > v_capacity)))
  ) THEN
    RAISE EXCEPTION 'Tournament format/capacity would invalidate an active lobby slot.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION public.guard_tournament_slot_capacity() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.guard_tournament_slot_capacity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tournaments_guard_slot_capacity ON public.tournaments;
CREATE TRIGGER tournaments_guard_slot_capacity
  BEFORE UPDATE OF total_slots, tournament_type ON public.tournaments
  FOR EACH ROW EXECUTE FUNCTION public.guard_tournament_slot_capacity();

COMMIT;
