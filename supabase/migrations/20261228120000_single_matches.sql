-- Independent roster and results. Existing tournaments, matches and wallet RPCs are untouched.
begin;
set local lock_timeout='3s';
create schema single_match;
revoke all on schema single_match from public, anon, authenticated, service_role;

create table single_match.events (
 id uuid primary key default gen_random_uuid(),
 creation_token uuid not null unique,
 title text not null check(length(btrim(title)) between 3 and 100),
 mode text not null check(mode in ('Solo','Duo','Squad')),
 map text not null check(map in ('Erangel','Miramar','Sanhok','Vikendi','Livik','Karakin','Nusa','Rondo')),
 starts timestamptz not null check(isfinite(starts)),
 deadline timestamptz not null check(isfinite(deadline) and deadline<=starts),
 capacity int not null check(capacity between 1 and 100),
 budget bigint not null check(budget between 0 and 100000000),
 fee int not null check(fee between 0 and 1000000),
 rules text not null check(length(btrim(rules)) between 1 and 4000),
 prizes text not null default '' check(length(prizes)<=2000),
 status text not null default 'Draft' check(status in ('Draft','Upcoming','Registration Closed','Room Ready','Room Published','Live','Completed','Cancelled')),
 revision int not null default 0,
 notes text check(length(notes)<=2000)
);
create index single_schedule on single_match.events(starts desc,id);
create table single_match.rooms (
 event uuid primary key references single_match.events,
 code text not null check(length(btrim(code)) between 1 and 64),
 secret text not null check(length(btrim(secret)) between 1 and 64),
 visible boolean not null default false
);
create table single_match.entries (
 id uuid primary key default gen_random_uuid(),
 event uuid not null references single_match.events,
 captain uuid not null, -- immutable registration identity, even after account retirement
 team uuid, -- Snapshot only. Removing or changing a team cannot transfer a registration.
 label text not null,
 confirmed boolean not null,
 registered_at timestamptz not null default clock_timestamp(),
 closed text check(closed in ('declined','withdrawn')),
 unique(event,id)
);
create table single_match.members (
 event uuid not null,
 entry uuid not null,
 player uuid not null,
 registered_name text not null,
 -- Hold the profile only through active play and outstanding financial obligations.
 held_profile uuid references public.profiles(id) on delete restrict,
 check(held_profile is null or held_profile=player),
 active boolean not null default true,
 primary key(entry,player),
 foreign key(event,entry) references single_match.entries(event,id),
 unique(event,entry,player)
);
create unique index single_active_player on single_match.members(event,player) where active;
create unique index single_active_team on single_match.entries(event,team) where closed is null;
create index single_player on single_match.members(player,event);
create index single_held_profile on single_match.members(held_profile) where held_profile is not null;
create table single_match.results (
 event uuid not null,
 entry uuid not null,
 recipient uuid not null,
 position int not null check(position between 1 and 100),
 kills int check(kills between 0 and 1000),
 coins int not null check(coins between 0 and 1000000),
 ledger uuid unique references public.wallet_transactions(id),
 primary key(event,entry), unique(event,position),
 foreign key(event,entry,recipient) references single_match.members(event,entry,player)
);
-- Immutable decisions. No card, sender or receipt details. A settlement never replaces proof.
create table single_match.decisions (
 event uuid not null,
 entry uuid not null,
 stage text not null check(stage in ('verification','closure','settlement')),
 decision text not null,
 amount bigint not null check(amount between 0 and 1000000),
 evidence text check(evidence ~ '^[a-z0-9_-]{4,100}$'),
 actor uuid not null,
 recorded_at timestamptz not null default clock_timestamp(),
 provider text check(provider in ('easypaisa','jazzcash')),
 check ((stage='closure') = (provider is null)),
 primary key(entry,stage),
 foreign key(event,entry) references single_match.entries(event,id),
 check ((stage='verification' and decision='verified' and evidence is not null and amount>0)
     or (stage='closure' and decision in ('declined','withdrawn') and evidence is null and amount=0)
     or (stage='settlement' and decision in ('refunded_externally','retained','resolved') and evidence is not null and amount>0))
);
create index single_decisions_event on single_match.decisions(event,entry);
-- Store the provider separately. As with deposits, switching providers cannot reuse an ID.
-- Strip formatting and optional provider prefixes on either side of the comparison.
create function single_match.payment_key(ref text) returns text
language sql immutable strict set search_path='' as $$
 select regexp_replace(regexp_replace(lower(ref collate "C"),'[^a-z0-9]','','g'),
                       '^(easypaisa|jazzcash)+', '')
$$;
create unique index single_evidence on single_match.decisions(single_match.payment_key(evidence))
 where evidence is not null;

-- Neither a SELECT alone nor two independent unique indexes serialize competing approvals.
-- VOLATILE + READ COMMITTED gives the opposite-side read a fresh snapshot after fencing.
create function single_match.guard_payment() returns trigger
language plpgsql volatile security definer set search_path='' set row_security=off as $$
declare k text; reused boolean;
begin
 if tg_table_schema='public' then
   if tg_op='UPDATE' and old.status='approved' and
      new.transaction_reference is not distinct from old.transaction_reference then return new; end if;
   k:=single_match.payment_key(new.transaction_reference);
 else
   k:=single_match.payment_key(new.evidence);
   if k is null or length(k)<4 then raise exception 'Enter the original payment reference without the provider name.'; end if;
 end if;
 if current_setting('transaction_isolation')<>'read committed' or k is null then
   raise exception 'Cannot verify payment uniqueness.' using errcode='23514';
 end if;
 if not pg_try_advisory_xact_lock(hashtextextended('single_match.payment:'||k,0)) then
   raise exception 'Payment review in progress. Refresh before retrying.' using errcode='55P03';
 end if;
 if tg_table_schema='public' then
   select exists(select from single_match.decisions where evidence is not null
     and decision in ('verified','refunded_externally')
     and single_match.payment_key(evidence)=k) into reused;
 else
   select exists(select from public.deposit_requests where status='approved'
     and single_match.payment_key(transaction_reference)=k) into reused;
 end if;
 if reused then raise exception 'Payment reference already used.' using errcode='23505'; end if;
 return new;
end $$;
create trigger reconcile_single_payment before insert on single_match.decisions
 for each row when (new.decision in ('verified','refunded_externally')) execute function single_match.guard_payment();
create trigger reconcile_single_deposit before insert or update of status,transaction_reference on public.deposit_requests
 for each row when (new.status='approved') execute function single_match.guard_payment();
create function single_match.immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Verification history is append-only.'; end $$;
create trigger immutable_decisions before update or delete or truncate on single_match.decisions
 for each statement execute function single_match.immutable();
alter table single_match.decisions enable row level security;
alter table single_match.events enable row level security;
alter table single_match.rooms enable row level security;
alter table single_match.entries enable row level security;
alter table single_match.members enable row level security;
alter table single_match.results enable row level security;
revoke all on all tables in schema single_match from public,anon,authenticated,service_role;

create function single_match.active(u uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from auth.users where id=u and not is_anonymous and deleted_at is null
   and (banned_until is null or banned_until<=clock_timestamp()))
$$;
create function single_match.player(u uuid) returns boolean language sql stable set search_path='' as $$
 select single_match.active(u) and exists(select from public.profiles where id=u and profile_complete and btrim(pubg_uid)<>'')
 and exists(select from public.user_roles where user_id=u and role='player')
 and not exists(select from public.user_roles where user_id=u and role is distinct from 'player')
$$;
create function single_match.check_session(staff boolean) returns void language plpgsql set search_path='' as $$
begin
 if auth.uid() is null or coalesce((auth.jwt()->>'exp')::bigint,0)<=extract(epoch from clock_timestamp())
   or not single_match.active(auth.uid()) or not exists(
   select from auth.sessions where user_id=auth.uid() and id=(auth.jwt()->>'session_id')::uuid
   and (not_after is null or not_after>clock_timestamp()))
   or (staff and public.current_user_is_admin() is not true) then
   raise exception 'Sign in with the required access to continue.' using errcode='42501';
 end if;
end $$;

-- Existing Player Push trigger coordinates INSERT/DELETE/UPDATE of every role,
-- including the absence of a role. Never wait for its shared writer locks.
create function single_match.fence(accounts uuid[]) returns void
language plpgsql set search_path='' as $$
declare who uuid;
begin
 lock table public.user_roles in access share mode nowait;
 if current_setting('transaction_isolation')<>'read committed' or not exists (
   select from pg_catalog.pg_trigger t where t.tgrelid='public.user_roles'::regclass
   and t.tgname='player_push_role_fence' and t.tgenabled='A' and t.tgtype=29
   and t.tgfoid='player_push.role_fence()'::regprocedure and t.tgqual is null
   and t.tgnargs=0 and t.tgattr=''::int2vector and not t.tgdeferrable
 ) then raise exception 'Role coordination unavailable.' using errcode='42501'; end if;
 for who in select distinct u from unnest(accounts) u order by u loop
   if who is null or not pg_try_advisory_xact_lock(hashtextextended('player_push.role:'||who::text,0)) then
     raise exception 'Authorization busy. Retry.' using errcode='55P03';
   end if;
   perform 1 from public.profiles where id=who for share nowait;
   if not found then raise exception 'Profile unavailable.' using errcode='42501'; end if;
 end loop;
end $$;

create function single_match.check_budget(m single_match.events) returns void
language plpgsql set search_path='' as $$
declare paid bigint; committed bigint;
begin
 -- Each result contributes exactly once, before or after settlement.
 select coalesce(sum(coins) filter(where ledger is not null),0),
        coalesce(sum(coins) filter(where ledger is null),0)
 into paid,committed from single_match.results where event=m.id;
 if paid+committed>m.budget then raise exception 'Total prizes exceed the authorized match budget.'; end if;
end $$;

-- One match lock serializes slot allocation, room publication, completion and settlement.
create function public.single_match_join(p_event uuid,p_revision int,p_team uuid default null)
returns void language plpgsql security definer set search_path='' set row_security=off as $$
declare
 u uuid:=auth.uid(); m single_match.events%rowtype; roster uuid[]; label text; eid uuid;
begin
 perform single_match.check_session(false);
 select * into strict m from single_match.events where id=p_event for update;
 if m.revision is distinct from p_revision then raise exception 'Match changed. Refresh before registering.'; end if;
 if m.status<>'Upcoming' or m.deadline<=clock_timestamp() then raise exception 'Registration is closed.'; end if;
 if exists(select from single_match.members where event=m.id and active and player=u) then raise exception 'Already registered.'; end if;
 if (select count(*) from single_match.entries where event=m.id and closed is null)>=m.capacity then raise exception 'Match is full.'; end if;
 if m.mode='Solo' then
   if p_team is not null then raise exception 'Solo registration only.'; end if;
   roster:=array[u];
   select username into label from public.profiles where id=u;
 else
   select name into label from public.teams where id=p_team and leader_id=u for update;
   if not found then raise exception 'Only the team leader can register.'; end if;
   select array_agg(user_id order by user_id) into roster from public.team_members where team_id=p_team;
   if coalesce(cardinality(roster),0)<> (case m.mode when 'Duo' then 2 else 4 end) or not (u=any(roster))
     then raise exception 'Your team must include the leader and exactly the required number of players.'; end if;
 end if;
 perform single_match.fence(roster);
 perform single_match.check_session(false);
 if exists(select from unnest(roster) x where not single_match.player(x)) then
   raise exception 'Each member needs an eligible Player profile and PUBG UID.'; end if;
 if exists(select from single_match.members where event=m.id and active and player=any(roster)) then
   raise exception 'A member is already registered.'; end if;
 -- Bound repeated withdrawals, history growth and team notification fan-out.
 if (select count(*) from single_match.entries where event=m.id and captain=u
     and registered_at>clock_timestamp()-interval '10 minutes')>=5 then
   raise exception 'Too many registrations for this match. Wait ten minutes before trying again.'; end if;
 if m.deadline<=clock_timestamp() then raise exception 'Registration is closed.'; end if;
 insert into single_match.entries(event,captain,team,label,confirmed) values(m.id,u,p_team,label,m.fee=0) returning id into eid;
 insert into single_match.members(event,entry,player,registered_name,held_profile)
 select m.id,eid,id,username,id from public.profiles where id=any(roster);
 insert into public.notifications(user_id,title,message,notification_type)
 select x,case when m.fee=0 then 'Registration confirmed' else 'Registration awaiting fee review' end,
   m.title||' · See Single Matches in your dashboard.','single.registration' from unnest(roster) x;
end $$;

-- Intentionally separate from lists, notifications, page HTML and audit metadata.
create function public.single_match_room(p_event uuid,p_revision int default null,p_check boolean default false) returns jsonb
language plpgsql security definer set search_path='' set row_security=off as $$
declare res jsonb;
begin
 perform single_match.check_session(false);
 -- Lock in the same order as publication and cancellation, then read fresh room state.
 perform 1 from single_match.events m where m.id=p_event and
   (public.current_user_is_admin() is true or exists(select from single_match.members where event=m.id and active and player=auth.uid())) for share;
 if not found then raise exception 'Room unavailable.' using errcode='42501'; end if;
 perform single_match.fence(array[auth.uid()]);
 perform single_match.check_session(false);
 select case when p_check then jsonb_build_object('authorized',true)
             else jsonb_build_object('code',r.code,'password',r.secret) end into res
 from single_match.events m join single_match.rooms r on r.event=m.id
 where m.id=p_event and (p_revision is null or p_revision=m.revision) and m.status not in ('Cancelled','Completed')
 and (public.current_user_is_admin() is true or
   (r.visible and m.status in ('Room Published','Live') and single_match.player(auth.uid())
    and exists(select from single_match.members s join single_match.entries e on e.id=s.entry
      where s.event=m.id and s.player=auth.uid() and s.active and e.closed is null and e.confirmed)));
 if res is null then raise exception 'Room unavailable.' using errcode='42501'; end if;
 perform single_match.check_session(false);
 return res;
end $$;

create function public.single_match_list(p_admin boolean default false,p_history boolean default false,p_offset int default 0,p_detail uuid default null)
returns jsonb language plpgsql security definer set search_path='' set row_security=off as $$
declare response jsonb;
begin
 if p_admin is null or p_offset is null or p_offset<0 then raise exception 'Invalid filter.'; end if;
 perform single_match.check_session(p_admin);
 if not p_admin and not single_match.player(auth.uid()) then
   raise exception 'Eligible Player profile required.' using errcode='42501';
 end if;
 select jsonb_build_object(
 'teams',case when not p_admin then coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'size',
   (select count(*) from public.team_members where team_id=t.id))) from public.teams t where leader_id=auth.uid()),'[]') else '[]' end,
 'matches',coalesce((select jsonb_agg((case when p_admin then to_jsonb(m) else to_jsonb(m)-'budget' end)-'creation_token'||jsonb_build_object(
   'status',case when m.status='Upcoming' and m.deadline<=clock_timestamp() then 'Registration Closed' else m.status end,
   'room',coalesce((select case when visible then 'Published' else 'Ready' end from single_match.rooms where event=m.id),'Not Created'),
   'used',(select count(*) from single_match.entries where event=m.id and closed is null),
   'hasEntries',p_admin and exists(select from single_match.entries where event=m.id),
   'myHistory',case when not p_admin and m.id=p_detail then coalesce((
     select jsonb_agg(jsonb_build_object('at',e.registered_at,'state',
       coalesce(e.closed,case when m.status='Cancelled' then 'cancelled'
         when e.confirmed then 'confirmed' else 'pending' end),
       'payment',case when v.entry is not null then coalesce(z.decision,
         case when m.status='Cancelled' or e.closed='withdrawn' then 'pending_review' else 'verified' end) end)
       order by e.registered_at desc)
     from single_match.members s join single_match.entries e on e.id=s.entry
       left join single_match.decisions v on v.entry=e.id and v.stage='verification'
       left join single_match.decisions z on z.entry=e.id and z.stage='settlement'
     where s.event=m.id and s.player=auth.uid()),'[]') else '[]' end,
   'captainEntry',(select id from single_match.entries where event=m.id and captain=auth.uid() and closed is null),
   'mine',(select case when e.confirmed then 'Confirmed' else 'Pending' end from single_match.entries e join single_match.members s on s.entry=e.id where s.event=m.id and s.active and s.player=auth.uid()),
   'entries',case when p_admin and m.id=p_detail then coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'label',e.label,'confirmed',e.confirmed,'closed',e.closed,
      'review', (select jsonb_agg(jsonb_build_object('decision',h.decision,'amount',h.amount,'provider',h.provider,
       'actor',p.username,'at',h.recorded_at,'evidence',h.evidence) order by h.recorded_at)
       from single_match.decisions h left join public.profiles p on p.id=h.actor where h.entry=e.id),
     'settlement',case when v.entry is not null then coalesce(z.decision,
       case when m.status='Cancelled' or e.closed='withdrawn' then 'pending_review' else 'verified' end) end,
      'names',(select jsonb_agg(s.registered_name order by s.registered_name) from single_match.members s where s.entry=e.id)) order by e.registered_at,e.id)
     from single_match.entries e
     left join single_match.decisions v on v.entry=e.id and v.stage='verification'
     left join single_match.decisions z on z.entry=e.id and z.stage='settlement'
     where e.event=m.id),'[]') else '[]' end,
   'results',coalesce((select jsonb_agg(jsonb_build_object('position',r.position,'name',s.registered_name,'label',e.label,
      'mine',r.recipient=auth.uid(),
      'kills',r.kills,'coins',r.coins,'paid',r.ledger is not null) order by r.position)
      from single_match.results r join single_match.members s on s.entry=r.entry and s.player=r.recipient
      join single_match.entries e on e.id=r.entry where r.event=m.id),'[]')
  )) from (select * from single_match.events where (p_admin or status<>'Draft')
   and (p_detail is null or id=p_detail)
   and (status in ('Completed','Cancelled'))=p_history
   order by case when p_history then starts end desc, starts,id limit 12 offset case when p_detail is null then p_offset else 0 end) m),'[]')) into response;
 perform single_match.check_session(p_admin);
 return response;
end $$;

-- Finalization only records placements. Settlement is a separate, explicit Admin operation.
create function single_match.pay(m single_match.events, pos int) returns void
language plpgsql set search_path='' as $$
declare r single_match.results%rowtype; w public.wallets%rowtype; tx uuid;
begin
 select * into r from single_match.results where event=m.id and position=pos for update;
 if not found or m.status<>'Completed' or r.coins<=0 or r.ledger is not null then
   raise exception 'Prize unavailable or already paid.'; end if;
 if auth.uid()=r.recipient or not single_match.player(r.recipient) then raise exception 'Recipient is not eligible.'; end if;
 perform single_match.check_budget(m);
 select * into w from public.wallets where user_id=r.recipient for update;
 if not found then
   perform single_match.check_session(true);
   insert into public.wallets(user_id) values(r.recipient) on conflict(user_id) do nothing;
   select * into strict w from public.wallets where user_id=r.recipient for update;
 end if;
 perform single_match.fence(array[auth.uid(),r.recipient]);
 if w.balance is null or w.balance<0 or w.reserved_balance is null or w.reserved_balance<0
    or w.reserved_balance>w.balance or w.balance>9007199254740991::bigint-r.coins then
   raise exception 'Credit would exceed safe wallet limits.' using errcode='22003';
 end if;
 if not single_match.player(r.recipient) then raise exception 'Recipient is not eligible.'; end if;
 perform single_match.check_session(true);
 update public.wallets set balance=balance+r.coins,updated_at=now() where id=w.id;
 insert into public.wallet_transactions(wallet_id,user_id,transaction_type,amount,balance_before,balance_after,status,reference,description,processed_at,processed_by)
 values(w.id,r.recipient,'prize',r.coins,w.balance,w.balance+r.coins,'completed',
   'single:'||m.id||':'||r.entry,'Single Match prize · '||m.title,now(),auth.uid()) returning id into tx;
 update single_match.results set ledger=tx where event=m.id and position=pos;
 insert into public.notifications(user_id,title,message,notification_type)
 values(r.recipient,'Single Match prize credited','Check your wallet for the confirmed credit.','wallet.prize');
 insert into public.audit_logs(actor_id,action,target_type,target_id,metadata)
 values(auth.uid(),'single.credit','user',r.recipient,jsonb_build_object('event',m.id,'position',pos,'coins',r.coins,'ledger',tx));
end $$;
-- Keep stable player IDs and registered handles. Release only the live FK when
-- play is over and neither a manual settlement nor a prize is outstanding.
create function single_match.release_profiles(mid uuid) returns void
language sql set search_path='' as $$
 update single_match.members s set held_profile=null
 from single_match.entries e join single_match.events m on m.id=e.event
 where e.event=mid and e.id=s.entry and s.held_profile is not null
   and (e.closed is not null or m.status in ('Cancelled','Completed'))
   and not exists(select from single_match.results r where r.entry=e.id
     and r.recipient=s.player and r.coins>0 and r.ledger is null)
   and not ((e.closed is not distinct from 'withdrawn' or m.status='Cancelled')
     and exists(select from single_match.decisions where entry=e.id and stage='verification')
     and not exists(select from single_match.decisions where entry=e.id and stage='settlement'))
$$;
create function single_match.close_entry(mid uuid,eid uuid,reason text) returns void
language plpgsql set search_path='' as $$
begin
 update single_match.entries set closed=reason where event=mid and id=eid and closed is null;
 if not found then raise exception 'No active registration.'; end if;
 update single_match.members set active=false where event=mid and entry=eid;
 insert into single_match.decisions values(mid,eid,'closure',reason,0,null,auth.uid());
 perform single_match.release_profiles(mid);
end $$;
revoke all on all functions in schema single_match from public,anon,authenticated,service_role;

create function public.single_match_manage(p_action text,p_event uuid,p_revision int,p_data jsonb)
returns uuid language plpgsql security definer set search_path='' set row_security=off as $$
declare
 m single_match.events%rowtype; state text; a text:=p_action; d jsonb:=p_data;
 notice text; item jsonb; entry_id uuid; winner uuid; headline text; start_at timestamptz; cutoff timestamptz;
 slots int; price int; details text; rewards text; ceiling bigint; evidence_id text; accounts uuid[];
begin
 perform single_match.check_session(true);
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>64000 then raise exception 'Invalid request.'; end if;
 if a='create' then
   if p_event is not null then raise exception 'Unexpected match.'; end if;
   state:='Draft';
 else
   select * into m from single_match.events where id=p_event for update;
   if not found or p_revision is distinct from m.revision then raise exception 'Match changed. Refresh and review it again.'; end if;
   state:=m.status;
   if state='Upcoming' and m.deadline<=clock_timestamp() then state:='Registration Closed'; end if;
 end if;
 -- Preflight above rejects unauthorized callers before waiting for a row.
 -- Recheck after waits. Pay takes the result and wallet locks before the final fence.
 if a='confirm' then
   select array_agg(player) into accounts from single_match.members
    where event=m.id and entry=(d->>'entry')::uuid and active;
 elsif a='complete' then
   select array_agg(player) into accounts from single_match.members where event=m.id and active;
 end if;
 if a is distinct from 'pay' then perform single_match.fence(array_append(accounts,auth.uid())); end if;
 perform single_match.check_session(true);
 if a in ('confirm','settle') then
   if exists(select from single_match.members where entry=(d->>'entry')::uuid and player=auth.uid()) then
     raise exception 'Another administrator must review your entry.' using errcode='42501';
   end if;
   evidence_id:=lower(btrim(d->>'evidence'));
   if jsonb_typeof(d->'evidence') is distinct from 'string' or evidence_id !~ '^[a-z0-9_-]{4,100}$'
      or length(single_match.payment_key(evidence_id))<4 then
     raise exception 'Enter the unique payment or settlement reference.'; end if;
   if coalesce(d->>'provider','') not in ('easypaisa','jazzcash') or d->'verified' is distinct from 'true'::jsonb then
     raise exception 'Verify the payment provider and evidence before continuing.'; end if;
 end if;
 if a in ('create','edit') and state not in ('Cancelled','Completed','Live') then
   if jsonb_typeof(d->'budget') is distinct from 'number' or d->>'budget' !~ '^[0-9]{1,9}$' then
     raise exception 'Set a whole Coin payout limit. Use zero for no prizes.'; end if;
   ceiling:=(d->>'budget')::bigint;
   if ceiling>100000000 then raise exception 'Budget exceeds 100,000,000 Coins.'; end if;
   headline:=btrim(d->>'title'); details:=btrim(d->>'rules'); rewards:=coalesce(d->>'prizes','');
   start_at:=(d->>'starts')::timestamptz; cutoff:=(d->>'deadline')::timestamptz;
   slots:=(d->>'capacity')::int; price:=(d->>'fee')::int;
   if start_at<=clock_timestamp() or cutoff>start_at or (state in ('Draft','Upcoming') and cutoff<=clock_timestamp())
     or headline !~ '[^[:space:]]' or details !~ '[^[:space:]]' then raise exception 'Check match details and timing.'; end if;
   if a='create' then
     insert into single_match.events(creation_token,title,mode,map,starts,deadline,capacity,fee,budget,rules,prizes)
     values((d->>'creationToken')::uuid,headline,d->>'mode',d->>'map',start_at,cutoff,slots,price,ceiling,details,rewards) returning * into m;
   else
     if exists(select from single_match.entries where event=m.id) and
       (m.mode<>d->>'mode' or m.fee<>price or slots<(select count(*) from single_match.entries where event=m.id and closed is null)) then
       raise exception 'Keep the registered mode, fee and occupied slots.'; end if;
     m.budget:=ceiling;
     perform single_match.check_budget(m);
     update single_match.events set budget=ceiling,title=headline,mode=d->>'mode',map=d->>'map',starts=start_at,
       deadline=cutoff,capacity=slots,fee=price,rules=details,prizes=rewards where id=m.id;
     notice:='Match details updated';
   end if;
 elsif a='publish' and state='Draft' and m.deadline>clock_timestamp() then
   state:='Upcoming';
 elsif a='unpublish' and state in ('Upcoming','Registration Closed') and not exists(select from single_match.entries where event=m.id) then
   state:='Draft';
 elsif a='close' and state='Upcoming' then
   state:='Registration Closed';
 elsif a in ('confirm','decline') and state in ('Upcoming','Registration Closed','Room Ready') then
   entry_id:=(d->>'entry')::uuid;
   if not exists(select from single_match.entries where id=entry_id and event=m.id and closed is null and not confirmed) then
     raise exception 'No pending entry.'; end if;
   if a='confirm' then
     if exists(select from single_match.members where entry=entry_id and not single_match.player(player)) then raise exception 'Ineligible roster.'; end if;
     if (d->>'amount')::bigint is distinct from m.fee::bigint or m.fee<=0 then raise exception 'Verify the exact entry fee.'; end if;
     perform single_match.check_session(true);
     insert into single_match.decisions(event,entry,stage,decision,amount,evidence,actor,provider)
       values(m.id,entry_id,'verification','verified',m.fee,evidence_id,auth.uid(),d->>'provider');
     update single_match.entries set confirmed=true where id=entry_id;
     notice:='Registration confirmed';
   else
     insert into public.notifications(user_id,title,message,notification_type)
       select player,'Registration declined',m.title,'single.registration' from single_match.members where entry=entry_id and single_match.player(player);
     perform single_match.close_entry(m.id,entry_id,'declined');
   end if;
 elsif a='settle' then
   entry_id:=(d->>'entry')::uuid;
   if d->>'decision' is null or d->>'decision' not in ('refunded_externally','retained','resolved') then
     raise exception 'Verify the external settlement first.'; end if;
   insert into single_match.decisions(event,entry,stage,decision,amount,evidence,actor,provider)
     select m.id,e.id,'settlement',d->>'decision',v.amount,evidence_id,auth.uid(),v.provider
       from single_match.entries e join single_match.decisions v on v.entry=e.id and v.stage='verification'
      where e.event=m.id and e.id=entry_id and v.provider=d->>'provider' and (e.closed='withdrawn' or state='Cancelled');
   if not found then raise exception 'No verified fee awaiting settlement.'; end if;
 elsif a='save_room' and state in ('Registration Closed','Room Ready','Room Published','Live') then
   if jsonb_typeof(d->'code') is distinct from 'string' or jsonb_typeof(d->'password') is distinct from 'string'
     or coalesce(d->>'code','') !~ '^[^[:space:][:cntrl:]]{1,64}$' or coalesce(d->>'password','') !~ '^[^[:space:][:cntrl:]]{1,64}$'
     then raise exception 'Enter the room ID and password without spaces.'; end if;
   insert into single_match.rooms(event,code,secret) values(m.id,d->>'code',d->>'password')
     on conflict(event) do update set code=excluded.code,secret=excluded.secret;
   if state='Registration Closed' then state:='Room Ready'; end if;
   if exists(select from single_match.rooms where event=m.id and visible) then notice:='Room credentials updated'; end if;
 elsif a='show' and state in ('Room Ready','Live') then
   if not exists(select from single_match.entries where event=m.id and closed is null and confirmed) then raise exception 'Confirm a registration first.'; end if;
   if exists(select from single_match.entries where event=m.id and closed is null and not confirmed) then raise exception 'Resolve pending entries first.'; end if;
   update single_match.rooms set visible=true where event=m.id and not visible;
   if not found then raise exception 'Room unavailable.'; end if;
   if state<>'Live' then state:='Room Published'; end if;
   notice:='Room credentials published';
 elsif a='hide' and state in ('Room Published','Live') then
   update single_match.rooms set visible=false where event=m.id and visible;
   if not found then raise exception 'Room unavailable.'; end if;
   if state<>'Live' then state:='Room Ready'; end if;
   notice:='Room hidden';
 elsif a='live' and state='Room Published' and m.starts<=clock_timestamp() then
   state:='Live'; notice:='Match live';
 elsif a='cancel' and state not in ('Cancelled','Completed') then
   state:='Cancelled'; notice:='Match cancelled';
 elsif a='complete' and state='Live' and d->'confirmed'='true'::jsonb then
   if jsonb_typeof(d->'results') is distinct from 'array' or jsonb_array_length(d->'results') not between 1 and m.capacity
     then raise exception 'Enter the winning placement.'; end if;
   for item in select value from jsonb_array_elements(d->'results') loop
      select s.entry,s.player into entry_id,winner from single_match.members s
       join single_match.entries e on e.id=s.entry where e.confirmed and e.closed is null and s.active and s.event=m.id
        and s.entry=(item->>'entry')::uuid and s.registered_name=item->>'name';
     if not found then raise exception 'Select a registered winner.'; end if;
     if jsonb_typeof(item->'coins') is distinct from 'number' or item->>'coins' !~ '^[0-9]{1,7}$' then
       raise exception 'Enter whole, nonnegative prize amounts.'; end if;
      if (item->>'coins')::int>0 and (winner=auth.uid() or not single_match.player(winner)) then
        raise exception 'Choose an eligible Player for each positive prize.'; end if;
     insert into single_match.results(event,entry,recipient,position,kills,coins)
       values(m.id,entry_id,winner,(item->>'position')::int,(item->>'kills')::int,(item->>'coins')::int);
   end loop;
   if not exists(select from single_match.results where event=m.id and position=1)
      or exists(select from single_match.results where event=m.id and position>(select count(*) from single_match.entries where event=m.id and closed is null))
      then raise exception 'Check the positions and include first place.'; end if;
   perform single_match.check_budget(m);
   update single_match.events set notes=d->>'notes' where id=m.id;
   state:='Completed'; notice:='Results published'; entry_id:=null;
 elsif a='pay' and state='Completed' and d->'confirmed'='true'::jsonb then
   perform single_match.pay(m,(d->>'position')::int);
 else
   raise exception 'Action unavailable at this match stage.';
 end if;
 if state in ('Cancelled','Completed') then delete from single_match.rooms where event=m.id; end if;
 update single_match.events set status=state,revision=revision+1 where id=m.id;
 if a in ('settle','complete','cancel','pay') then perform single_match.release_profiles(m.id); end if;
 insert into public.audit_logs(actor_id,action,target_type,target_id,metadata)
 values(auth.uid(),'single.'||a,'match',m.id,jsonb_build_object('status',state,'entry',entry_id,'version',m.revision+1,'budget',m.budget));
 if notice is not null then
   insert into public.notifications(user_id,title,message,notification_type)
     select s.player,notice,coalesce(headline,m.title)||' · See Single Matches in your dashboard.','single.'||a
     from single_match.members s join single_match.entries e on e.id=s.entry
     where s.event=m.id and s.active and (a<>'confirm' or s.entry=entry_id) and (a in ('cancel','edit') or e.confirmed)
       and single_match.player(s.player);
 end if;
 -- Any late session failure must roll back the entire operation.
 perform single_match.check_session(true);
 return m.id;
end $$;
create function public.single_match_withdraw(p_event uuid,p_entry uuid) returns void
language plpgsql security definer set search_path='' set row_security=off as $$
declare m single_match.events%rowtype;
begin
 perform single_match.check_session(false);
 select * into strict m from single_match.events where id=p_event for update;
 perform single_match.fence(array[auth.uid()]);
 perform single_match.check_session(false);
 if m.status<>'Upcoming' or clock_timestamp()>=m.deadline or not single_match.player(auth.uid())
    or not exists(select from single_match.entries where event=p_event and id=p_entry and captain=auth.uid() and closed is null)
   then raise exception 'Only the current entry captain can withdraw before registration closes.' using errcode='42501'; end if;
 perform single_match.close_entry(m.id,p_entry,'withdrawn');
 update single_match.events set revision=revision+1 where id=m.id;
 insert into public.audit_logs(actor_id,action,target_type,target_id,metadata)
 values(auth.uid(),'single.withdraw','match',m.id,jsonb_build_object('entry',p_entry));
 insert into public.notifications(user_id,title,message,notification_type)
 select player,'Registration withdrawn',m.title||' · Contact support about any verified manual fee.','single.withdraw'
 from single_match.members where entry=p_entry and single_match.player(player);
end $$;

-- External confirmations never enter wallet income. Use decimal strings for aggregate precision.
create function public.single_match_report() returns jsonb
language plpgsql security definer set search_path='' set row_security=off as $$
begin
 perform single_match.check_session(true);
 return (select jsonb_build_object(
   'verified',coalesce(sum(v.amount),0)::text,
   'pending',coalesce(sum(v.amount) filter(where (m.status='Cancelled' or e.closed='withdrawn') and z.entry is null),0)::text,
   'refunded',coalesce(sum(v.amount) filter(where z.decision='refunded_externally'),0)::text,
   'retained',coalesce(sum(v.amount) filter(where z.decision='retained'),0)::text,
   'resolved',coalesce(sum(v.amount) filter(where z.decision='resolved'),0)::text,
   'paid',(select coalesce(sum(w.amount),0)::text from public.wallet_transactions w
     join single_match.results r on r.ledger=w.id
     where w.reference='single:'||r.event||':'||r.entry and w.transaction_type='prize'
       and w.status='completed' and w.processed_at is not null and w.user_id=r.recipient
       and w.amount=r.coins and w.balance_after-w.balance_before=w.amount)
 ) from single_match.decisions v join single_match.events m on m.id=v.event
 join single_match.entries e on e.id=v.entry
 left join single_match.decisions z on z.entry=v.entry and z.stage='settlement'
 where v.stage='verification');
end $$;

revoke all on function public.single_match_withdraw(uuid,uuid),public.single_match_report()
 from public,anon,authenticated,service_role;
grant execute on function public.single_match_withdraw(uuid,uuid),public.single_match_report() to authenticated;
revoke all on function public.single_match_list(boolean,boolean,int,uuid),public.single_match_join(uuid,int,uuid),
 public.single_match_room(uuid,int,boolean),public.single_match_manage(text,uuid,int,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.single_match_list(boolean,boolean,int,uuid),public.single_match_join(uuid,int,uuid),
 public.single_match_room(uuid,int,boolean),public.single_match_manage(text,uuid,int,jsonb) to authenticated;

-- Reject inherited access or unexpected defaults as part of the same transaction.
do $acl$
declare api text;
begin
 if (select count(*) from pg_proc where pronamespace='public'::regnamespace
     and proname in ('single_match_list','single_match_join','single_match_room',
       'single_match_manage','single_match_withdraw','single_match_report'))<>6 then
   raise exception 'Unexpected Single Match overload.';
 end if;
 foreach api in array array['anon','authenticated','service_role'] loop
   if has_schema_privilege(api,'single_match','usage,create') or
      exists(select from pg_proc where pronamespace='single_match'::regnamespace
        and has_function_privilege(api,oid,'execute')) or
      exists(select from pg_class where relnamespace='single_match'::regnamespace and relkind='r'
        and (not relrowsecurity or has_table_privilege(api,oid,'select,insert,update,delete,truncate,references,trigger'))) or
      exists(select from pg_proc where pronamespace='public'::regnamespace and proname in
        ('single_match_list','single_match_join','single_match_room','single_match_manage','single_match_withdraw','single_match_report')
        and (not prosecdef or has_function_privilege(api,oid,'execute') is distinct from (api='authenticated'))) then
     raise exception 'Unsafe Single Match privileges for %.',api;
   end if;
 end loop;
end $acl$;

-- Preserve the original M05 source file, owner, privileges, legacy categories and zero floor.
-- Refuse drift instead of replacing an unfamiliar hosted definition.
do $verify$
begin
 if (select btrim(replace(prosrc,chr(13),''),E' \n\t') from pg_proc where oid='public.admin_get_dashboard_stats()'::regprocedure)
   is distinct from $baseline$declare
  v_total_users bigint;
  v_active_players bigint;
  v_total_tournaments bigint;
  v_upcoming_tournaments bigint;
  v_live_tournaments bigint;
  v_total_deposits bigint;
  v_pending_deposits bigint;
  v_pending_withdrawals bigint;
  v_entry_revenue bigint;
  v_refunds_and_prizes bigint;
begin
  if not public.current_user_is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select count(*) into v_total_users from public.profiles;
  select count(*) into v_active_players from public.profiles where pubg_uid is not null and btrim(pubg_uid) <> '';
  select count(*) into v_total_tournaments from public.tournaments;
  select count(*) into v_upcoming_tournaments from public.tournaments where status in ('published', 'registration_open', 'registration_closed');
  select count(*) into v_live_tournaments from public.tournaments where status = 'ongoing';
  select coalesce(sum(amount), 0) into v_total_deposits from public.deposit_requests where status = 'approved';
  select count(*) into v_pending_deposits from public.deposit_requests where status = 'pending';
  select count(*) into v_pending_withdrawals from public.withdrawal_requests where status in ('pending', 'approved');
  select coalesce(sum(amount), 0) into v_entry_revenue from public.wallet_transactions where transaction_type = 'tournament_entry' and status = 'completed';
  select coalesce(sum(amount), 0) into v_refunds_and_prizes from public.wallet_transactions where transaction_type in ('refund', 'prize') and status = 'completed';

  return jsonb_build_object(
    'total_users', v_total_users,
    'active_players', v_active_players,
    'total_tournaments', v_total_tournaments,
    'upcoming_tournaments', v_upcoming_tournaments,
    'live_tournaments', v_live_tournaments,
    'total_deposits_pkr', v_total_deposits,
    'pending_deposits', v_pending_deposits,
    'pending_withdrawals', v_pending_withdrawals,
    'entry_fees_collected_pkr', v_entry_revenue,
    'platform_revenue_pkr', greatest(0, v_entry_revenue - v_refunds_and_prizes)
  );
end;$baseline$ then
   raise exception 'Unexpected dashboard statistics definition. Review before installing.';
 end if;
end $verify$;
create or replace function public.admin_get_dashboard_stats()
returns jsonb language plpgsql stable security definer set search_path='' set row_security=off as $$
declare
  v_total_users bigint;
  v_active_players bigint;
  v_total_tournaments bigint;
  v_upcoming_tournaments bigint;
  v_live_tournaments bigint;
  v_total_deposits bigint;
  v_pending_deposits bigint;
  v_pending_withdrawals bigint;
  v_entry_revenue bigint;
  v_refunds_and_prizes bigint;
begin
  if public.current_user_is_admin() is not true then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  select count(*) into v_total_users from public.profiles;
  select count(*) into v_active_players from public.profiles where pubg_uid is not null and btrim(pubg_uid) <> '';
  select count(*) into v_total_tournaments from public.tournaments;
  select count(*) into v_upcoming_tournaments from public.tournaments where status in ('published', 'registration_open', 'registration_closed');
  select count(*) into v_live_tournaments from public.tournaments where status = 'ongoing';
  select coalesce(sum(amount), 0) into v_total_deposits from public.deposit_requests where status = 'approved';
  select count(*) into v_pending_deposits from public.deposit_requests where status = 'pending';
  select count(*) into v_pending_withdrawals from public.withdrawal_requests where status in ('pending', 'approved');
  select coalesce(sum(amount), 0) into v_entry_revenue from public.wallet_transactions where transaction_type = 'tournament_entry' and status = 'completed';
  select coalesce(sum(amount), 0) into v_refunds_and_prizes from public.wallet_transactions where transaction_type in ('refund', 'prize') and status = 'completed'
    and not (transaction_type='prize' and reference like 'single:%');

  return jsonb_build_object(
    'total_users', v_total_users,
    'active_players', v_active_players,
    'total_tournaments', v_total_tournaments,
    'upcoming_tournaments', v_upcoming_tournaments,
    'live_tournaments', v_live_tournaments,
    'total_deposits_pkr', v_total_deposits,
    'pending_deposits', v_pending_deposits,
    'pending_withdrawals', v_pending_withdrawals,
    'entry_fees_collected_pkr', v_entry_revenue,
    'platform_revenue_pkr', greatest(0, v_entry_revenue - v_refunds_and_prizes)
  );
end;
$$;
commit;
