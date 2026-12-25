// Disposable PostgreSQL only. No Supabase credentials, protected migrations or application writes.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fixture, id } = require("./admin-inbox-fixture.cjs");

test("admin inbox: delivery, authorization, transitions, per-admin receipts and pending work", async t => {
  const db = await fixture();
  t.after(() => db.close());
  const run = sql => db.exec(sql);
  const rows = async (sql, args=[]) => (await db.query(sql,args)).rows;
  const as = (n,aal='aal2') => run(`reset role;set test.uid='${id(n)}';set test.aal='${aal}';set role authenticated`);
  const snapshot = async (section='',view='all',page=0) =>
    (await rows("select admin_inbox_snapshot($1,$2,$3) as feed",[section,view,page]))[0].feed;
  const mark = (action,event={}) => rows("select admin_inbox_mark($1,$2,$3)",[action,event.id??null,event.revision??null]);
  const denied = promise => assert.rejects(promise, {code:'42501'});
  await as(1);
  assert.equal((await snapshot()).total,1);
  await run(`reset role;
    insert into contact_messages values ('${id(10)}','new',now(),'PRIVATE');
    insert into deposit_requests values ('${id(11)}','pending');
    insert into withdrawal_requests values ('${id(12)}','pending');
    insert into tournament_registrations values ('${id(13)}','pending');
    insert into teams values ('${id(14)}');
    insert into profiles values ('${id(15)}');
    insert into matches values ('${id(16)}','live');
    insert into match_results values ('${id(16)}',false);
    insert into audit_logs values ('${id(17)}','match.results_saved','${id(16)}');
    insert into tournaments values ('${id(18)}','completed',100);
    insert into wallet_transactions values ('${id(19)}','pending','withdrawal','PRIVATE',200);
    insert into audit_logs values ('${id(20)}','payment.deposit.submitted','${id(11)}');
    insert into admin_mfa_audit_events values ('${id(21)}');
  `);
  await as(1);
  const first = await snapshot();
  assert.equal(first.total,10);
  assert.doesNotMatch(JSON.stringify(first),/PRIVATE/);
  assert.deepEqual(first.badges.finance,{unread:2,pending:2});
  for(const section of ['notifications','registrations','tournaments','matches'])assert.ok(first.badges[section].pending);
  assert.equal(first.badges.users.unread,2);
  const w=first.items.find(i=>i.kind==='withdrawal');
  await mark('read',w);
  await mark('read',w);
  await mark('archive',w);
  assert.deepEqual((await snapshot()).badges.finance,{unread:1,pending:2});
  await as(2);
  assert.equal((await snapshot('','unread')).total,10);
  assert.equal((await rows('select * from admin_inbox_receipts')).length,0);
  await as(1);
  assert.equal((await snapshot('','unread')).total,9);
  await mark('all');
  assert.equal((await snapshot('','unread')).total,0);
  assert.equal((await snapshot('','pending')).total,7);
  await run(`reset role;
    update withdrawal_requests set status='approved';
    update deposit_requests set status='pending';
    update contact_messages set status='resolved';
    update tournament_registrations set registration_status='confirmed';
    update match_results set is_verified=true;
    update matches set status='completed';
    insert into audit_logs values ('${id(22)}','match.results_published','${id(16)}');
    insert into wallet_transactions values ('${id(23)}','completed','prize','prize:${id(18)}:recipient',100);
    insert into audit_logs values ('${id(24)}','tournament.prizes_distributed','${id(18)}');
  `);
  await as(1);
  await mark('read',w);
  assert.equal((await snapshot('finance','unread')).total,1);
  assert.equal((await snapshot('','pending')).total,3);
  const done=(await snapshot('notifications','unread')).items[0];
  await mark('archive',done);
  await mark('all');
  assert.equal((await snapshot('','archived')).total,1);
  assert.equal((await snapshot()).total,9);
  await mark('restore',done);
  assert.equal((await snapshot()).total,10);
  await denied(rows("update admin_inbox_events set pending=false"));
  await denied(rows("delete from admin_inbox_receipts"));
  await denied(rows("select inbox_put('fake',gen_random_uuid(),'users','created',now())"));
  for(const [n,aal] of [[1,'aal1'],[2,'aal1'],[2,''],[3,'aal2'],[4,'aal2']]){
    await as(n,aal);
    await denied(snapshot());
    await denied(mark('all'));
    for(const table of ['admin_inbox_events','admin_inbox_receipts'])
      assert.equal((await rows('select * from '+table)).length,0);
  }
  await run('reset role;set role anon');
  await denied(snapshot());
  await denied(rows('select * from admin_inbox_events'));
  await run("reset role;insert into teams select gen_random_uuid() from generate_series(1,35);delete from contact_messages");
  await as(2);
  assert.equal((await snapshot()).total,44);
  assert.equal((await snapshot('users','all',1)).items.length,7);
  await run(`reset role;
    update support_tickets set status='resolved' where id='${id(8)}';
    insert into audit_logs select gen_random_uuid(), action, gen_random_uuid()
      from unnest(array['team.updated','user_role.updated','payment.settings.updated',
        'platform.settings_updated','leaderboard.achievements_updated','wallet.reversal',
        'tournament.manual_coins_credited','registration.slot_released','match.participants_assigned',
        'unrelated']) action;
    insert into wallet_transactions values ('${id(31)}','failed','prize','PRIVATE',125);
  `);
  await as(2);
  const summary=await snapshot('','summary');
  assert.equal(summary.items.length,0);
  assert.equal(summary.badges.settings.unread,2);
  assert.equal(summary.badges.leaderboard.unread,1);
  assert.equal(summary.badges['user-coins'].unread,1);
  assert.equal(summary.badges.logs.unread,3);
  assert.equal((await snapshot()).total,54);
  const ticket=(await snapshot('notifications')).items[0];
  await mark('archive',ticket);
  await run("reset role;update support_tickets set status='in_progress' where status='resolved'");
  await as(2);
  assert.deepEqual((await snapshot()).badges.notifications,{unread:1,pending:1});
  assert.equal((await snapshot('notifications','archived')).total,0);
  await run(`reset role;delete from user_roles where user_id='${id(2)}'`);
  await as(2);
  await denied(snapshot());
  await denied(mark('all'));
  assert.equal((await rows("select * from admin_inbox_receipts")).length,0);
  assert.deepEqual((await rows("select tablename from pg_publication_tables where pubname='supabase_realtime' order by 1")).map(r=>r.tablename),['admin_inbox_events','admin_inbox_receipts']);
});

// Verify the installed objects and grants, not just strings in the migration.
test("admin inbox: trigger inventory, hardened functions, RLS, backfill and transaction safety", async t => {
  const db = await fixture(`
    insert into deposit_requests values ('${id(50)}','approved'),('${id(51)}','pending');
    insert into withdrawal_requests values ('${id(52)}','approved');
    insert into contact_messages values ('${id(53)}','in_review');
    insert into tournament_registrations values ('${id(54)}','pending');
    insert into tournaments values ('${id(55)}','completed',200);
    insert into matches values ('${id(56)}','scheduled');
    insert into match_results values ('${id(56)}',false);
    insert into wallet_transactions values ('${id(57)}','pending','prize','PRIVATE',100);
  `);
  t.after(()=>db.close());
  const run = sql=>db.exec(sql);
  const rows = async sql=>(await db.query(sql)).rows;
  const denied = promise => assert.rejects(promise, {code:'42501'});
  const login = () => run(`reset role;set test.uid='${id(1)}';set test.aal='aal2';set role authenticated`);
  const feed = async ()=>(await rows("select admin_inbox_snapshot() f"))[0].f;
  const triggers = await rows(`select tgrelid::regclass::text as source from pg_trigger
    where tgfoid='public.capture_admin_inbox()'::regprocedure and tgenabled='O' order by 1`);
  assert.deepEqual(triggers.map(r=>r.source), ['admin_mfa_audit_events','audit_logs','contact_messages',
    'deposit_requests','matches','profiles','support_tickets','teams','tournament_registrations',
    'tournaments','wallet_transactions','withdrawal_requests']);
  const functions = await rows(`select proname,prosecdef,proconfig,
    has_function_privilege('anon',oid,'execute') as anon,
    has_function_privilege('authenticated',oid,'execute') as auth
    from pg_proc where pronamespace='public'::regnamespace and proname like '%inbox%'`);
  assert.equal(functions.length,5);
  for(const f of functions){
    assert.equal(f.anon,false);
    assert.equal(f.auth,['admin_inbox_snapshot','admin_inbox_mark'].includes(f.proname));
    assert.equal(f.prosecdef,['capture_admin_inbox','admin_inbox_mark'].includes(f.proname));
    assert.ok(f.proconfig.includes('row_security=on') && f.proconfig.includes('search_path=""'));
  }
  for(const role of ['anon','authenticated']){
    await run('reset role;set role '+role);
    for(const table of ['admin_inbox_receipts','admin_inbox_events']){
      for(const sql of ['insert into '+table+' default values','update '+table+' set id=id','delete from '+table])
        await denied(rows(sql));
      if(role==='anon')await denied(rows('select * from '+table));
    }
    await denied(rows("select admin_inbox_mark('all')"));
  }
  await login();
  const initial=await feed();
  assert.equal(initial.total,8);
  assert.ok(initial.items.every(i=>i.pending && i.unread));
  await run("select admin_inbox_mark('all');reset role;update deposit_requests set status=status;update support_tickets set status=status");
  await run(`update matches set status='live';
    insert into matches values ('${id(58)}','scheduled');
    insert into audit_logs values ('${id(59)}','match.results_saved','${id(58)}');
    insert into audit_logs values ('${id(60)}','wallet.credit','${id(61)}');
    insert into wallet_transactions values ('${id(62)}','failed','deposit','PRIVATE',100);
    update wallet_transactions set status='completed' where id='${id(57)}';`);
  await run(`begin;insert into profiles values ('${id(63)}');rollback;`);
  await login();
  const next=await feed();
  assert.equal(next.total,10);
  assert.deepEqual(next.badges.finance,{unread:2,pending:2});
  assert.deepEqual(next.badges.matches,{unread:1,pending:1});
  assert.equal(next.items.find(i=>i.source_id===id(58)).stage,'scheduled');
  assert.equal(next.items.find(i=>i.source_id===id(56)).revision,initial.items.find(i=>i.source_id===id(56)).revision);
  const credit=next.items.find(i=>i.stage==='wallet.credit');
  await run(`select admin_inbox_mark('restore','${credit.id}','${credit.revision}')`);
  assert.equal((await feed()).badges.finance.unread,2);
  await assert.rejects(rows("select admin_inbox_mark('delete')"),{code:'22023'});
  // A broken inbox must not roll back a legitimate source insert or grant direct access.
  await run(`reset role; alter table admin_inbox_events add constraint simulated_failure check(kind<>'contact') not valid;
    grant insert on contact_messages to anon; set role anon;
    insert into contact_messages values ('${id(64)}','new'); reset role`);
  assert.equal((await rows("select * from contact_messages")).length,2);
  assert.equal((await rows("select * from admin_inbox_events where kind='contact'")).length,1);
  await run(`alter table admin_inbox_events drop constraint simulated_failure;
    set role anon;insert into contact_messages values ('${id(65)}','new')`);
  await denied(rows("select * from admin_inbox_events"));
  await login();
  assert.equal((await feed()).badges.notifications.unread,1);
});
