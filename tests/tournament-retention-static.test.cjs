// File-only assertions. No database driver or SQL execution.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8')
const sql = read('deliverables/tournament-delete-unused-draft.v2.review.sql')
  .replace(/--.*/g,'').replace(/\s+/g,' ').trim()
const body = sql.split('$guard$')[1]
const check = (name,...tokens) => test(name,()=>{
  for(const token of tokens) assert.ok(sql.includes(token),token)
})
for(const [table,action] of Object.entries({
  tournament_registrations:'c',matches:'c',leaderboard_entries:'c',
  tournament_registration_roster_snapshots:'r',tournament_manual_coin_credits:'r'
})){
  test(table+' dependency and visibility guard',()=>{
    assert.ok(body.includes("('public."+table+"'::regclass,'"+action+"')"))
    assert.ok(body.includes('exists(select from public.'+table+' where tournament_id=p_id)'))
    assert.ok(body.split('array array[')[1].split('] loop')[0].includes("'public."+table+"'::regclass"))
  })
}
check('additional, missing and duplicate FKs','actual except all','expected except all',
  'k.conkey=array[a.attnum]','k.confkey=array[b.attnum]','k.convalidated')
check('ledger and manual credit ancestry',"starts_with(w.reference,'prize:'||p_id::text||':')",
  'public.tournament_manual_coin_credits where tournament_id=p_id','public.tournament_registrations where tournament_id=p_id')
check('historical state and unknown origins',"action not in ('tournament.created','tournament.edited')","errcode='55000'")
check('owner and RLS visibility',"c.relowner='postgres'::regrole","p.proowner='postgres'::regrole",
  'not row_security_active(c.oid)',"has_table_privilege(current_user,c.oid,'SELECT')","set row_security=on")
check('anonymous, ordinary and non-MFA administrator guards','auth.uid() is null',
  "is distinct from 'aal2'",'public.current_user_is_admin() is not true',
  "has_function_privilege('anon',f,'EXECUTE')","has_function_privilege(r.oid,f,'EXECUTE')")
check('stale title and timestamp','t.title is distinct from p_title','t.updated_at is distinct from p_updated_at')
check('parent lock before FK checks under read committed',"<> 'read committed'",'where id=p_id for update;')
test('no deletion path even with concurrent writers',()=>{
  const statements = body.replace(/'(?:''|[^'])*'/g,"''")
  assert.doesNotMatch(statements,/\b(delete|insert|merge|truncate|execute|return|call)\b|\bupdate\s+\w/i)
  assert.match(body,/raise exception 'Unproven lifetime history[^']+' using errcode='55000'; end $/)
  assert.ok(sql.endsWith('rollback;'))
})
test('helper pin agrees with existing room baseline',()=>{
  const hash=body.match(/md5\(p.prosrc\)='([a-f0-9]{32})'/)[1]
  assert.ok(read('supabase/migrations/20261223120000_match_room_publication.sql')
    .match(/'current_user_is_admin','','boolean',[^)]*/)[0].includes(hash))
})
