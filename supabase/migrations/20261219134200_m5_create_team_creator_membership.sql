-- Follow-up fix: create_team previously inserted the team row without adding its creator
-- to team_members. The dashboard lists teams by membership, leaving new teams invisible.
BEGIN;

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

  -- The creator must be a team member immediately so dashboard membership queries
  -- can find the new team and captain-only actions are available after refresh.
  IF NOT EXISTS (
    SELECT 1
    FROM public.team_members AS tm
    WHERE tm.team_id = v_team_id
      AND tm.user_id = uid
  ) THEN
    INSERT INTO public.team_members (team_id, user_id, member_role)
    VALUES (v_team_id, uid, 'leader');
  END IF;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (uid, 'team.created', 'team', v_team_id, jsonb_build_object('name', clean_name));

  return v_team_id;
end;
$$;


REVOKE ALL ON FUNCTION public.create_team(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_team(text, text, text) TO authenticated;

COMMIT;
