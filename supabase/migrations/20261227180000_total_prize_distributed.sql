-- Only the global total is public. Keep ledger rows behind their existing RLS.
-- Return decimal text so even sums above JS's safe integer range remain exact.
create function public.total_prize_distributed()
returns text
language sql stable security definer
set search_path = ''
set row_security = off
as $$
  -- admin_distribute_prizes writes one UNIQUE reference per tournament/player/rank.
  -- A rank can normalize to the empty string. Never deduplicate by amount.
  select coalesce(sum(w.amount), 0)::text
  from public.wallet_transactions as w
  where w.transaction_type = 'prize'
    and w.status = 'completed'
    and w.processed_at is not null
    and w.amount > 0
    and w.balance_after - w.balance_before = w.amount
    and w.reference ~ '^prize:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f-]{36}:[a-z0-9_-]*$'
    and split_part(w.reference, ':', 3) = w.user_id::text
    and not exists (
      select 1 from public.tournament_manual_coin_credits as c
      where c.wallet_transaction_id = w.id
    );
$$;

revoke all on function public.total_prize_distributed() from public, anon, authenticated, service_role;
grant execute on function public.total_prize_distributed() to anon, authenticated;
