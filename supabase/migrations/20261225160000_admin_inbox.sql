-- Admin inbox. Run once, before deploying the UI. No business records are rewritten.
begin;
-- Abort the entire install if a busy source table cannot be locked promptly.
set local lock_timeout = '5s';

create table public.admin_inbox_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  source_id uuid not null,
  section text not null,
  stage text not null,
  pending boolean not null,
  happened_at timestamptz not null,
  revision uuid not null default gen_random_uuid(),
  unique (kind, source_id)
);
create index admin_inbox_recent on public.admin_inbox_events (happened_at desc, id desc);

create table public.admin_inbox_receipts (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.admin_inbox_events(id),
  revision uuid not null,
  archived boolean not null default false,
  unique (admin_id, event_id)
);

alter table public.admin_inbox_events enable row level security;
alter table public.admin_inbox_receipts enable row level security;
revoke all on public.admin_inbox_events, public.admin_inbox_receipts from public, anon, authenticated;
grant select on public.admin_inbox_events, public.admin_inbox_receipts to authenticated;
create policy inbox_admin_read on public.admin_inbox_events for select to authenticated
  using ((select public.current_user_is_admin()));
create policy inbox_own_read on public.admin_inbox_receipts for select to authenticated
  using (admin_id = (select auth.uid()) and (select public.current_user_is_admin()));

-- One card per workflow. A real transition invalidates earlier receipts, including archives.
-- Never copy personal information, submitted text, transaction details or credentials.
create function public.inbox_put(k text, src uuid, area text, step text, stamp timestamptz)
returns void language sql set search_path = '' set row_security = on as $$
  insert into public.admin_inbox_events as e(kind,source_id,section,stage,pending,happened_at)
  values (k,src,area,step,
    step in ('pending','in_review','open','in_progress','review','payout')
      or (k='contact' and step='new') or (k='withdrawal' and step='approved'), stamp)
  on conflict (kind,source_id) do update
    set stage=excluded.stage, pending=excluded.pending, happened_at=excluded.happened_at,
        revision=gen_random_uuid()
    where e.stage is distinct from excluded.stage;
$$;
revoke all on function public.inbox_put(text,uuid,text,text,timestamptz) from public, anon, authenticated;

-- Use the same completed prize references as admin_distribute_prizes.
create function public.inbox_tournament_step(t public.tournaments)
returns text language sql stable set search_path = '' set row_security = on as $$
  select case when t.status='completed' and t.prize_pool>0 and t.prize_pool >
    (select coalesce(sum(w.amount),0) from public.wallet_transactions w
     where w.transaction_type='prize' and w.status='completed'
       and w.reference like 'prize:' || t.id::text || ':%')
    then 'payout' else t.status end;
$$;
revoke all on function public.inbox_tournament_step(public.tournaments) from public, anon, authenticated;

create function public.capture_admin_inbox()
returns trigger language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  stamp timestamptz := clock_timestamp();
  tour public.tournaments;
begin
  if tg_op='DELETE' then
    -- Tombstone instead of broadcasting an unfiltered Realtime DELETE.
    update public.admin_inbox_events set stage='removed', pending=false
      where kind=tg_argv[0] and source_id=old.id;
    return old;
  end if;

  -- UPDATE OF fires even on SET status=status. Never resurrect historical rows.
  if tg_op='UPDATE' then
    case tg_table_name
      when 'tournament_registrations' then
        if old.registration_status is not distinct from new.registration_status then return new; end if;
      when 'tournaments' then
        if old.status is not distinct from new.status and old.prize_pool is not distinct from new.prize_pool then
          return new;
        end if;
      else
        if old.status is not distinct from new.status then return new; end if;
    end case;
  end if;

  case tg_table_name
    when 'tournament_registrations' then
      perform public.inbox_put('registration',new.id,'registrations',new.registration_status,stamp);
    when 'tournaments' then
      perform public.inbox_put('tournament',new.id,'tournaments',public.inbox_tournament_step(new),stamp);
    when 'matches' then
      -- Keep an outstanding draft visible when the match goes live.
      perform public.inbox_put('match',new.id,'matches',
        case when new.status not in ('cancelled','completed') and exists (
          select from public.match_results r where r.match_id=new.id and not r.is_verified
        ) then 'review' else new.status end,stamp);
    when 'wallet_transactions' then
      -- Deposits and withdrawals have their own request. Never double count the ledger mirror.
      if new.transaction_type not in ('withdrawal','deposit') and
        (new.status in ('failed','pending') or exists (
          select from public.admin_inbox_events where kind='transaction' and source_id=new.id
        )) then
        perform public.inbox_put('transaction',new.id,'finance',new.status,stamp);
      end if;
    when 'profiles' then
      perform public.inbox_put('player',new.id,'users','created',stamp);
    when 'teams' then
      perform public.inbox_put('team',new.id,'users','created',stamp);
    when 'audit_logs' then
      -- One result per match, not a notification for each competitor's score.
      case
        when new.action in ('match.results_saved','match.results_published') and exists (
          select from public.matches m join public.match_results r on r.match_id=m.id
          where m.id=new.target_id and m.status <> 'cancelled'
            and ((new.action='match.results_saved' and not r.is_verified and m.status <> 'completed')
              or (new.action='match.results_published' and r.is_verified))
        ) then
          perform public.inbox_put('match',new.target_id,'matches',
            case when new.action='match.results_saved' then 'review' else 'published' end,stamp);
        when new.action='tournament.prizes_distributed' then
          select * into tour from public.tournaments where id=new.target_id;
          if found then
            perform public.inbox_put('tournament',tour.id,'tournaments',public.inbox_tournament_step(tour),stamp);
          end if;
        when new.action in ('team.captain_transferred','team.member_removed','team.updated','user_role.updated') then
          perform public.inbox_put('audit',new.id,'users',new.action,stamp);
        when new.action in ('platform.settings_updated','payment.settings.updated') then
          perform public.inbox_put('audit',new.id,'settings',new.action,stamp);
        when new.action='leaderboard.achievements_updated' then
          perform public.inbox_put('audit',new.id,'leaderboard',new.action,stamp);
        when new.action in ('wallet.credit','wallet.adjustment','wallet.reversal') then
          perform public.inbox_put('audit',new.id,'finance',new.action,stamp);
        when new.action='tournament.manual_coins_credited' then
          perform public.inbox_put('audit',new.id,'user-coins',new.action,stamp);
        when new.action in ('registration.slot_assigned','registration.slot_released','match.participants_assigned') then
          perform public.inbox_put('audit',new.id,'logs',new.action,stamp);
        else null;
      end case;
    when 'admin_mfa_audit_events' then
      perform public.inbox_put('security',new.id,'logs','recorded',stamp);
    else
      perform public.inbox_put(tg_argv[0],new.id,tg_argv[1],new.status,stamp);
  end case;
  return new;
exception
  when transaction_rollback then raise;
  when others then
  -- Isolate inbox write failures from payment, authentication and other workflows.
  -- Never log row contents, identifiers or exception detail. Cancellation still propagates.
  raise log 'Admin inbox capture failed on % (%)', tg_table_name, sqlstate;
  return null; -- AFTER trigger return values are ignored.
end;
$$;
revoke all on function public.capture_admin_inbox() from public, anon, authenticated;

create trigger inbox_contact after insert or update of status or delete on public.contact_messages
  for each row execute function public.capture_admin_inbox('contact','notifications');
create trigger inbox_ticket after insert or update of status or delete on public.support_tickets
  for each row execute function public.capture_admin_inbox('ticket','notifications');
create trigger inbox_deposit after insert or update of status or delete on public.deposit_requests
  for each row execute function public.capture_admin_inbox('deposit','finance');
create trigger inbox_withdrawal after insert or update of status or delete on public.withdrawal_requests
  for each row execute function public.capture_admin_inbox('withdrawal','finance');
create trigger inbox_registration after insert or update of registration_status or delete on public.tournament_registrations
  for each row execute function public.capture_admin_inbox('registration');
create trigger inbox_tournament after insert or update of status,prize_pool or delete on public.tournaments
  for each row execute function public.capture_admin_inbox('tournament');
create trigger inbox_match after insert or update of status or delete on public.matches
  for each row execute function public.capture_admin_inbox('match');
create trigger inbox_transaction after insert or update of status or delete on public.wallet_transactions
  for each row execute function public.capture_admin_inbox('transaction');
create trigger inbox_player after insert or delete on public.profiles
  for each row execute function public.capture_admin_inbox('player');
create trigger inbox_team after insert or delete on public.teams
  for each row execute function public.capture_admin_inbox('team');
create trigger inbox_audit after insert on public.audit_logs
  for each row execute function public.capture_admin_inbox('audit');
create trigger inbox_security after insert on public.admin_mfa_audit_events
  for each row execute function public.capture_admin_inbox('security');

-- Seed only outstanding work, not a flood of historical "new" alerts.
select public.inbox_put('contact',id,'notifications',status,created_at)
  from public.contact_messages where status in ('new','in_review');
select public.inbox_put('ticket',id,'notifications',status,created_at)
  from public.support_tickets where status in ('open','in_progress');
select public.inbox_put('deposit',id,'finance',status,created_at)
  from public.deposit_requests where status='pending';
select public.inbox_put('withdrawal',id,'finance',status,created_at)
  from public.withdrawal_requests where status in ('pending','approved');
select public.inbox_put('registration',id,'registrations',registration_status,registered_at)
  from public.tournament_registrations where registration_status='pending';
select public.inbox_put('transaction',id,'finance',status,created_at)
  from public.wallet_transactions where status='pending' and transaction_type not in ('withdrawal','deposit');
select public.inbox_put('match',m.id,'matches','review',max(r.created_at))
  from public.matches m join public.match_results r on r.match_id=m.id
  where not r.is_verified and m.status not in ('cancelled','completed') group by m.id;
select public.inbox_put('tournament',t.id,'tournaments','payout',coalesce(t.updated_at,t.created_at))
  from public.tournaments t where public.inbox_tournament_step(t)='payout';

-- Return global badges even when the visible list is filtered or paged.
create function public.admin_inbox_snapshot(p_section text default '', p_view text default 'all', p_page integer default 0)
returns jsonb language plpgsql stable security invoker set search_path = '' set row_security = on as $$
declare result jsonb;
begin
  if public.current_user_is_admin() is not true then
    raise exception 'Administrator MFA required' using errcode='42501';
  end if;
  with feed as materialized (
    select e.*, r.event_id is null as unread, coalesce(r.archived,false) as archived
    from public.admin_inbox_events e
    left join public.admin_inbox_receipts r on r.event_id=e.id and r.admin_id=(select auth.uid()) and r.revision=e.revision
    where e.stage <> 'removed'
  ), badges as (
    select section, count(*) filter(where unread) as unread, count(*) filter(where pending) as pending
    from feed where not archived group by section
  ), filtered as (
    select * from feed where p_view <> 'summary' and (p_section='' or section=p_section) and
      case p_view when 'archived' then archived when 'unread' then unread
        when 'pending' then pending else not archived end
  ), page as (
    select * from filtered order by happened_at desc,id desc limit 30 offset greatest(p_page,0)::bigint*30
  )
  select jsonb_build_object(
    'badges',coalesce((select jsonb_object_agg(section,jsonb_build_object('unread',unread,'pending',pending)) from badges),'{}'),
    'total',(select count(*) from filtered),
    'items',coalesce((select jsonb_agg(to_jsonb(p) order by happened_at desc,id desc) from page p),'[]')
  ) into result;
  return result;
end;
$$;

-- Caller identity is never supplied by the browser. Receipts for previous versions
-- cannot acknowledge newer work. Mark-all observes one database snapshot.
create function public.admin_inbox_mark(p_action text, p_id uuid default null, p_revision uuid default null)
returns void language plpgsql security definer set search_path = '' set row_security = on as $$
begin
  if public.current_user_is_admin() is not true then
    raise exception 'Administrator MFA required' using errcode='42501';
  end if;
  if p_action not in ('read','all','archive','restore') or p_action is null then
    raise exception 'Invalid inbox action' using errcode='22023';
  end if;
  -- Keep the original revision even if a source update commits while waiting for a lock.
  with requested as materialized (
    select e.id,e.revision from public.admin_inbox_events e
    where e.stage <> 'removed' and (p_action='all' or (e.id=p_id and e.revision=p_revision))
      and (p_action <> 'archive' or not e.pending)
      and (p_action <> 'restore' or exists (
        select from public.admin_inbox_receipts r where r.admin_id=(select auth.uid())
          and r.event_id=e.id and r.revision=e.revision and r.archived
      ))
      and (p_action <> 'all' or not exists (
        select from public.admin_inbox_receipts r
        where r.admin_id=(select auth.uid()) and r.event_id=e.id and r.revision=e.revision
      ))
  )
  insert into public.admin_inbox_receipts as old(admin_id,event_id,revision,archived)
    select (select auth.uid()),e.id,e.revision,p_action='archive'
    from requested q join public.admin_inbox_events e on e.id=q.id and e.revision=q.revision
    where e.stage <> 'removed' order by e.id for share of e
  on conflict (admin_id,event_id) do update
    set revision=excluded.revision, archived=excluded.archived
    where old.revision<>excluded.revision or
      (p_action in ('archive','restore') and old.archived<>excluded.archived);
end;
$$;
revoke all on function public.admin_inbox_snapshot(text,text,integer), public.admin_inbox_mark(text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.admin_inbox_snapshot(text,text,integer), public.admin_inbox_mark(text,uuid,uuid) to authenticated;

-- Only sanitized inbox metadata and the viewer's own receipts use Postgres Changes.
alter publication supabase_realtime add table public.admin_inbox_events, public.admin_inbox_receipts;
commit;
