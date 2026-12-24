// No production client or env. Run with node --test tests/room-publication.test.cjs
const test=require('node:test')
const assert=require('node:assert/strict')
const {fixture,guard,cronCheck}=require('./room-fixture.cjs')
const {PGlite}=require('@electric-sql/pglite')
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0')
test('room publication, M05 eligibility, durable alerts and reminders', async t=>{
 let db=new PGlite()
 t.after(()=>db.close())
 const run=s=>db.exec(s)
 const rows=async(s,args=[])=>(await db.query(s,args)).rows
 const as=async(n,aal='aal2')=>run("reset role;set test.uid='"+id(n)+"';set test.aal='"+aal+"';set role authenticated")
 const admin=()=>as(99)
 const getter=(n=1)=>rows('select * from get_match_room_credentials($1)',[id(n)])
 const manage=async(action,release=null,pass='SECRET_1',match=1,reminder=null,version=null)=>{
  const v=version??(await rows("select version from admin_manage_room($1,'inspect')",[id(match)]))[0].version
  return (await rows('select * from admin_manage_room($1,$2,$3,$4,$5,$6,$7)',[id(match),action,v,'ROOM_123',pass,release,reminder]))[0]
 }
 const worker=()=>run("reset role;select dispatch_room_events()")
 const alerts=()=>rows("select * from notifications where not is_read order by user_id")
 const denied=p=>assert.rejects(p,{code:'42501'})
 const locked=async()=>{const [r]=await getter();assert.equal(r.released,false);assert.equal(r.room_password,null);assert.equal(r.room_id,null)}
 const future=ms=>new Date(Date.now()+ms).toISOString()
 await run(fixture.baseline)
 await run(guard)
 await run('grant execute on function my_room_tournaments() to anon')
 await assert.rejects(run(guard),/baseline changed/)
 await run('revoke execute on function my_room_tournaments() from anon')
 await run(fixture.routines)
 await run(`
 insert into user_roles values ('${id(99)}','admin');
 insert into tournaments values ('${id(1)}','duo','ongoing','test'),('${id(2)}','solo','ongoing','test');
 insert into matches(id,tournament_id,status,scheduled_at,credentials_release_at)
 select id,id,'scheduled',now()+interval '30 min',now()+interval '10 min' from tournaments;
 insert into tournament_registrations values
 ('${id(10)}','${id(1)}','${id(3)}','${id(20)}',2,'confirmed'),
 ('${id(11)}','${id(2)}','${id(6)}',null,1,'confirmed'),
 ('${id(12)}','${id(2)}','${id(7)}',null,1,'cancelled'),
 ('${id(13)}','${id(2)}','${id(8)}',null,1,'rejected');
 insert into tournament_registration_roster_snapshots values ('${id(30)}','${id(10)}',1,'${id(20)}','${id(1)}','${id(3)}');
 insert into tournament_registration_roster_snapshot_members values ('${id(30)}','${id(3)}'),('${id(30)}','${id(4)}');
 insert into team_members values ('${id(20)}','${id(3)}'),('${id(20)}','${id(5)}');`)
 await run('set role anon')
 await denied(getter());await denied(rows("select * from my_room_tournaments()"))
 await as(99,'aal1');await denied(manage('draft'));await denied(getter())
 await as(5);await denied(manage('inspect'));await denied(rows('select * from match_credentials'))
 await denied(rows('select dispatch_room_events()'));await denied(rows('select * from room_recipients($1)',[id(1)]))
 await admin()
 const first=await manage('inspect')
 assert.equal(first.state,'Not configured')
 assert.equal((await manage('draft')).state,'Draft')
 await assert.rejects(manage('publish',null,'SECRET_1',1,null,first.version),{code:'40001'})
 await as(4);await locked()
 await admin()
 await assert.rejects(manage('schedule',future(-1)),{code:'22023'})
 assert.equal((await manage('schedule',future(900000))).state,'Scheduled')
 await run('reset role')
 await assert.rejects(rows("update matches set scheduled_at=now()+interval '10 min' where id=$1",[id(1)]),{code:'23514'})
 await admin()
 await manage('schedule',future(300000))
 await run("reset role;update matches set scheduled_at=now()+interval '10 min'")
 await admin()
 const at=future(2000)
 assert.equal(+new Date((await manage('schedule',at)).release_at),+new Date(at))
 await as(4);await locked()
 await worker();assert.equal((await alerts()).length,0)
 const backup=await db.dumpDataDir()
 await db.close()
 db=new PGlite({loadDataDir:backup})
 await new Promise(r=>setTimeout(r,Math.max(0,Date.parse(at)-Date.now()+100)))
 await as(4);assert.equal((await getter())[0].room_password,'SECRET_1')
 await worker();await worker()
 const delivered=await alerts()
 assert.deepEqual(delivered.map(x=>x.user_id),[id(3),id(4)])
 assert.equal(delivered[0].title,'Room Details Available!')
 assert.equal(delivered[0].message,'Your tournament room is now open. Room ID and Password are ready.')
 assert.equal(delivered[0].room_match_id,id(1))
 await run('update match_credentials set notified=false')
 await worker();assert.equal((await alerts()).length,2)
 await as(3);assert.equal((await getter())[0].released,true)
 await as(5);await denied(getter());assert.equal((await alerts()).length,0)
 await admin();assert.equal((await manage('publish',null,'SECRET_2')).state,'Published')
 await assert.rejects(manage('publish',null,'SECRET_2'),{code:'22023'})
 await as(4);assert.equal((await getter())[0].room_password,'SECRET_2')
 assert.equal((await alerts())[0].title,'Room Details Updated!')
 await admin();assert.equal((await manage('revoke')).state,'Revoked')
 await as(4);await locked();assert.equal((await alerts()).length,0)
 await run("reset role;update matches set scheduled_at=now()+interval '14 minutes'")
 await admin();await manage('reminder',null,'',1,true)
 await worker();await worker()
 await run("update matches set reminded_for=null where reminder_enabled")
 await worker()
 assert.equal((await alerts()).filter(x=>x.notification_type==='match.reminder').length,2)
 await admin()
 await assert.rejects(rows("select admin_set_match_credentials($1,'x','y',true)",[id(1)]),{code:'40001'})
 await assert.rejects(manage('schedule',future(7200000)),{code:'22023'})
 await manage('schedule',future(600000))
 await as(4);await locked()
 await admin();await manage('revoke')
 await worker()
 assert.equal((await alerts()).filter(x=>x.notification_type==='match.credentials').length,0)
 await admin();await manage('publish',null,'SECRET_3',2)
 await as(6);assert.equal((await getter(2))[0].room_id,'ROOM_123')
 for(const n of [7,8,5]){await as(n);await denied(getter(2));assert.equal((await alerts()).length,0)}
 await run("reset role;update tournaments set status='cancelled'")
 await admin();assert.equal((await manage('inspect',null,'',2)).state,'Unavailable')
 for(const n of [6,99]){await as(n);await denied(getter(2))}
 await run("reset role;update tournaments set status='ongoing';update matches set status='cancelled'")
 await admin();assert.equal((await manage('inspect',null,'',2)).state,'Unavailable')
 await as(6);await denied(getter(2))
 await run('reset role')
 assert.doesNotMatch(JSON.stringify(await rows('select * from notifications')),/ROOM_123|SECRET_/)
 assert.doesNotMatch(JSON.stringify(await rows('select metadata from audit_logs')),/ROOM_123|SECRET_/)
})

test('Cron registration predicate fails closed on every mismatched field (no Cron installed)', async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec("create table mock_jobs(jobid int,jobname text,schedule text,database text,username text,command text,active boolean)")
 const check=async()=> (await db.query('select exists('+cronCheck+') as ok')).rows[0].ok
 assert.equal(await check(),false)
 await db.exec("insert into mock_jobs values(1,'bbz-room-events','10 seconds','postgres','postgres','select public.dispatch_room_events();',true)")
 assert.equal(await check(),true)
 for(const key of ['jobid','jobname','schedule','database','username','command','active']){
  await db.exec('begin;update mock_jobs set '+key+'=null')
  assert.equal(await check(),false,key)
  await db.exec('rollback')
 }
})

test('one failing event rolls back only its delivery, retries once, legacy setter cannot overwrite',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 const run=s=>db.exec(s)
 const rows=async s=>(await db.query(s)).rows
 await run(fixture.baseline)
 await run(fixture.routines)
 await run(`
 insert into user_roles values ('${id(99)}','admin');
 set test.uid='${id(99)}';set test.aal='aal2';
 insert into tournaments values ('${id(9)}','solo','ongoing','test');
 insert into tournament_registrations values ('${id(10)}','${id(9)}','${id(3)}',null,1,'confirmed');
 insert into matches(id,tournament_id,status,scheduled_at,credentials_release_at,reminder_enabled)
 select x,'${id(9)}','scheduled',now()+interval '10 min',now(),true
 from unnest(array['${id(1)}','${id(2)}','${id(3)}']::uuid[]) x;
 create function fail_marker() returns trigger language plpgsql as $$
 begin if new.match_id='${id(1)}' and new.notified then raise exception 'private error'; end if;return new;end $$;
 create trigger injected before update on match_credentials for each row execute function fail_marker();
 insert into match_credentials(match_id,room_id,room_password,publication)
 select id,'x','y','enabled' from matches where id<>'${id(3)}';
 select dispatch_room_events();
 `)
 const tally=()=>rows("select count(*)::int n from notifications where notification_type='match.credentials'")
 assert.deepEqual(await tally(),[{n:1}])
 assert.deepEqual(await rows("select count(*)::int n from notifications where notification_type='match.reminder'"),[{n:3}])
 assert.deepEqual(await rows("select match_id from match_credentials where not notified"),[{match_id:id(1)}])
 assert.deepEqual(await rows("select id from matches where room_retry_after>now()"),[{id:id(1)}])
 await run("drop trigger injected on match_credentials; select dispatch_room_events()")
 assert.deepEqual(await tally(),[{n:1}])
 await run("update matches set room_retry_after=now()-interval '1 second';select dispatch_room_events();select dispatch_room_events()")
 assert.deepEqual(await tally(),[{n:2}])
 await run(`set role authenticated;select admin_set_match_credentials('${id(3)}','x','y',false)`)
 await assert.rejects(rows(`select admin_set_match_credentials('${id(3)}','z','w',true)`),{code:'40001'})
 await run('reset role')
 assert.deepEqual(await tally(),[{n:3}])
})

test('persistent delivery and retry-marker failures cannot fill the batch; original setter semantics',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 const run=s=>db.exec(s)
 const count=async()=> (await db.query("select count(*)::int n from notifications")).rows[0].n
 await run(fixture.baseline)
 await run(`
 insert into user_roles values ('${id(99)}','admin');
 set test.uid='${id(99)}';set test.aal='aal2';
 insert into tournaments values ('${id(9)}','solo','ongoing','test');
 insert into tournament_registrations values ('${id(10)}','${id(9)}','${id(3)}',null,1,'confirmed');
 insert into matches(id,tournament_id,status,scheduled_at,credentials_release_at)
 select ('00000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid,'${id(9)}','scheduled',now()+interval '10 min',now()
 from generate_series(1,101) i;
 select admin_set_match_credentials('${id(1)}','old','old',false);`)
 assert.equal(await count(),0)
 await run(`select admin_set_match_credentials('${id(1)}','edited','new',true)`)
 assert.equal(await count(),1)
 await run('delete from notifications;delete from match_credentials')
 await run(fixture.routines)
 await run(`
 insert into match_credentials(match_id,room_id,room_password,publication) select id,'fixture','fixture','enabled' from matches;
 create function reject_delivery() returns trigger language plpgsql as $$
 begin if new.match_id<>'${id(101)}' then raise exception 'failure'; end if;return new;end $$;
 create trigger reject_delivery before update on match_credentials for each row execute function reject_delivery();
 create function reject_retry() returns trigger language plpgsql as $$ begin raise exception 'failure';end $$;
 create trigger reject_retry before update of room_retry_after on matches for each row execute function reject_retry();
 select dispatch_room_events(); select dispatch_room_events();`)
 assert.equal(await count(),1)
 assert.deepEqual((await db.query("select room_match_id from notifications")).rows,[{room_match_id:id(101)}])
})
