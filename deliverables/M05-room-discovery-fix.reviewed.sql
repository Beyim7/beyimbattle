-- Conditional M05 release only. Do not run alongside correction-M05.draft.sql.
-- First confirm project, no conflicting overload, H02 applied, complete latest team
-- snapshots and an authorized coordinated Player Hub release window. If the RPC
-- exists inspect identity arguments, return type, grants and API cache instead.
-- Save current getter DDL and ACL before release. Verify authenticated API visibility
-- and denial cases while gated. Any failed guard aborts the whole transaction.
-- After commit keep access gated on failure. Do not restore membership-based
-- eligibility or drop the discovery dependency independently. Require a reviewed
-- coordinated forward repair. This rehearsal rolls back all DDL.
-- M05 | approval candidate only. Standalone session, stop on error.
-- Default ROLLBACK. Do not deploy without explicit approval and an approved transaction ending.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL search_path=pg_catalog;
LOCK TABLE public.tournament_registrations, public.tournament_registration_roster_snapshots,
 public.tournament_registration_roster_snapshot_members, public.tournaments, public.matches, public.match_credentials
 IN SHARE ROW EXCLUSIVE MODE;
DO $dependencies$
BEGIN
 IF EXISTS (
   SELECT FROM public.tournament_registrations r
   LEFT JOIN public.tournaments t ON t.id=r.tournament_id
   LEFT JOIN LATERAL (SELECT * FROM public.tournament_registration_roster_snapshots s
     WHERE s.registration_id=r.id ORDER BY attempt_number DESC LIMIT 1) s ON true
   WHERE r.registration_status IN ('pending','confirmed')
   AND (t.id IS NULL OR r.user_id IS NULL OR
     t.tournament_type IS NULL OR r.registered_at IS NULL OR
     (NOT (r.registration_status='confirmed' AND t.tournament_type='solo'
       AND r.team_id IS NULL AND r.reserved_slots IS NOT DISTINCT FROM 1 AND s.id IS NULL) AND (
       (r.team_id IS NULL)<>(t.tournament_type='solo') OR s.id IS NULL OR s.captured_at IS NULL OR s.captured_at<r.registered_at
       OR s.team_id IS DISTINCT FROM r.team_id OR s.tournament_id IS DISTINCT FROM r.tournament_id
       OR s.captain_user_id IS DISTINCT FROM r.user_id
       OR r.reserved_slots IS DISTINCT FROM CASE t.tournament_type WHEN 'solo' THEN 1 WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 END
       OR NOT (SELECT count(*)=r.reserved_slots AND count(DISTINCT sm.user_id)=r.reserved_slots
          AND bool_or(sm.user_id=r.user_id) FROM public.tournament_registration_roster_snapshot_members sm
          WHERE sm.snapshot_id=s.id)))))
 THEN RAISE EXCEPTION 'Reconcile active registration capture before release'; END IF;
 IF NOT EXISTS (SELECT FROM pg_trigger g JOIN pg_proc p ON p.oid=g.tgfoid
 WHERE tgrelid='public.tournament_registrations'::regclass AND tgenabled='O' AND tgtype=21
 AND tgname='tournament_registration_roster_snapshot_capture'
 AND pg_get_triggerdef(g.oid)='CREATE TRIGGER tournament_registration_roster_snapshot_capture AFTER INSERT OR UPDATE OF registration_status, tournament_id, team_id, user_id, reserved_slots ON public.tournament_registrations FOR EACH ROW EXECUTE FUNCTION public.capture_tournament_registration_roster()'
 AND p.oid='public.capture_tournament_registration_roster()'::regprocedure
 AND p.proowner='task3_roster_snapshot_writer'::regrole AND p.prosecdef AND p.proconfig @> ARRAY['row_security=on'])

 THEN RAISE EXCEPTION 'Capture dependency drift'; END IF;
END;
$dependencies$;
-- Release together with the Player Hub code. Only the caller's tournament IDs.
DO $guard$
BEGIN
 IF current_user <> 'postgres' OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('my_room_tournaments','m05_validate_capture')
 AND (pronargs<>0 OR proowner<>'postgres'::regrole OR NOT prosecdef OR md5(prosrc)<>CASE proname
 WHEN 'my_room_tournaments' THEN 'f8737e448f9e4c7dfa39a81067e5e21c' ELSE '6a29c5b8a8277e34b53c3c0ddc7b0d29' END))
 THEN RAISE EXCEPTION 'Unexpected discovery owner or routine'; END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=current_user AND rolbypassrls)
 OR md5(replace(pg_get_functiondef('public.current_user_is_admin()'::regprocedure),chr(13)||chr(10),chr(10))) <> 'a16b5445ac9cbc31cdba9726d47cb556'
 OR EXISTS (SELECT FROM unnest(ARRAY['tournaments','tournament_registrations',
   'tournament_registration_roster_snapshots','tournament_registration_roster_snapshot_members',
   'matches','match_credentials']) AS rel(name)
   WHERE NOT EXISTS (SELECT FROM pg_class c WHERE c.relnamespace='public'::regnamespace
     AND c.relname=rel.name AND c.relrowsecurity AND has_table_privilege(current_user,c.oid,'SELECT')))
 THEN RAISE EXCEPTION 'M05 owner, helper or protected tables differ from baseline'; END IF;
END;
$guard$;
CREATE OR REPLACE FUNCTION public.my_room_tournaments() RETURNS TABLE(tournament_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' SET row_security=on
AS $discovery$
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

$discovery$;
REVOKE ALL ON FUNCTION public.my_room_tournaments() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.my_room_tournaments() TO authenticated;
DO $contract$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_proc p WHERE p.oid='public.my_room_tournaments()'::regprocedure
 AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s'
 AND pg_get_function_result(p.oid)='TABLE(tournament_id uuid)'
 AND p.proconfig @> ARRAY['search_path=""','row_security=on'])
 THEN RAISE EXCEPTION 'Discovery contract mismatch'; END IF;
END;
$contract$;
DO $access$
BEGIN
 IF has_function_privilege('anon','public.my_room_tournaments()','EXECUTE')
 OR has_function_privilege('service_role','public.my_room_tournaments()','EXECUTE')
 OR NOT has_schema_privilege('authenticated','public','USAGE')
 OR NOT has_function_privilege('authenticated','public.my_room_tournaments()','EXECUTE')
 OR EXISTS(SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
   WHERE p.oid='public.my_room_tournaments()'::regprocedure AND a.grantee NOT IN (p.proowner,'authenticated'::regrole))
 THEN RAISE EXCEPTION 'Unexpected discovery ACL'; END IF;
END;
$access$;
DO $gate$
BEGIN
 IF current_user <> 'postgres' OR current_setting('server_version_num')::int/10000 <> 17
    OR (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='get_match_room_credentials') <> 1
    OR NOT EXISTS (SELECT FROM pg_proc p WHERE p.oid='public.get_match_room_credentials(uuid)'::regprocedure
      AND p.proowner='postgres'::regrole AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}'
      AND (md5(replace(pg_get_functiondef(p.oid),chr(13)||chr(10),chr(10)))='2ad50f9c843c29cb4573663a99dbe680'
        OR (md5(p.prosrc)='7f511072612def853e3519a4e66f9794' AND p.prosecdef AND p.proconfig @> ARRAY['row_security=on','search_path=""'])))
 THEN RAISE EXCEPTION 'Unexpected definition, ACL, owner or executor for get_match_room_credentials'; END IF;
END;
$gate$;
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
DO $gate$
BEGIN
 IF current_user <> 'postgres' OR current_setting('server_version_num')::int/10000 <> 17
    OR (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='get_match_room_credentials') <> 1
    OR NOT EXISTS (SELECT FROM pg_proc p WHERE p.oid='public.get_match_room_credentials(uuid)'::regprocedure
      AND p.proowner='postgres'::regrole AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}'
      AND md5(p.prosrc)='7f511072612def853e3519a4e66f9794' AND p.prosecdef AND p.proconfig @> ARRAY['row_security=on','search_path=""'])
 THEN RAISE EXCEPTION 'Unexpected definition, ACL, owner or executor for get_match_room_credentials'; END IF;
END;
$gate$;

-- One writer only. This AFTER trigger sorts after the existing capture trigger.
CREATE OR REPLACE FUNCTION public.m05_validate_capture() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET row_security=on
AS $validate$
BEGIN
 IF TG_RELID <> 'public.tournament_registrations'::regclass OR TG_WHEN <> 'AFTER'
 THEN RAISE EXCEPTION 'Unexpected capture validation context'; END IF;
 IF NEW.registration_status IN ('pending','confirmed') THEN
   IF NOT EXISTS (
     SELECT FROM public.tournaments t
     JOIN LATERAL (
       SELECT * FROM public.tournament_registration_roster_snapshots
       WHERE registration_id=NEW.id ORDER BY attempt_number DESC LIMIT 1
     ) s ON true
     WHERE t.id=NEW.tournament_id AND s.tournament_id=t.id
       AND s.team_id IS NOT DISTINCT FROM NEW.team_id AND s.captain_user_id=NEW.user_id
       AND s.captured_at>=NEW.registered_at
       AND (s.captured_at=now() OR (TG_OP='UPDATE' AND OLD.registration_status IN ('pending','confirmed')))
       AND (NEW.team_id IS NULL)=(t.tournament_type='solo')
       AND NEW.reserved_slots=CASE t.tournament_type WHEN 'solo' THEN 1 WHEN 'duo' THEN 2 WHEN 'squad' THEN 4 END
       AND (SELECT count(*)=NEW.reserved_slots AND count(DISTINCT m.user_id)=NEW.reserved_slots
            AND bool_or(m.user_id=NEW.user_id)
            FROM public.tournament_registration_roster_snapshot_members m WHERE m.snapshot_id=s.id)
   ) THEN RAISE EXCEPTION 'Missing or invalid registration capture' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END;
$validate$;
REVOKE ALL ON FUNCTION public.m05_validate_capture() FROM PUBLIC,anon,authenticated,service_role;
DO $install$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.tournament_registrations'::regclass AND tgname='zz_m05_validate_capture') THEN
 CREATE TRIGGER zz_m05_validate_capture AFTER INSERT OR UPDATE OF registration_status,registered_at,tournament_id,team_id,user_id,reserved_slots
 ON public.tournament_registrations FOR EACH ROW EXECUTE FUNCTION public.m05_validate_capture();
 ELSIF NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.tournament_registrations'::regclass
 AND tgname='zz_m05_validate_capture'
 AND pg_get_triggerdef(pg_trigger.oid)='CREATE TRIGGER zz_m05_validate_capture AFTER INSERT OR UPDATE OF registration_status, registered_at, tournament_id, team_id, user_id, reserved_slots ON public.tournament_registrations FOR EACH ROW EXECUTE FUNCTION public.m05_validate_capture()'
 AND tgfoid='public.m05_validate_capture()'::regprocedure AND tgenabled='O' AND tgtype=21)
 THEN RAISE EXCEPTION 'Unexpected existing validation trigger'; END IF;
END;
$install$;

-- Match DML grants are outside this release. Abort on a client write policy.
DO $rights$
BEGIN
 IF EXISTS (SELECT FROM pg_policy p WHERE p.polrelid IN (
   'public.matches'::regclass,'public.match_credentials'::regclass,
   'public.tournament_registration_roster_snapshots'::regclass,
   'public.tournament_registration_roster_snapshot_members'::regclass)
   AND p.polpermissive AND (p.polcmd <> 'r' OR p.polrelid='public.match_credentials'::regclass) AND EXISTS (
     SELECT FROM unnest(p.polroles) grantee WHERE CASE WHEN grantee=0 THEN true ELSE
     pg_has_role('authenticated',grantee,'USAGE') OR pg_has_role('anon',grantee,'USAGE') END))
 OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated')
   AND (rolbypassrls OR has_function_privilege(oid,'public.m05_validate_capture()','EXECUTE')
     OR EXISTS (SELECT FROM pg_class c WHERE c.oid IN ('public.matches'::regclass,
        'public.match_credentials'::regclass,'public.tournament_registration_roster_snapshots'::regclass,
        'public.tournament_registration_roster_snapshot_members'::regclass)
        AND pg_has_role(pg_roles.oid,c.relowner,'USAGE'))))
 THEN RAISE EXCEPTION 'Unexpected client policy or effective privilege'; END IF;
END;
$rights$;
ROLLBACK; -- rehearsal only
