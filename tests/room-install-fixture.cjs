// Only called after verifying the disposable cluster directory and version.
const assert=require('node:assert/strict')
const read=p=>require('node:fs').readFileSync(p,'utf8').replace(/\r/g,'')
const core=read('supabase/migrations/20261223120000_match_room_publication.sql')
const contract=read('supabase/migrations/20261223120100_match_room_cron.sql').match(/do \$contract\$[\s\S]*?end \$contract\$;/)[0]
module.exports=async db=>{
 const run=s=>db.query(s)
 assert.equal((await run('select current_database() d')).rows[0].d,'postgres')
 const base=read('tests/room-baseline.sql').replace(/^create role .*$/gm,'')
 .replace(/create table matches\(room_version.*?,id uuid/,'create table matches(id uuid')
 .replace(/create table match_credentials\(publication.*?,match_id uuid/,'create table match_credentials(match_id uuid')
 .replace('room_event text,room_match_id uuid,','').replace(/create unique index fixture_event.*;/,'')
 .replace('using (user_id=auth.uid())','using (user_id=(select auth.uid()))')
 const validator=read('deliverables/M05-room-discovery-fix.reviewed.sql').match(/CREATE OR REPLACE FUNCTION public.m05_validate_capture[\s\S]*?\$validate\$;/)[0]
 await run(base.replace(/^create role .*$/gm,""))
 await run(validator)
 await run(`
 revoke execute on function m05_validate_capture() from public;
 create trigger zz_m05_validate_capture after insert or update of registration_status,registered_at,tournament_id,team_id,user_id,reserved_slots on tournament_registrations for each row execute function m05_validate_capture();
 create table auth.users(id uuid primary key);
 alter table matches add unique(tournament_id,match_number),add foreign key(tournament_id) references tournaments(id) on delete cascade;
 alter table match_credentials add foreign key(match_id) references matches(id) on delete cascade,add foreign key(updated_by) references auth.users(id) on delete set null;
 alter table notifications add primary key(id),add foreign key(user_id) references auth.users(id) on delete cascade;
 create function set_updated_at() returns trigger language plpgsql as $$begin new.updated_at=now();return new;end$$;
 create trigger matches_set_updated_at before update on matches for each row execute function set_updated_at();
 create policy matches_public_read on matches for select to anon,authenticated using(exists(select 1 from tournaments t where t.id=matches.tournament_id and (t.status<>'draft' or (select current_user_is_admin()))));
 grant select,insert,update,delete,trigger,references on matches to authenticated,anon;
 create policy notifications_mark_own_read on notifications for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
 create table unrelated(id uuid primary key);
 create publication supabase_realtime for table unrelated;
 `)
 const security=core.match(/do \$security\$[\s\S]*?end \$security\$;/)[0]
 await run("set search_path=pg_catalog")
 const checkBaseline=async()=>{
   for(const role of ['anon','authenticated']){
     const {rows}=await db.query("select p from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRIGGER','REFERENCES','TRUNCATE','MAINTAIN']) p where has_table_privilege($1::name,'public.matches',p) order by p",[role])
     assert.deepEqual(rows.map(row=>row.p),['DELETE','INSERT','REFERENCES','SELECT','TRIGGER','UPDATE'])
   }
 }
 await checkBaseline()
 await run(security)
 const drift=async (sql,guard,err)=>{
   await run('begin;'+sql)
   try{await assert.rejects(run(guard),err)}finally{await run('rollback')}
 }
 for(const role of ['anon','authenticated']){
   for(const privilege of ['TRUNCATE','MAINTAIN']){
     await drift('grant '+privilege+' on public.matches to '+role,security,/Unexpected room ownership or client privileges/)
   }
   await drift('alter role '+role+' bypassrls',security,/Unexpected room ownership or client privileges/)
 }
 await drift('grant update(title) on public.notifications to authenticated',security,/Unexpected room ownership or client privileges/)
 await drift('create policy bad on public.matches for update using(true)',security,/policy/)
 await drift('alter policy notifications_select_own on public.notifications using(true)',security,/policy/)
 await drift('alter table public.tournament_registrations disable trigger zz_m05_validate_capture',security,/M05/)
 await drift('alter publication supabase_realtime add table public.notifications',security,/publication/)
 await run('reset search_path')
 await run(core)
 await checkBaseline()
 console.log("PASS: both client ACLs preserved, TRUNCATE, MAINTAIN, BYPASSRLS and notification write drift rejected")
 assert.deepEqual((await run("select tablename from pg_publication_tables where pubname='supabase_realtime' order by tablename")).rows.map(r=>r.tablename),['matches','unrelated'])
 await run("set search_path=pg_catalog")
 await run(contract)
 await drift('alter function public.dispatch_room_events(uuid) security invoker',contract,/contract/)
 await drift('grant execute on function public.dispatch_room_events(uuid) to authenticated',contract,/contract/)
 for(const suffix of ['', " default '00000000-0000-0000-0000-000000000001'"]){
   await drift('drop function public.dispatch_room_events(uuid);'+core.match(/create function public.dispatch_room_events[\s\S]*?end \$worker\$;/)[0].replace(' default null',suffix)+' revoke execute on function public.dispatch_room_events(uuid) from public;',contract,/contract/)
 }
 await run("reset search_path;insert into auth.users values(gen_random_uuid()),(gen_random_uuid());insert into notifications(user_id) select id from auth.users;select set_config('test.uid',id::text,false) from auth.users limit 1;set role authenticated")
 assert.deepEqual((await run("select user_id::text=current_setting('test.uid') own from notifications")).rows,[{own:true}])
 await run("reset role")
 console.log('PASS: installation, RLS, drift rejection, publication preservation and worker contract')
}
