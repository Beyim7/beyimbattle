-- Keep both existing payment reference uniqueness indexes and receipt-path uniqueness.
-- Pending/rejected receipts may have no provider ID. Approval never can.
begin;
set local lock_timeout = '3s';

-- Fail closed if the original RPCs are missing or there are unreviewed overloads.
do $$
begin
  perform 'public.wallet_create_deposit(bigint,text,text,text,text)'::regprocedure;
  perform 'public.admin_review_deposit(uuid,boolean,text)'::regprocedure;
  if (select count(*) from pg_proc where pronamespace='public'::regnamespace
      and proname in ('wallet_create_deposit','admin_review_deposit')) <> 2 then
    raise exception 'Unexpected deposit RPC overloads';
  end if;
end;
$$;

alter table public.deposit_requests
  alter column transaction_reference drop not null,
  add constraint approved_deposit_requires_reference
    check (status <> 'approved' or transaction_reference is not null) not valid;

-- Prevent reuse of an approved ID even if the second request switches providers.
-- Historical collisions must stop installation, never rewrite old payments.
create unique index deposit_approved_reference_unique
  on public.deposit_requests (lower(btrim(transaction_reference)))
  where status = 'approved';

-- Accept the legacy argument for wire compatibility only. Never store it.
-- Both trailing parameters need defaults; the receipt remains mandatory below.
create or replace function public.wallet_create_deposit(
  p_amount bigint, p_method text, p_sender_reference text,
  p_transaction_reference text default null, p_receipt_path text default null
) returns uuid language plpgsql security definer
set search_path = '' set row_security = off
as $$
declare
  uid uuid := auth.uid();
  req uuid;
  settings public.payment_settings%rowtype;
begin
  if uid is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_amount is null or p_amount <= 0
     or p_sender_reference is null or char_length(btrim(p_sender_reference)) not between 3 and 120
     or p_receipt_path is null or p_receipt_path not like uid::text||'/%' then
    raise exception 'Invalid deposit details.' using errcode='22023';
  end if;
  if p_method is null or p_method not in ('easypaisa','jazzcash') then
    raise exception 'Unsupported payment method.' using errcode='22023';
  end if;
  if not exists(select 1 from storage.objects o where o.bucket_id='payment-receipts' and o.name=p_receipt_path) then
    raise exception 'A valid uploaded receipt is required.' using errcode='22023';
  end if;
  select * into settings from public.payment_settings where id=true;
  if settings.deposits_enabled is not true
     or (p_method='easypaisa' and (settings.easypaisa_account is null or settings.easypaisa_title is null))
     or (p_method='jazzcash' and (settings.jazzcash_account is null or settings.jazzcash_title is null)) then
    raise exception 'Deposits are temporarily unavailable.' using errcode='55000';
  end if;
  if p_amount<settings.min_deposit or p_amount>settings.max_deposit then
    raise exception 'Amount outside configured deposit limits.' using errcode='22023';
  end if;
  insert into public.deposit_requests(user_id,amount,payment_method,sender_account_reference,transaction_reference,receipt_path)
  values(uid,p_amount,p_method,btrim(p_sender_reference),null,p_receipt_path) returning id into req;
  insert into public.audit_logs(actor_id,action,target_type,target_id,metadata)
  values(uid,'payment.deposit.submitted','deposit',req,jsonb_build_object('amount',p_amount,'method',p_method));
  insert into public.notifications(user_id,title,message,notification_type)
  values(uid,'Deposit submitted','Your PKR '||p_amount||' deposit request is pending review.','wallet.deposit');
  return req;
end;
$$;

-- Guard the credit branch itself, even for internal callers. The row is locked
-- before inspecting its owner. Rejection and the existing credit steps are retained.
CREATE OR REPLACE FUNCTION public.admin_review_deposit(p_id uuid, p_approve boolean, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare r public.deposit_requests%rowtype; w public.wallets%rowtype; uid uuid:=auth.uid();
begin
 if public.current_user_is_admin() is not true then raise exception 'Admin access required.' using errcode='42501'; end if;
 select * into r from public.deposit_requests where id=p_id for update;
 if not found or r.status<>'pending' then raise exception 'Deposit is missing or already reviewed.' using errcode='40001'; end if;
 if p_approve then
  if uid is null or uid = r.user_id then
    raise exception 'You cannot approve your own deposit request. Another authorized administrator must review it.' using errcode='42501';
  end if;
  if r.transaction_reference is null then
    raise exception 'A verified payment reference is required.' using errcode='23514';
  end if;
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

-- Only the definer wrappers below may invoke the review implementation.
-- An old client must not approve a pending row that already has a player-supplied ID.
revoke execute on function public.admin_review_deposit(uuid,boolean,text)
  from public, anon, authenticated, service_role;
do $$
begin
  if exists (select 1 from pg_roles where rolname in ('anon','authenticated','service_role')
    and has_function_privilege(oid,'public.admin_review_deposit(uuid,boolean,text)','execute'))
    or not has_function_privilege(current_user,'public.admin_review_deposit(uuid,boolean,text)','execute') then
    raise exception 'Unsafe deposit review permissions';
  end if;
end;
$$;

-- Rejection cannot select the credit branch, even with a null or missing note.
create function public.admin_reject_deposit(p_id uuid, p_note text default null)
returns void language plpgsql security definer
set search_path = '' set row_security = off
as $$
begin
  if public.current_user_is_admin() is not true then
    raise exception 'Admin access required.' using errcode='42501';
  end if;
  perform public.admin_review_deposit(p_id,false,p_note);
end;
$$;
revoke all on function public.admin_reject_deposit(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.admin_reject_deposit(uuid,text) to authenticated;

-- Check ownership under lock before binding a reference or calling the credit path.
create function public.admin_approve_deposit_receipt(p_id uuid, p_reference text, p_note text default null)
returns void language plpgsql security definer
set search_path = '' set row_security = off
as $$
declare
  reviewer uuid := auth.uid();
  depositor uuid;
begin
  if reviewer is null or public.current_user_is_admin() is not true then
    raise exception 'Admin access required.' using errcode='42501';
  end if;
  select user_id into depositor from public.deposit_requests
  where id=p_id and status='pending' for update;
  if not found then
    raise exception 'Deposit is missing or already reviewed.' using errcode='40001';
  end if;
  if reviewer = depositor then
    raise exception 'You cannot approve your own deposit request. Another authorized administrator must review it.' using errcode='42501';
  end if;
  if p_reference is null or char_length(btrim(p_reference)) not between 4 and 120
     or p_reference ~ '[[:cntrl:]]' then
    raise exception 'Invalid payment reference.' using errcode='22023';
  end if;
  -- Legacy pending references require independent matching. Preserve original spelling.
  update public.deposit_requests d
  set transaction_reference=coalesce(d.transaction_reference,btrim(p_reference))
  where d.id=p_id and d.status='pending'
    and (d.transaction_reference is null or lower(btrim(d.transaction_reference))=lower(btrim(p_reference)))
    and d.receipt_path like d.user_id::text||'/%'
    and exists (select 1 from storage.objects o where o.bucket_id='payment-receipts' and o.name=d.receipt_path);
  if not found then
    raise exception 'Pending receipt unavailable or reference mismatch.' using errcode='40001';
  end if;
  perform public.admin_review_deposit(p_id,true,p_note);
end;
$$;
revoke all on function public.admin_approve_deposit_receipt(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.admin_approve_deposit_receipt(uuid,text,text) to authenticated;
commit;
