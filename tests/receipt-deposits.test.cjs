const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { PGlite } = require("@electric-sql/pglite");

test("receipt-only submission, mandatory verification, duplicates and legacy deposits", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const player = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const admin = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  const superAdmin = "cccccccc-cccc-cccc-cccc-cccccccccccc";
  const moderator = "dddddddd-dddd-dddd-dddd-dddddddddddd";
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql as $$ select current_setting('app.viewer')::uuid $$;
    create function auth.jwt() returns jsonb language sql as $$
      select jsonb_build_object('aal',current_setting('app.aal',true))
    $$;
    create table user_roles(user_id uuid,role text);
    insert into user_roles values ('${admin}','admin'),('${superAdmin}','super_admin'),
      ('${player}','player'),('${moderator}','moderator');
    create function current_user_is_admin() returns boolean language sql security definer set search_path='' as $$
      select auth.uid() is not null and coalesce(auth.jwt()->>'aal','')='aal2'
        and exists(select 1 from public.user_roles where user_id=auth.uid() and role in ('admin','super_admin'))
    $$;
    create table storage.objects(bucket_id text,name text);
    insert into storage.objects select 'payment-receipts','${player}/'||i from generate_series(1,6) i;
    create table payment_settings(id boolean,deposits_enabled boolean,easypaisa_account text,easypaisa_title text,
      jazzcash_account text,jazzcash_title text,min_deposit bigint,max_deposit bigint);
    insert into payment_settings values(true,true,'test','test','test','test',100,500);
    create table deposit_requests(id uuid primary key default gen_random_uuid(),user_id uuid,amount bigint,
      payment_method text,sender_account_reference text,transaction_reference text not null,receipt_path text,
      status text default 'pending',reviewed_by uuid,admin_note text,reviewed_at timestamptz,
      unique(user_id,receipt_path),unique(payment_method,transaction_reference));
    create unique index active_refs on deposit_requests(payment_method,lower(btrim(transaction_reference))) where status<>'rejected';
    alter table deposit_requests enable row level security;
    insert into deposit_requests(user_id,amount,payment_method,transaction_reference,receipt_path)
      values('${player}',100,'easypaisa','Old-123','${player}/1');
    insert into deposit_requests(user_id,amount,payment_method,transaction_reference,receipt_path,status,reviewed_by,reviewed_at)
      values('${player}',150,'easypaisa','Historic-1','${player}/6','approved','${admin}',now());
    create table wallets(id uuid default gen_random_uuid(),user_id uuid unique,balance bigint default 0,updated_at timestamptz);
    create table wallet_transactions(wallet_id uuid,user_id uuid,transaction_type text,amount bigint,balance_before bigint,
      balance_after bigint,status text,reference text unique,description text,processed_at timestamptz,processed_by uuid);
    create table audit_logs(actor_id uuid,action text,target_type text,target_id uuid,metadata jsonb);
    create table notifications(user_id uuid,title text,message text,notification_type text);
    create function wallet_create_deposit(p_amount bigint,p_method text,p_sender_reference text,p_transaction_reference text,p_receipt_path text)
      returns uuid language sql as $$ select null::uuid $$;
    revoke execute on function wallet_create_deposit from public;
    grant execute on function wallet_create_deposit to authenticated;
    -- Snapshot of the unchanged approval function for this disposable database only.
CREATE OR REPLACE FUNCTION public.admin_review_deposit(p_id uuid, p_approve boolean, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare r public.deposit_requests%rowtype; w public.wallets%rowtype; uid uuid:=auth.uid();
begin
 if not public.current_user_is_admin() then raise exception 'Admin access required.' using errcode='42501'; end if;
 select * into r from public.deposit_requests where id=p_id for update;
 if not found or r.status<>'pending' then raise exception 'Deposit is missing or already reviewed.' using errcode='40001'; end if;
 if p_approve then
  insert into public.wallets(user_id) values(r.user_id) on conflict(user_id) do nothing;
  select * into w from public.wallets where user_id=r.user_id for update;
  update public.wallets set balance=balance+r.amount,updated_at=now() where id=w.id;
  insert into public.wallet_transactions(wallet_id,user_id,transaction_type,amount,balance_before,balance_after,status,reference,description,processed_at,processed_by)
  values(w.id,r.user_id,'deposit',r.amount,w.balance,w.balance+r.amount,'completed','deposit:'||r.id::text,'Manually verified deposit',now(),uid);
  update public.deposit_requests set status='approved',admin_note=nullif(btrim(p_note),''),reviewed_by=uid,reviewed_at=now() where id=p_id;
 else
  update public.deposit_requests set status='rejected',admin_note=nullif(btrim(p_note),''),reviewed_by=uid,reviewed_at=now() where id=p_id;
 end if;
 insert into public.audit_logs(actor_id,action,target_type,target_id,metadata) values(uid,case when p_approve then 'payment.deposit.approved' else 'payment.deposit.rejected' end,'deposit',p_id,jsonb_build_object('amount',r.amount,'note',nullif(btrim(p_note),'')));
 insert into public.notifications(user_id,title,message,notification_type) values(r.user_id,case when p_approve then 'Deposit approved' else 'Deposit rejected' end,'Your PKR '||r.amount||' deposit was '||case when p_approve then 'approved and credited.' else 'rejected.' end,'wallet.deposit');
end; $function$;
    grant execute on function admin_review_deposit to authenticated, service_role;
  `);
  const history = async () => (await db.query("select * from deposit_requests order by receipt_path")).rows;
  const before = await history();
  await db.exec(fs.readFileSync("supabase/migrations/20261228090000_receipt_only_deposits.sql", "utf8"));
  assert.deepEqual(await history(),before);
  const submit = async (path,amount=200) => (await db.query(
    "select wallet_create_deposit($1,'easypaisa','Sender',p_receipt_path=>$2) id",[amount,path])).rows[0].id;
  const approve = (id,ref) => db.query("select admin_approve_deposit_receipt($1,$2)",[id,ref]);
  const legacy = (path,method) => db.query(
    "select wallet_create_deposit(200,$1,'Sender','Player-Claim',$2) id",[method,path]);
  const review = id => db.query("select admin_review_deposit($1,true)",[id]);
  const reject = id => db.query("select admin_reject_deposit($1)",[id]);
  const login = (uid,aal) => db.exec(`reset role; set app.viewer='${uid}'; set app.aal='${aal}'; set role authenticated`);
  await db.exec(`set app.viewer='${player}'; set role anon`);
  await assert.rejects(submit(player+"/2"),{code:"42501"});
  await assert.rejects(review(before[0].id),{code:"42501"});
  await db.exec("reset role; set role service_role");
  await assert.rejects(review(before[0].id),{code:"42501"});
  await login(player,"aal2");
  for (const path of [null,player+"/missing",admin+"/2"]) await assert.rejects(submit(path),{code:"22023"});
  await assert.rejects(legacy(player+"/missing","jazzcash"),{code:"22023"});
  await assert.rejects(submit(player+"/2",99),{code:"22023"});
  const id = await submit(player+"/2");
  await assert.rejects(submit(player+"/2"),{code:"23505"});
  await assert.rejects(approve(id,"Real-123"),{code:"42501"});
  const other = (await legacy(player+"/3","easypaisa")).rows[0].id;
  const jazz = (await legacy(player+"/4","jazzcash")).rows[0].id;
  const missing = await submit(player+"/5");
  await db.exec("reset role; delete from storage.objects where name like '%/5'");
  assert.ok((await history()).filter(d=>[id,other,jazz].includes(d.id)).every(d=>d.transaction_reference===null));
  for (const [uid,aal] of [[moderator,"aal2"],[admin,"aal1"],[superAdmin,"aal1"],[admin,""]]) {
    await login(uid,aal);
    await assert.rejects(approve(other,"Real-123"),{code:"42501"});
    await assert.rejects(reject(other),{code:"42501"});
  }
  await login(admin,"aal2");
  await assert.rejects(review(id),{code:"42501"});
  await assert.rejects(review(before[0].id),{code:"42501"});
  await assert.rejects(approve(before[0].id,"Different"),{code:"40001"});
  await assert.rejects(approve(before[1].id,"Historic-1"),{code:"40001"});
  await assert.rejects(approve(missing,"Missing-1"),{code:"40001"});
  await assert.rejects(approve(other,null),{code:"22023"});
  await assert.rejects(approve(id," "),{code:"22023"});
  await assert.rejects(approve(id,"old-123"),{code:"23505"});
  await approve(id,"Paid-123");
  await assert.rejects(approve(id,"Paid-124"),{code:"40001"});
  await assert.rejects(approve(other," PAID-123 "),{code:"23505"});
  await assert.rejects(approve(jazz,"paid-123"),{code:"23505"});
  await assert.rejects(approve(jazz,"HISTORIC-1"),{code:"23505"});
  await reject(other);
  await login(superAdmin,"aal2");
  await approve(before[0].id,"OLD-123");
  await db.exec(`reset role;
    create function fail_notification() returns trigger language plpgsql as $$
      begin raise exception 'Simulated late notification failure'; end $$;
    create trigger fail_last after insert on notifications for each row execute function fail_notification();`);
  const snapshot = async () => (await db.query(`select
    (select jsonb_agg(d order by d.id) from deposit_requests d) deposits,
    (select jsonb_agg(w) from wallets w) wallets,
    (select jsonb_agg(l order by l.reference) from wallet_transactions l) ledger,
    (select jsonb_agg(a order by a::text) from audit_logs a) audit,
    (select jsonb_agg(n order by n::text) from notifications n) notifications`)).rows;
  const baseline = await snapshot();
  await login(superAdmin,"aal2");
  await assert.rejects(approve(jazz,"Jazz-123"),/Simulated late notification failure/);
  await db.exec("reset role");
  assert.deepEqual(await snapshot(),baseline);
  await db.exec("drop trigger fail_last on notifications");
  await login(superAdmin,"aal2");
  await approve(jazz,"Jazz-123");
  await assert.rejects(approve(jazz,"Jazz-124"),{code:"40001"});
  await db.exec("reset role");
  assert.deepEqual((await history()).find(d=>d.id===before[1].id),before[1]);
  assert.equal((await db.query("select balance from wallets")).rows[0].balance,500);
  assert.equal((await db.query("select count(*) n from wallet_transactions")).rows[0].n,3);
  assert.deepEqual((await db.query("select status,transaction_reference from deposit_requests order by receipt_path")).rows,[
    {status:"approved",transaction_reference:"Old-123"},
    {status:"approved",transaction_reference:"Paid-123"},
    {status:"rejected",transaction_reference:null},
    {status:"approved",transaction_reference:"Jazz-123"},
    {status:"pending",transaction_reference:null},
    {status:"approved",transaction_reference:"Historic-1"},
  ]);

  await db.exec(`insert into storage.objects values
    ('payment-receipts','${admin}/own'),('payment-receipts','${superAdmin}/own')`);
  await login(admin,"aal2");
  const adminDeposit = await submit(admin+"/own");
  await login(superAdmin,"aal2");
  const superDeposit = (await legacy(superAdmin+"/own","jazzcash")).rows[0].id;
  await db.exec("reset role");
  for (const [owner,deposit,role] of [[admin,adminDeposit,"Admin"],[superAdmin,superDeposit,"Super Admin"]]) {
    await t.test(role+" cannot self-credit through either approval function", async () => {
      const unchanged = await snapshot();
      const denied = {code:"42501",message:/You cannot approve your own deposit request/};
      await login(owner,"aal2");
      await assert.rejects(approve(deposit,"Verified-999"),denied);
      await assert.rejects(review(deposit),{code:"42501"});
      // Retain the same JWT identity but exercise the definer-only guard past its ACL.
      await db.exec("reset role");
      await assert.rejects(review(deposit),denied);
      assert.deepEqual(await snapshot(),unchanged);
    });
  }
  await t.test("another reviewer can credit only once and owners can still reject", async () => {
    await login(superAdmin,"aal2");
    const results = await Promise.allSettled([approve(adminDeposit,"Other-101"),approve(adminDeposit,"Other-102")]);
    assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
    assert.equal(results.find(r=>r.status==="rejected").reason.code,"40001");
    await reject(superDeposit);
    await db.exec("reset role");
    const after = await history();
    assert.equal(after.find(d=>d.id===adminDeposit).reviewed_by,superAdmin);
    assert.equal(after.find(d=>d.id===superDeposit).status,"rejected");
    assert.deepEqual(after.find(d=>d.id===before[1].id),before[1]);
    assert.equal((await db.query("select count(*) n from wallet_transactions")).rows[0].n,4);
  });
});
