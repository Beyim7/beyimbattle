-- Task 3 isolated registration-time roster snapshot migration.
-- Source: supabase/reviews/task3-registration-roster-snapshots-migration.sql.
-- This is the isolated snapshot section only; do not apply the snapshot block from the
-- original combined migration 20261210137000_tournament_prize_reconciliation_and_roster_snapshots.sql.
BEGIN;

DO $writer_role$
DECLARE
  v_writer_oid oid;
  v_executor_has_set boolean := false;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles
    WHERE rolname = current_user AND (rolsuper OR rolcreaterole)
  ) OR current_user IN ('anon', 'authenticated', 'service_role') THEN
    RAISE EXCEPTION 'Installing the isolated snapshot writer requires a trusted executor with CREATEROLE (or superuser) and must not run as an API role.';
  END IF;

  SELECT oid INTO v_writer_oid
  FROM pg_catalog.pg_roles
  WHERE rolname = 'task3_roster_snapshot_writer';

  IF NOT FOUND THEN
    EXECUTE 'CREATE ROLE task3_roster_snapshot_writer NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS';
    SELECT oid INTO v_writer_oid
    FROM pg_catalog.pg_roles
    WHERE rolname = 'task3_roster_snapshot_writer';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles AS r
    WHERE r.oid = v_writer_oid
      AND NOT r.rolcanlogin
      AND NOT r.rolinherit
      AND NOT r.rolsuper
      AND NOT r.rolcreatedb
      AND NOT r.rolcreaterole
      AND NOT r.rolreplication
      AND NOT r.rolbypassrls
  ) THEN
    RAISE EXCEPTION 'The dedicated roster snapshot writer role has unsafe attributes; reconcile it before applying this review draft.';
  END IF;

  -- PostgreSQL may retain ADMIN OPTION for the trusted CREATEROLE principal that created this
  -- role. That does not grant SET ROLE; only this principal may be a role member here, and all
  -- application roles and all memberships held by the writer itself are rejected.
  IF EXISTS (
       SELECT 1 FROM pg_catalog.pg_auth_members AS m
       WHERE m.roleid = v_writer_oid
         AND m.member <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user)
     )
     OR EXISTS (
       SELECT 1 FROM pg_catalog.pg_auth_members AS m
       WHERE m.member = v_writer_oid
     )
     OR EXISTS (
       SELECT 1 FROM pg_catalog.pg_class AS c
       WHERE c.relowner = v_writer_oid
     )
     OR EXISTS (
       SELECT 1 FROM pg_catalog.pg_proc AS p
       WHERE p.proowner = v_writer_oid
         AND p.oid NOT IN (
           coalesce(to_regprocedure('public.capture_tournament_registration_roster()')::oid, 0::oid),
           coalesce(to_regprocedure('public.lock_team_for_roster_snapshot()')::oid, 0::oid)
         )
     )
     OR has_schema_privilege(v_writer_oid, 'public', 'CREATE') THEN
    RAISE EXCEPTION 'The dedicated roster snapshot writer role has an unexpected member, schema privilege, or unrelated owned object; reconcile it before applying this review draft.';
  END IF;

  IF current_setting('server_version_num')::integer >= 160000 THEN
    EXECUTE 'SELECT coalesce(bool_or(m.set_option), false) FROM pg_catalog.pg_auth_members AS m WHERE m.roleid = $1 AND m.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user)'
      INTO v_executor_has_set USING v_writer_oid;
    IF v_executor_has_set THEN
      RAISE EXCEPTION 'The migration executor already has SET ROLE membership in the snapshot writer; remove/reconcile it before applying this draft.';
    END IF;
  ELSIF EXISTS (
    SELECT 1 FROM pg_catalog.pg_auth_members AS m
    WHERE m.roleid = v_writer_oid
      AND m.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user)
  ) THEN
    RAISE EXCEPTION 'An existing writer-role membership cannot be proven non-SET on this PostgreSQL version; reconcile it before applying this draft.';
  END IF;
END;
$writer_role$;

DO $preflight$
DECLARE
  v_missing text;
  v_bad_columns text;
  v_bad_constraints text;
  v_snapshot_exists boolean;
  v_members_exists boolean;
BEGIN
  IF to_regclass('public.tournament_registrations') IS NULL
     OR to_regclass('public.tournaments') IS NULL
     OR to_regclass('public.teams') IS NULL
     OR to_regclass('public.team_members') IS NULL
     OR to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'Task 3 roster snapshot migration requires public.tournament_registrations, tournaments, teams, team_members, and profiles.';
  END IF;

  SELECT string_agg(required.table_name || '.' || required.column_name, ', ' ORDER BY required.table_name, required.column_name)
  INTO v_missing
  FROM (VALUES
    ('tournament_registrations', 'id'),
    ('tournament_registrations', 'tournament_id'),
    ('tournament_registrations', 'user_id'),
    ('tournament_registrations', 'team_id'),
    ('tournament_registrations', 'registration_status'),
    ('tournament_registrations', 'reserved_slots'),
    ('tournaments', 'id'),
    ('tournaments', 'tournament_type'),
    ('teams', 'id'),
    ('teams', 'leader_id'),
    ('team_members', 'team_id'),
    ('team_members', 'user_id'),
    ('team_members', 'member_role'),
    ('team_members', 'joined_at'),
    ('profiles', 'id'),
    ('profiles', 'pubg_uid')
  ) AS required(table_name, column_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns AS c
    WHERE c.table_schema = 'public'
      AND c.table_name = required.table_name
      AND c.column_name = required.column_name
  );
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Task 3 roster snapshot migration is incompatible with the base schema; missing required columns: %.', v_missing;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS rel
    WHERE rel.oid IN (
      'public.tournament_registrations'::regclass,
      'public.tournaments'::regclass,
      'public.teams'::regclass,
      'public.team_members'::regclass,
      'public.profiles'::regclass
    )
      AND NOT rel.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Task 3 writer policies require RLS to already be enabled on every source relation; this draft will not change source-table RLS posture.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policy AS pol
    WHERE pol.polrelid IN (
      'public.tournament_registrations'::regclass,
      'public.tournaments'::regclass,
      'public.teams'::regclass,
      'public.team_members'::regclass,
      'public.profiles'::regclass
    )
      AND NOT pol.polpermissive
      AND (0::oid = ANY(pol.polroles)
        OR 'task3_roster_snapshot_writer'::regrole::oid = ANY(pol.polroles))
  ) THEN
    RAISE EXCEPTION 'An existing restrictive policy applies to the snapshot writer on a source table; review it before installation because it can filter row locks despite the writer permissive policies.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS rel
    WHERE rel.oid IN (
      'public.tournament_registrations'::regclass,
      'public.tournaments'::regclass,
      'public.teams'::regclass,
      'public.team_members'::regclass,
      'public.profiles'::regclass
    )
      AND rel.relowner <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user)
      AND NOT (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname = current_user)
  ) THEN
    RAISE EXCEPTION 'The migration executor must own each source table to install its writer RLS policies and narrowly scoped ACLs.';
  END IF;

  v_snapshot_exists := to_regclass('public.tournament_registration_roster_snapshots') IS NOT NULL;
  v_members_exists := to_regclass('public.tournament_registration_roster_snapshot_members') IS NOT NULL;
  IF v_snapshot_exists IS DISTINCT FROM v_members_exists THEN
    RAISE EXCEPTION 'Only one roster snapshot table exists. Reconcile the partial schema before continuing.';
  END IF;

  -- CREATE TABLE IF NOT EXISTS is not accepted as schema validation. If either table already
  -- exists (for example, from the combined migration), require the full expected shape before
  -- replacing its snapshot triggers/policies. Extra/missing columns, type/null/default drift,
  -- or constraint drift fail here with an actionable error and no backfill is attempted.
  IF v_snapshot_exists THEN
    IF EXISTS (
      SELECT 1
      FROM pg_catalog.pg_class AS rel
      WHERE rel.oid IN (
        'public.tournament_registration_roster_snapshots'::regclass,
        'public.tournament_registration_roster_snapshot_members'::regclass
      )
        AND rel.relowner <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user)
        AND NOT (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname = current_user)
    ) THEN
      RAISE EXCEPTION 'Existing roster snapshot tables must be owned by the migration executor (or a superuser executor) so their RLS, triggers, and ACLs can be reconciled.';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM pg_trigger AS trg
      WHERE trg.tgrelid IN (
        'public.tournament_registration_roster_snapshots'::regclass,
        'public.tournament_registration_roster_snapshot_members'::regclass
      )
        AND NOT trg.tgisinternal
        AND trg.tgname NOT IN (
          'tournament_registration_roster_snapshots_insert_guard',
          'tournament_registration_roster_snapshots_append_only',
          'tournament_registration_roster_snapshot_members_insert_guard',
          'tournament_registration_roster_snapshot_members_append_only'
        )
    ) THEN
      RAISE EXCEPTION 'Existing roster snapshot tables have unexpected user triggers. Review/remove them before applying this replacement.';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM pg_policy AS pol
      WHERE pol.polrelid IN (
        'public.tournament_registration_roster_snapshots'::regclass,
        'public.tournament_registration_roster_snapshot_members'::regclass
      )
        AND pol.polname NOT IN (
          'tournament_registration_roster_snapshots_admin_read',
          'tournament_registration_roster_snapshot_members_admin_read'
        )
    ) THEN
      RAISE EXCEPTION 'Existing roster snapshot tables have unexpected RLS policies. Review/remove them before applying this replacement so no permissive policy bypasses AAL2.';
    END IF;

    SELECT string_agg(e.table_name || '.' || e.column_name, ', ' ORDER BY e.table_name, e.column_name)
    INTO v_bad_columns
    FROM (VALUES
      ('tournament_registration_roster_snapshots', 'id', 'uuid', true, 'gen_random_uuid()'),
      ('tournament_registration_roster_snapshots', 'registration_id', 'uuid', true, NULL),
      ('tournament_registration_roster_snapshots', 'tournament_id', 'uuid', true, NULL),
      ('tournament_registration_roster_snapshots', 'team_id', 'uuid', false, NULL),
      ('tournament_registration_roster_snapshots', 'captain_user_id', 'uuid', true, NULL),
      ('tournament_registration_roster_snapshots', 'attempt_number', 'integer', true, NULL),
      ('tournament_registration_roster_snapshots', 'captured_at', 'timestamp with time zone', true, 'now()'),
      ('tournament_registration_roster_snapshot_members', 'snapshot_id', 'uuid', true, NULL),
      ('tournament_registration_roster_snapshot_members', 'user_id', 'uuid', true, NULL),
      ('tournament_registration_roster_snapshot_members', 'roster_role', 'text', true, NULL),
      ('tournament_registration_roster_snapshot_members', 'source_joined_at', 'timestamp with time zone', false, NULL),
      ('tournament_registration_roster_snapshot_members', 'captured_at', 'timestamp with time zone', true, 'now()')
    ) AS e(table_name, column_name, type_name, required_not_null, required_default_fragment)
    LEFT JOIN pg_class AS rel
      ON rel.oid = to_regclass('public.' || e.table_name)
    LEFT JOIN pg_attribute AS a
      ON a.attrelid = rel.oid AND a.attname = e.column_name AND a.attnum > 0 AND NOT a.attisdropped
    LEFT JOIN pg_attrdef AS d ON d.adrelid = rel.oid AND d.adnum = a.attnum
    WHERE rel.relkind <> 'r'
       OR a.attname IS NULL
       OR pg_catalog.format_type(a.atttypid, a.atttypmod) IS DISTINCT FROM e.type_name
       OR a.attnotnull IS DISTINCT FROM e.required_not_null
       OR a.attidentity <> ''
       OR a.attgenerated <> ''
       OR (e.required_default_fragment IS NULL AND d.oid IS NOT NULL)
       OR (e.required_default_fragment IS NOT NULL
           AND lower(coalesce(pg_catalog.pg_get_expr(d.adbin, d.adrelid), ''))
               IS DISTINCT FROM lower(e.required_default_fragment));

    IF v_bad_columns IS NOT NULL
       OR (SELECT count(*) FROM pg_attribute WHERE attrelid = 'public.tournament_registration_roster_snapshots'::regclass AND attnum > 0 AND NOT attisdropped) <> 7
       OR (SELECT count(*) FROM pg_attribute WHERE attrelid = 'public.tournament_registration_roster_snapshot_members'::regclass AND attnum > 0 AND NOT attisdropped) <> 5 THEN
      RAISE EXCEPTION 'Existing roster snapshot table columns are incompatible. Mismatches: %; expected the exact 7-column snapshot and 5-column member layouts from this draft.', coalesce(v_bad_columns, 'unexpected extra columns');
    END IF;

    WITH expected(table_name, constraint_name, constraint_type, source_columns, target_table, target_columns, delete_action, update_action, match_type, expression_fragment) AS (
      VALUES
        ('tournament_registration_roster_snapshots', 'tournament_registration_roster_snapshots_pkey', 'p', ARRAY['id']::text[], NULL::text, NULL::text[], NULL::text, NULL::text, NULL::text, 'PRIMARY KEY'),
        ('tournament_registration_roster_snapshots', 'tournament_registration_roster_snapshots_attempt_unique', 'u', ARRAY['registration_id','attempt_number']::text[], NULL::text, NULL::text[], NULL::text, NULL::text, NULL::text, 'UNIQUE'),
        ('tournament_registration_roster_snapshots', 'tournament_registration_roster_snapshots_registration_id_fkey', 'f', ARRAY['registration_id']::text[], 'public.tournament_registrations', ARRAY['id']::text[], 'r'::text, 'a'::text, 's'::text, 'FOREIGN KEY'),
        ('tournament_registration_roster_snapshots', 'tournament_registration_roster_snapshots_tournament_id_fkey', 'f', ARRAY['tournament_id']::text[], 'public.tournaments', ARRAY['id']::text[], 'r'::text, 'a'::text, 's'::text, 'FOREIGN KEY'),
        ('tournament_registration_roster_snapshots', 'tournament_registration_roster_snapshots_team_id_fkey', 'f', ARRAY['team_id']::text[], 'public.teams', ARRAY['id']::text[], 'r'::text, 'a'::text, 's'::text, 'FOREIGN KEY'),
        ('tournament_registration_roster_snapshots', 'tournament_registration_roster_snapshots_captain_user_id_fkey', 'f', ARRAY['captain_user_id']::text[], 'auth.users', ARRAY['id']::text[], 'r'::text, 'a'::text, 's'::text, 'FOREIGN KEY'),
        ('tournament_registration_roster_snapshots', 'tournament_registration_roster_snapshots_attempt_number_check', 'c', ARRAY['attempt_number']::text[], NULL::text, NULL::text[], NULL::text, NULL::text, NULL::text, 'attempt_number > 0'),
        ('tournament_registration_roster_snapshot_members', 'tournament_registration_roster_snapshot_members_pkey', 'p', ARRAY['snapshot_id','user_id']::text[], NULL::text, NULL::text[], NULL::text, NULL::text, NULL::text, 'PRIMARY KEY'),
        ('tournament_registration_roster_snapshot_members', 'tournament_registration_roster_snapshot_members_snapshot_id_fkey', 'f', ARRAY['snapshot_id']::text[], 'public.tournament_registration_roster_snapshots', ARRAY['id']::text[], 'r'::text, 'a'::text, 's'::text, 'FOREIGN KEY'),
        ('tournament_registration_roster_snapshot_members', 'tournament_registration_roster_snapshot_members_user_id_fkey', 'f', ARRAY['user_id']::text[], 'auth.users', ARRAY['id']::text[], 'r'::text, 'a'::text, 's'::text, 'FOREIGN KEY')
    ), invalid AS (
      SELECT e.*
      FROM expected AS e
      WHERE NOT EXISTS (
        SELECT 1
        FROM pg_constraint AS c
        LEFT JOIN pg_index AS i ON i.indexrelid = c.conindid
        WHERE c.conrelid = to_regclass('public.' || e.table_name)
          AND c.convalidated
          AND c.condeferrable = false
          AND c.condeferred = false
          AND c.coninhcount = 0
          AND c.conname = left(e.constraint_name, 63)
          AND c.contype::text = e.constraint_type
          AND ARRAY(
            SELECT a.attname::text
            FROM unnest(c.conkey) WITH ORDINALITY AS key(attnum, ordinality)
            JOIN pg_attribute AS a ON a.attrelid = c.conrelid AND a.attnum = key.attnum
            ORDER BY key.ordinality
          ) = e.source_columns
          AND (
            e.target_table IS NULL
            OR (
              c.confrelid = to_regclass(e.target_table)
              AND c.confdeltype::text = e.delete_action
              AND c.confupdtype::text = e.update_action
              AND c.confmatchtype::text = e.match_type
              AND ARRAY(
                SELECT a.attname::text
                FROM unnest(c.confkey) WITH ORDINALITY AS key(attnum, ordinality)
                JOIN pg_attribute AS a ON a.attrelid = c.confrelid AND a.attnum = key.attnum
                ORDER BY key.ordinality
              ) = e.target_columns
            )
          )
          AND (
            e.constraint_type NOT IN ('p','u')
            OR (
              i.indisunique AND i.indisvalid AND i.indisready AND i.indimmediate
              AND i.indpred IS NULL AND i.indexprs IS NULL AND NOT i.indnullsnotdistinct
              AND i.indnkeyatts = cardinality(e.source_columns)
              AND i.indnatts = cardinality(e.source_columns)
              AND ARRAY(
                SELECT a.attname::text
                FROM unnest(i.indkey) WITH ORDINALITY AS key(attnum, ordinality)
                JOIN pg_attribute AS a ON a.attrelid = i.indrelid AND a.attnum = key.attnum
                ORDER BY key.ordinality
              ) = e.source_columns
            )
          )
          AND (
            e.constraint_type <> 'c'
            OR lower(regexp_replace(pg_catalog.pg_get_expr(c.conbin, c.conrelid), '[()[:space:]]', '', 'g'))
               = lower(regexp_replace(e.expression_fragment, '[()[:space:]]', '', 'g'))
          )
      )
    )
    SELECT string_agg(table_name || '.' || constraint_name, ', ' ORDER BY table_name, constraint_name)
    INTO v_bad_constraints
    FROM invalid;

    IF v_bad_constraints IS NOT NULL
       OR (SELECT count(*) FROM pg_constraint WHERE conrelid = 'public.tournament_registration_roster_snapshots'::regclass AND contype IN ('p','u','f','c')) <> 7
       OR (SELECT count(*) FROM pg_constraint WHERE conrelid = 'public.tournament_registration_roster_snapshot_members'::regclass AND contype IN ('p','u','f','c')) <> 3
       OR (SELECT count(*) FROM pg_index WHERE indrelid = 'public.tournament_registration_roster_snapshots'::regclass) <> 2
       OR (SELECT count(*) FROM pg_index WHERE indrelid = 'public.tournament_registration_roster_snapshot_members'::regclass) <> 1 THEN
      RAISE EXCEPTION 'Existing roster snapshot constraints or indexes are incompatible. Mismatches: %; expected the exact validated keys, references/actions, and positive-attempt check from this draft.', coalesce(v_bad_constraints, 'unexpected constraints or indexes');
    END IF;

  END IF;
END;
$preflight$;

CREATE TABLE IF NOT EXISTS public.tournament_registration_roster_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid NOT NULL
    REFERENCES public.tournament_registrations(id) ON DELETE RESTRICT,
  tournament_id uuid NOT NULL
    REFERENCES public.tournaments(id) ON DELETE RESTRICT,
  team_id uuid
    REFERENCES public.teams(id) ON DELETE RESTRICT,
  captain_user_id uuid NOT NULL
    REFERENCES auth.users(id) ON DELETE RESTRICT,
  attempt_number integer NOT NULL CHECK (attempt_number > 0),
  captured_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tournament_registration_roster_snapshots_attempt_unique
    UNIQUE (registration_id, attempt_number)
);

CREATE TABLE IF NOT EXISTS public.tournament_registration_roster_snapshot_members (
  snapshot_id uuid NOT NULL
    REFERENCES public.tournament_registration_roster_snapshots(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  roster_role text NOT NULL,
  source_joined_at timestamptz,
  captured_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (snapshot_id, user_id)
);

-- The unique constraint and member primary key provide the required registration/attempt
-- and snapshot/member indexes; no redundant indexes are created.
ALTER TABLE public.tournament_registration_roster_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_registration_roster_snapshot_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tournament_registration_roster_snapshots
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.tournament_registration_roster_snapshot_members
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tournament_registration_roster_snapshots TO authenticated;
GRANT SELECT ON TABLE public.tournament_registration_roster_snapshot_members TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tournament_registration_roster_snapshots TO task3_roster_snapshot_writer;
GRANT SELECT, INSERT ON TABLE public.tournament_registration_roster_snapshot_members TO task3_roster_snapshot_writer;

-- These are the only source-table privileges needed by the two trigger functions. The UPDATE
-- column grants exist only because PostgreSQL requires UPDATE privilege on at least one column
-- for SELECT FOR UPDATE/SHARE; neither function issues an UPDATE statement against source tables.
-- Matching role-specific policies are deliberately separate: PostgreSQL combines permissive
-- policies with OR, while restrictive policies also apply with AND. row_security=off on each
-- SECURITY DEFINER function remains fail-closed if another applicable policy filters a row.
GRANT USAGE ON SCHEMA public TO task3_roster_snapshot_writer;
GRANT SELECT (id, tournament_id, user_id, team_id, registration_status, reserved_slots)
  ON TABLE public.tournament_registrations TO task3_roster_snapshot_writer;
GRANT SELECT (id, tournament_type)
  ON TABLE public.tournaments TO task3_roster_snapshot_writer;
GRANT SELECT (id, leader_id)
  ON TABLE public.teams TO task3_roster_snapshot_writer;
GRANT SELECT (team_id, user_id, member_role, joined_at)
  ON TABLE public.team_members TO task3_roster_snapshot_writer;
GRANT SELECT (id, pubg_uid)
  ON TABLE public.profiles TO task3_roster_snapshot_writer;
GRANT UPDATE (id) ON TABLE public.teams TO task3_roster_snapshot_writer;
GRANT UPDATE (id) ON TABLE public.profiles TO task3_roster_snapshot_writer;

CREATE POLICY task3_roster_snapshot_writer_select
  ON public.tournament_registrations FOR SELECT TO task3_roster_snapshot_writer USING (true);
CREATE POLICY task3_roster_snapshot_writer_select
  ON public.tournaments FOR SELECT TO task3_roster_snapshot_writer USING (true);
CREATE POLICY task3_roster_snapshot_writer_select
  ON public.teams FOR SELECT TO task3_roster_snapshot_writer USING (true);
CREATE POLICY task3_roster_snapshot_writer_lock
  ON public.teams FOR UPDATE TO task3_roster_snapshot_writer USING (true) WITH CHECK (true);
CREATE POLICY task3_roster_snapshot_writer_select
  ON public.team_members FOR SELECT TO task3_roster_snapshot_writer USING (true);
CREATE POLICY task3_roster_snapshot_writer_select
  ON public.profiles FOR SELECT TO task3_roster_snapshot_writer USING (true);
CREATE POLICY task3_roster_snapshot_writer_lock
  ON public.profiles FOR UPDATE TO task3_roster_snapshot_writer USING (true) WITH CHECK (true);

CREATE POLICY task3_roster_snapshot_writer_select
  ON public.tournament_registration_roster_snapshots
  FOR SELECT TO task3_roster_snapshot_writer USING (true);
CREATE POLICY task3_roster_snapshot_writer_insert
  ON public.tournament_registration_roster_snapshots
  FOR INSERT TO task3_roster_snapshot_writer WITH CHECK (true);
CREATE POLICY task3_roster_snapshot_writer_select
  ON public.tournament_registration_roster_snapshot_members
  FOR SELECT TO task3_roster_snapshot_writer USING (true);
CREATE POLICY task3_roster_snapshot_writer_insert
  ON public.tournament_registration_roster_snapshot_members
  FOR INSERT TO task3_roster_snapshot_writer WITH CHECK (true);

-- Normalize known application-role ACLs, then reject any remaining unexpected direct or
-- inherited DML path. The dedicated writer is the only non-owner allowed to INSERT.
DO $snapshot_acl_check$
DECLARE
  v_writer_oid oid := 'task3_roster_snapshot_writer'::regrole::oid;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS c
    CROSS JOIN LATERAL pg_catalog.aclexplode(
      coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))
    ) AS acl
    WHERE c.oid IN (
      'public.tournament_registration_roster_snapshots'::regclass,
      'public.tournament_registration_roster_snapshot_members'::regclass
    )
      AND acl.privilege_type IN ('INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER')
      AND acl.grantee NOT IN (c.relowner, v_writer_oid)
  ) THEN
    RAISE EXCEPTION 'Unexpected role retains direct DML privileges on a roster snapshot table.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('anon'::name), ('authenticated'::name), ('service_role'::name)
    ) AS app(role_name)
    CROSS JOIN (VALUES
      ('public.tournament_registration_roster_snapshots'::regclass),
      ('public.tournament_registration_roster_snapshot_members'::regclass)
    ) AS target(relid)
    WHERE has_table_privilege(app.role_name, target.relid, 'INSERT')
       OR has_table_privilege(app.role_name, target.relid, 'UPDATE')
       OR has_table_privilege(app.role_name, target.relid, 'DELETE')
       OR has_table_privilege(app.role_name, target.relid, 'TRUNCATE')
  ) THEN
    RAISE EXCEPTION 'An app role inherits direct mutation privileges on a roster snapshot table; resolve inherited grants before proceeding.';
  END IF;
END;
$snapshot_acl_check$;

DROP POLICY IF EXISTS tournament_registration_roster_snapshots_admin_read
  ON public.tournament_registration_roster_snapshots;
CREATE POLICY tournament_registration_roster_snapshots_admin_read
  ON public.tournament_registration_roster_snapshots
  FOR SELECT TO authenticated
  USING ((SELECT public.current_user_is_admin()) AND coalesce(auth.jwt() ->> 'aal', '') = 'aal2');

DROP POLICY IF EXISTS tournament_registration_roster_snapshot_members_admin_read
  ON public.tournament_registration_roster_snapshot_members;
CREATE POLICY tournament_registration_roster_snapshot_members_admin_read
  ON public.tournament_registration_roster_snapshot_members
  FOR SELECT TO authenticated
  USING ((SELECT public.current_user_is_admin()) AND coalesce(auth.jwt() ->> 'aal', '') = 'aal2');

-- Snapshot writes require the dedicated function-owner identity and no app-role INSERT grant.
-- current_user is changed to task3_roster_snapshot_writer only while the SECURITY DEFINER capture
-- function runs. Another nested trigger under its own owner cannot satisfy this check.
CREATE OR REPLACE FUNCTION public.require_registration_roster_snapshot_capture()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF current_user <> 'task3_roster_snapshot_writer' THEN
    RAISE EXCEPTION 'Registration roster snapshots may only be inserted by the dedicated capture function owner.'
      USING errcode = '42501';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.require_registration_roster_snapshot_capture()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reject_registration_roster_snapshot_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION 'Registration roster snapshot records are append-only.'
    USING errcode = '55000';
END;
$function$;
REVOKE ALL ON FUNCTION public.reject_registration_roster_snapshot_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS tournament_registration_roster_snapshots_insert_guard
  ON public.tournament_registration_roster_snapshots;
CREATE TRIGGER tournament_registration_roster_snapshots_insert_guard
  BEFORE INSERT ON public.tournament_registration_roster_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.require_registration_roster_snapshot_capture();
DROP TRIGGER IF EXISTS tournament_registration_roster_snapshots_append_only
  ON public.tournament_registration_roster_snapshots;
CREATE TRIGGER tournament_registration_roster_snapshots_append_only
  BEFORE UPDATE OR DELETE ON public.tournament_registration_roster_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.reject_registration_roster_snapshot_mutation();

DROP TRIGGER IF EXISTS tournament_registration_roster_snapshot_members_insert_guard
  ON public.tournament_registration_roster_snapshot_members;
CREATE TRIGGER tournament_registration_roster_snapshot_members_insert_guard
  BEFORE INSERT ON public.tournament_registration_roster_snapshot_members
  FOR EACH ROW EXECUTE FUNCTION public.require_registration_roster_snapshot_capture();
DROP TRIGGER IF EXISTS tournament_registration_roster_snapshot_members_append_only
  ON public.tournament_registration_roster_snapshot_members;
CREATE TRIGGER tournament_registration_roster_snapshot_members_append_only
  BEFORE UPDATE OR DELETE ON public.tournament_registration_roster_snapshot_members
  FOR EACH ROW EXECUTE FUNCTION public.reject_registration_roster_snapshot_mutation();

-- Membership RPCs and registration capture serialize on the parent team row. This trigger also
-- covers trusted direct membership writes that bypass the RPC, while app roles have no DML grant.
CREATE OR REPLACE FUNCTION public.lock_team_for_roster_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_team_ids uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_team_ids := ARRAY[NEW.team_id];
  ELSIF TG_OP = 'DELETE' THEN
    v_team_ids := ARRAY[OLD.team_id];
  ELSE
    v_team_ids := ARRAY[OLD.team_id, NEW.team_id];
  END IF;

  PERFORM 1
  FROM public.teams AS t
  WHERE t.id = ANY(v_team_ids)
  ORDER BY t.id
  FOR UPDATE;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.lock_team_for_roster_snapshot()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS team_members_roster_snapshot_lock ON public.team_members;
CREATE TRIGGER team_members_roster_snapshot_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.team_members
  FOR EACH ROW EXECUTE FUNCTION public.lock_team_for_roster_snapshot();

CREATE OR REPLACE FUNCTION public.capture_tournament_registration_roster()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = 'off'
AS $function$
DECLARE
  v_attempt integer;
  v_snapshot_id uuid;
  v_expected_roster integer;
  v_actual_roster integer;
  v_candidate_user_ids uuid[];
  v_solo_pubg_uid text;
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.registration_status IN ('pending', 'confirmed')
     AND (OLD.tournament_id IS DISTINCT FROM NEW.tournament_id
       OR OLD.team_id IS DISTINCT FROM NEW.team_id
       OR OLD.user_id IS DISTINCT FROM NEW.user_id
       OR OLD.reserved_slots IS DISTINCT FROM NEW.reserved_slots) THEN
    RAISE EXCEPTION 'Active registration identity changes are not supported. Cancel/reject the registration before registering a new roster.'
      USING errcode = '23514';
  END IF;

  IF NEW.registration_status NOT IN ('pending', 'confirmed') THEN
    RETURN NEW;
  END IF;

  -- Confirmation and slot-only changes preserve the original snapshot. Only INSERT or a
  -- cancelled/rejected -> pending/confirmed reactivation begins a new attempt.
  IF TG_OP = 'UPDATE'
     AND OLD.registration_status IN ('pending', 'confirmed') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND OLD.registration_status NOT IN ('cancelled', 'rejected') THEN
    RAISE EXCEPTION 'Only a cancelled or rejected registration can start a new registration snapshot attempt.'
      USING errcode = '23514';
  END IF;

  SELECT CASE t.tournament_type
    WHEN 'solo' THEN 1
    WHEN 'duo' THEN 2
    WHEN 'squad' THEN 4
    ELSE 0
  END
  INTO v_expected_roster
  FROM public.tournaments AS t
  WHERE t.id = NEW.tournament_id;
  IF NOT FOUND OR v_expected_roster = 0 THEN
    RAISE EXCEPTION 'Registration tournament format is not supported for roster snapshots.'
      USING errcode = '23514';
  END IF;
  IF NEW.reserved_slots IS DISTINCT FROM v_expected_roster THEN
    RAISE EXCEPTION 'Active registration reservation does not match the tournament roster size.'
      USING errcode = '23514';
  END IF;
  IF (v_expected_roster = 1 AND NEW.team_id IS NOT NULL)
     OR (v_expected_roster > 1 AND NEW.team_id IS NULL) THEN
    RAISE EXCEPTION 'Registration team identity does not match the tournament format.'
      USING errcode = '23514';
  END IF;

  IF NEW.team_id IS NOT NULL THEN
    -- Validate and lock the exact current team roster before storing it. The membership trigger
    -- uses this same parent lock, so no membership write can interleave with capture.
    PERFORM 1
    FROM public.teams AS t
    WHERE t.id = NEW.team_id
      AND t.leader_id = NEW.user_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Registration user must be the captain of the registered team.'
        USING errcode = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.team_members AS tm
      WHERE tm.team_id = NEW.team_id
        AND tm.user_id = NEW.user_id
    ) THEN
      RAISE EXCEPTION 'Registration captain must be a member of the registered team.'
        USING errcode = '23514';
    END IF;

    SELECT coalesce(array_agg(tm.user_id ORDER BY tm.user_id), ARRAY[]::uuid[]), count(*)::integer
    INTO v_candidate_user_ids, v_actual_roster
    FROM public.team_members AS tm
    WHERE tm.team_id = NEW.team_id;
    IF v_actual_roster <> v_expected_roster THEN
      RAISE EXCEPTION 'Registration roster size does not match the tournament format.'
        USING errcode = '23514';
    END IF;
    -- Hold share locks on every existing member profile through validation and snapshot insert.
    -- A concurrent profile UPDATE/DELETE must commit first or wait until this registration
    -- transaction completes, so the captured roster cannot pass validation on stale UID data.
    PERFORM p.id
    FROM public.team_members AS tm
    JOIN public.profiles AS p ON p.id = tm.user_id
    WHERE tm.team_id = NEW.team_id
    ORDER BY p.id
    FOR SHARE OF p;

    IF EXISTS (
      SELECT 1
      FROM public.team_members AS tm
      LEFT JOIN public.profiles AS p ON p.id = tm.user_id
      WHERE tm.team_id = NEW.team_id
        AND (p.id IS NULL OR p.pubg_uid IS NULL OR btrim(p.pubg_uid) = '')
    ) THEN
      RAISE EXCEPTION 'Every registered team member must have a profile and PUBG UID.'
        USING errcode = '23514';
    END IF;
  ELSE
    SELECT p.pubg_uid INTO v_solo_pubg_uid
    FROM public.profiles AS p
    WHERE p.id = NEW.user_id
    FOR SHARE;
    IF NOT FOUND OR v_solo_pubg_uid IS NULL OR btrim(v_solo_pubg_uid) = '' THEN
      RAISE EXCEPTION 'A solo registration requires an existing profile with a PUBG UID.'
        USING errcode = '23514';
    END IF;
    v_candidate_user_ids := ARRAY[NEW.user_id];
  END IF;

  -- One xact-scoped advisory lock per tournament serializes every registration attempt,
  -- including simultaneous solo/team or two-team attempts. The sanctioned Production
  -- register_tournament_with_slot RPC also locks the tournament row first; this advisory lock
  -- covers trusted direct writers without taking that parent row after a registration row lock.
  -- After a waiter acquires it under READ COMMITTED, these volatile-trigger SPI queries get a
  -- fresh statement snapshot and see the earlier committed attempt before doing overlap checks.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Roster registration capture requires READ COMMITTED isolation for race-safe overlap checks.'
      USING errcode = '25001';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('task3-roster-registration:' || NEW.tournament_id::text, 0)
  );

  -- A legacy active team registration without a complete snapshot has an unknown roster.
  -- Fail closed for this tournament rather than using today's team_members to guess it.
  IF EXISTS (
    SELECT 1
    FROM public.tournament_registrations AS r
    LEFT JOIN LATERAL (
      SELECT s.*
      FROM public.tournament_registration_roster_snapshots AS s
      WHERE s.registration_id = r.id
      ORDER BY s.attempt_number DESC
      LIMIT 1
    ) AS latest ON true
    LEFT JOIN LATERAL (
      SELECT count(*)::integer AS member_count,
             coalesce(bool_or(sm.user_id = r.user_id), false) AS has_captain
      FROM public.tournament_registration_roster_snapshot_members AS sm
      WHERE sm.snapshot_id = latest.id
    ) AS saved ON true
    WHERE r.tournament_id = NEW.tournament_id
      AND r.registration_status IN ('pending', 'confirmed')
      AND r.id <> NEW.id
      AND r.team_id IS NOT NULL
      AND (
        latest.id IS NULL
        OR latest.tournament_id IS DISTINCT FROM r.tournament_id
        OR latest.team_id IS DISTINCT FROM r.team_id
        OR latest.captain_user_id IS DISTINCT FROM r.user_id
        OR saved.member_count <> r.reserved_slots
        OR NOT saved.has_captain
      )
  ) THEN
    RAISE EXCEPTION 'An active legacy team registration has no complete trusted roster snapshot; cancel/reconcile it before accepting another registration in this tournament.'
      USING errcode = '23505';
  END IF;

  -- Compare the new candidate against immutable members of each active registration's latest
  -- attempt. A legacy solo row's user_id is its exact registered identity; legacy team members
  -- are never inferred from live membership and are handled by the fail-closed check above.
  IF EXISTS (
    SELECT 1
    FROM public.tournament_registrations AS r
    WHERE r.tournament_id = NEW.tournament_id
      AND r.registration_status IN ('pending', 'confirmed')
      AND r.id <> NEW.id
      AND r.team_id IS NULL
      AND r.user_id = ANY(v_candidate_user_ids)
  ) OR EXISTS (
    SELECT 1
    FROM public.tournament_registrations AS r
    JOIN LATERAL (
      SELECT s.id
      FROM public.tournament_registration_roster_snapshots AS s
      WHERE s.registration_id = r.id
      ORDER BY s.attempt_number DESC
      LIMIT 1
    ) AS latest ON true
    JOIN public.tournament_registration_roster_snapshot_members AS saved
      ON saved.snapshot_id = latest.id
    WHERE r.tournament_id = NEW.tournament_id
      AND r.registration_status IN ('pending', 'confirmed')
      AND r.id <> NEW.id
      AND saved.user_id = ANY(v_candidate_user_ids)
  ) THEN
    RAISE EXCEPTION 'A player in this exact registration roster is already registered in the tournament.'
      USING errcode = '23505';
  END IF;

  SELECT coalesce(max(s.attempt_number), 0) + 1
  INTO v_attempt
  FROM public.tournament_registration_roster_snapshots AS s
  WHERE s.registration_id = NEW.id;

  INSERT INTO public.tournament_registration_roster_snapshots (
    registration_id, tournament_id, team_id, captain_user_id, attempt_number
  ) VALUES (
    NEW.id, NEW.tournament_id, NEW.team_id, NEW.user_id, v_attempt
  )
  RETURNING id INTO v_snapshot_id;

  IF NEW.team_id IS NULL THEN
    INSERT INTO public.tournament_registration_roster_snapshot_members (
      snapshot_id, user_id, roster_role, source_joined_at
    ) VALUES (
      v_snapshot_id, NEW.user_id, 'solo_player', NULL
    );
  ELSE
    INSERT INTO public.tournament_registration_roster_snapshot_members (
      snapshot_id, user_id, roster_role, source_joined_at
    )
    SELECT v_snapshot_id, tm.user_id, tm.member_role, tm.joined_at
    FROM public.team_members AS tm
    WHERE tm.team_id = NEW.team_id
    ORDER BY tm.user_id;
  END IF;

  SELECT count(*)::integer
  INTO v_actual_roster
  FROM public.tournament_registration_roster_snapshot_members AS sm
  WHERE sm.snapshot_id = v_snapshot_id;
  IF v_actual_roster <> v_expected_roster THEN
    RAISE EXCEPTION 'Immutable snapshot does not contain the complete validated roster.'
      USING errcode = '23514';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.tournament_registration_roster_snapshot_members AS sm
    WHERE sm.snapshot_id = v_snapshot_id
      AND sm.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'Roster snapshot omitted the registration captain.'
      USING errcode = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

-- Remove API execution rights before attaching the trigger. The migration executor still owns
-- this function at this point, so trigger creation needs no temporary EXECUTE grant.
REVOKE ALL ON FUNCTION public.capture_tournament_registration_roster()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS tournament_registration_roster_snapshot_capture
  ON public.tournament_registrations;
CREATE TRIGGER tournament_registration_roster_snapshot_capture
  AFTER INSERT OR UPDATE OF registration_status, tournament_id, team_id, user_id, reserved_slots
  ON public.tournament_registrations
  FOR EACH ROW EXECUTE FUNCTION public.capture_tournament_registration_roster();

-- Move both SECURITY DEFINER trigger boundaries to the non-login writer role. It receives
-- CREATE and temporary SET ROLE membership only long enough to satisfy function-owner transfer.
-- The temporary membership is granted to the trusted migration executor, never to an API role.
DO $temporary_owner_transfer_privileges$
BEGIN
  IF current_setting('server_version_num')::integer >= 160000 THEN
    -- PG16+ can grant SET without inheriting the writer's object privileges.
    EXECUTE format(
      'GRANT task3_roster_snapshot_writer TO %I WITH INHERIT FALSE, SET TRUE',
      current_user
    );
  ELSE
    -- Older PostgreSQL versions have no per-membership INHERIT/SET options; this short-lived
    -- membership uses the executor role's NOINHERIT/INHERIT attribute until revoked below.
    EXECUTE format(
      'GRANT task3_roster_snapshot_writer TO %I',
      current_user
    );
  END IF;
END;
$temporary_owner_transfer_privileges$;
GRANT CREATE ON SCHEMA public TO task3_roster_snapshot_writer;
ALTER FUNCTION public.lock_team_for_roster_snapshot()
  OWNER TO task3_roster_snapshot_writer;
ALTER FUNCTION public.capture_tournament_registration_roster()
  OWNER TO task3_roster_snapshot_writer;
REVOKE CREATE ON SCHEMA public FROM task3_roster_snapshot_writer;
DO $temporary_owner_transfer_cleanup$
BEGIN
  EXECUTE format(
    'REVOKE task3_roster_snapshot_writer FROM %I',
    current_user
  );
END;
$temporary_owner_transfer_cleanup$;
DO $temporary_set_membership_check$
DECLARE
  v_executor_has_set boolean := false;
  v_writer_oid oid := 'task3_roster_snapshot_writer'::regrole::oid;
BEGIN
  IF NOT (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname = current_user) THEN
    IF current_setting('server_version_num')::integer >= 160000 THEN
      EXECUTE 'SELECT coalesce(bool_or(m.set_option), false) FROM pg_catalog.pg_auth_members AS m WHERE m.roleid = $1 AND m.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user)'
        INTO v_executor_has_set USING v_writer_oid;
      IF v_executor_has_set THEN
        RAISE EXCEPTION 'Temporary SET ROLE membership remained after function ownership transfer; transaction aborted.';
      END IF;
    ELSIF EXISTS (
      SELECT 1 FROM pg_catalog.pg_auth_members AS m
      WHERE m.roleid = v_writer_oid
        AND m.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user)
    ) THEN
      RAISE EXCEPTION 'Temporary writer-role membership remained after ownership transfer on this PostgreSQL version; transaction aborted.';
    END IF;
  END IF;
END;
$temporary_set_membership_check$;


DO $capture_function_acl_check$
DECLARE
  v_capture_oid oid := 'public.capture_tournament_registration_roster()'::regprocedure::oid;
  v_lock_oid oid := 'public.lock_team_for_roster_snapshot()'::regprocedure::oid;
  v_capture_owner oid;
  v_lock_owner oid;
BEGIN
  SELECT p.proowner INTO v_capture_owner
  FROM pg_catalog.pg_proc AS p
  WHERE p.oid = v_capture_oid;
  SELECT p.proowner INTO v_lock_owner
  FROM pg_catalog.pg_proc AS p
  WHERE p.oid = v_lock_oid;

  IF v_capture_owner IS DISTINCT FROM 'task3_roster_snapshot_writer'::regrole::oid
     OR v_lock_owner IS DISTINCT FROM 'task3_roster_snapshot_writer'::regrole::oid
     OR NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_proc AS p
       WHERE p.oid = v_capture_oid AND p.prosecdef
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_proc AS p
       WHERE p.oid = v_lock_oid AND p.prosecdef
     ) THEN
    RAISE EXCEPTION 'Registration capture or team-lock trigger function lost its dedicated SECURITY DEFINER owner; review its role and attributes.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS p
    CROSS JOIN LATERAL pg_catalog.aclexplode(
      coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))
    ) AS acl
    WHERE p.oid IN (v_capture_oid, v_lock_oid)
      AND acl.privilege_type = 'EXECUTE'
      AND acl.grantee <> p.proowner
  )
     OR has_function_privilege('anon', v_capture_oid, 'EXECUTE')
     OR has_function_privilege('authenticated', v_capture_oid, 'EXECUTE')
     OR has_function_privilege('service_role', v_capture_oid, 'EXECUTE')
     OR has_function_privilege('anon', v_lock_oid, 'EXECUTE')
     OR has_function_privilege('authenticated', v_lock_oid, 'EXECUTE')
     OR has_function_privilege('service_role', v_lock_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'An app role or non-owner role can execute a roster snapshot trigger function; remove the grant before proceeding.';
  END IF;
END;
$capture_function_acl_check$;

COMMENT ON TABLE public.tournament_registration_roster_snapshots IS
  'Immutable roster identity captured for one active tournament registration attempt.';
COMMENT ON TABLE public.tournament_registration_roster_snapshot_members IS
  'Immutable users who were part of a registration attempt; never derive historical eligibility from current team membership.';

COMMIT;
