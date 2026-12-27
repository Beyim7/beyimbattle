-- This read-only aggregate returns public usernames, never ledger rows or IDs.
create function public.prize_leaderboard(
  p_tournament uuid default null,
  p_season text default null,
  p_search text default null,
  p_limit integer default 100
) returns jsonb
language sql stable security definer
set search_path = ''
set row_security = off
as $$
  with params as (
    select auth.uid() as viewer, lower(left(btrim(coalesce(p_search,'')), 100)) as term
  ), earnings as (
    -- Same credit checks as total_prize_distributed. UNIQUE(reference) enforces
    -- one credit per tournament/player/normalized rank, even on concurrent saves.
    -- A later event cancellation does not undo an already completed wallet credit.
    select w.user_id, sum(w.amount) as coins, count(distinct t.id) as wins
    from public.wallet_transactions w
    join public.tournaments t on t.id::text = split_part(w.reference, ':', 2)
    where w.transaction_type = 'prize' and w.status = 'completed'
      and w.processed_at is not null and w.amount > 0
      and w.balance_after - w.balance_before = w.amount
      and w.reference ~ '^prize:[0-9a-f-]{36}:[0-9a-f-]{36}:[a-z0-9_-]*$'
      and split_part(w.reference, ':', 3) = w.user_id::text
      and not exists (select 1 from public.tournament_manual_coin_credits c
                      where c.wallet_transaction_id = w.id)
      and t.status <> 'draft'
      and (p_tournament is null or t.id = p_tournament)
      and (p_season is null or t.season = p_season)
    group by w.user_id
  ), ranked as (
    select p.id, p.username, e.coins, e.wins,
      row_number() over (order by e.coins desc, e.wins desc,
        lower(p.username) collate "C", p.id) as position
    from earnings e join public.public_profiles p on p.id = e.user_id
  ), candidates as (
    select r.* from ranked r
    union all
    -- Only include an unranked player for their own summary or an exact lookup.
    select p.id, p.username, 0, 0, null
    from public.public_profiles p cross join params a
    where (p.id = a.viewer or (a.term <> '' and lower(p.username) = a.term))
      and not exists (select 1 from ranked r where r.id = p.id)
  ), projected as (
    select position, lower(username) as handle, id = viewer as own,
      jsonb_build_object('username',username,'rank',position,
        'tournaments_won',wins,'coins',coins::text) as item
    from candidates cross join params
  ), results as (
    select item, position, handle = term as exact
    from projected cross join params
    where (term = '' and position is not null)
       or (term <> '' and strpos(handle,term) > 0 and (position is not null or handle = term))
    order by exact desc, position
    limit greatest(1, least(p_limit, 100))
  )
  select jsonb_build_object(
    'entries', coalesce((select jsonb_agg(item order by exact desc, position) from results), '[]'::jsonb),
    'mine', (select item from projected where own)
  );
$$;

revoke all on function public.prize_leaderboard(uuid,text,text,integer) from public, anon, authenticated, service_role;
grant execute on function public.prize_leaderboard(uuid,text,text,integer) to anon, authenticated;
