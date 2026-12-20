import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("team creation adds the creator as leader before auditing and returning", () => {
  const migration = readFileSync(
    join(process.cwd(), "supabase/migrations/20261219134200_m5_create_team_creator_membership.sql"),
    "utf8",
  );
  const teamInsert = migration.indexOf("insert into public.teams");
  const creatorMembership = migration.indexOf("INSERT INTO public.team_members (team_id, user_id, member_role)");
  const audit = migration.indexOf("insert into public.audit_logs", creatorMembership);
  const returnTeam = migration.indexOf("return v_team_id", audit);

  assert.ok(teamInsert >= 0);
  assert.ok(creatorMembership > teamInsert);
  assert.ok(audit > creatorMembership);
  assert.ok(returnTeam > audit);
  assert.match(migration, /VALUES \(v_team_id, uid, 'leader'\)/);
  assert.match(migration, /WHERE tm\.team_id = v_team_id\s+AND tm\.user_id = uid/);
});

test("team creation remains authenticated-only and keeps the existing security-definer setup", () => {
  const migration = readFileSync(
    join(process.cwd(), "supabase/migrations/20261219134200_m5_create_team_creator_membership.sql"),
    "utf8",
  );
  assert.match(migration, /security definer\s+set search_path = ''\s+set row_security = 'off'/i);
  assert.match(migration, /if uid is null then\s+raise exception 'Authentication required\.'/i);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.create_team\(text, text, text\) FROM PUBLIC, anon/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.create_team\(text, text, text\) TO authenticated/i);
});
