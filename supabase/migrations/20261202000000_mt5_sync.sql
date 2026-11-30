-- MetaTrader 5 sync: broker-reported P&L, a unique MT5 position id per trade (so nothing is
-- ever imported twice), per-user sync keys, and the function the MT5 Expert Advisor calls.
-- Run once in the Supabase SQL editor after the earlier migrations.

-- 1. Trades: where each trade came from, and MT5's own numbers ----------------------------------

alter table public.trades
  -- 'manual' (typed in the app), 'csv' (CSV import) or 'mt5' (EA sync or MT5 report import).
  add column source text not null default 'manual' check (source in ('manual', 'csv', 'mt5')),
  -- 'mt5:<account login>:<position id>' for MetaTrader trades; empty for everything else.
  add column external_id text check (external_id is null or char_length(external_id) <= 100),
  -- Net P&L in account currency as the broker reported it (profit + commission + swap + fees).
  -- When set, the app uses it instead of working P&L out from prices, which is wrong for most forex pairs.
  add column reported_pnl numeric;

-- The duplicate guard: one row per MT5 position per user, however many times it's sent or imported.
-- Rows without an external id (manual and CSV trades) are unaffected, because nulls never clash.
alter table public.trades
  add constraint trades_user_external_id_key unique (user_id, external_id);

-- 2. Sync keys: one per MT5 terminal, stored only as a SHA-256 hash ----------------------------

create table public.sync_keys (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key_hash     text not null unique,
  label        text not null default 'MetaTrader 5' check (char_length(label) <= 60),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.sync_keys enable row level security;

create policy "Users see their own sync keys"
on public.sync_keys for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users create their own sync keys"
on public.sync_keys for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users revoke their own sync keys"
on public.sync_keys for delete to authenticated
using ((select auth.uid()) = user_id);

grant select, insert, delete on table public.sync_keys to authenticated;

-- 3. The EA's way in -------------------------------------------------------------------------
-- The EA only has the project's publishable key (signed-out access), so this function checks the
-- sync key itself and writes the trades for that key's owner. Up to 500 trades per call.
-- Positions already in the account are skipped, so the EA can safely resend its history.

create function public.mt5_ingest(p_key text, p_trades jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key_id   uuid;
  v_user_id  uuid;
  v_inserted integer;
begin
  select id, user_id into v_key_id, v_user_id
  from public.sync_keys
  where key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');

  if v_user_id is null then
    raise exception 'Unknown sync key. Create a new one in the app under Account > Connect MetaTrader 5.'
      using errcode = '28000';
  end if;

  if jsonb_typeof(p_trades) is distinct from 'array' or jsonb_array_length(p_trades) > 500 then
    raise exception 'Send a list of at most 500 trades per call.' using errcode = '22023';
  end if;

  update public.sync_keys set last_used_at = now() where id = v_key_id;

  with incoming as (
    select *
    from jsonb_to_recordset(p_trades) as t(
      external_id  text,
      symbol       text,
      side         text,
      quantity     numeric,
      entry_price  numeric,
      exit_price   numeric,
      stop_price   numeric,
      fees         numeric,
      reported_pnl numeric,
      closed_on    date,
      note         text
    )
    where external_id like 'mt5:%'
      and side in ('long', 'short')
      and quantity > 0
      and entry_price >= 0
      and exit_price >= 0
      and closed_on is not null
      and coalesce(symbol, '') <> ''
  ),
  inserted as (
    insert into public.trades (
      user_id, symbol, side, quantity, multiplier, entry_price, exit_price, stop_price,
      fees, closed_on, note, source, external_id, reported_pnl
    )
    select
      v_user_id,
      upper(left(symbol, 16)),
      side,
      quantity,
      1,
      entry_price,
      exit_price,
      -- Only a stop on the losing side of the entry gives a meaningful R.
      case
        when stop_price > 0 and side = 'long' and stop_price < entry_price then stop_price
        when stop_price > 0 and side = 'short' and stop_price > entry_price then stop_price
      end,
      abs(coalesce(fees, 0)),
      closed_on,
      left(coalesce(note, ''), 2000),
      'mt5',
      left(external_id, 100),
      reported_pnl
    from incoming
    on conflict (user_id, external_id) do nothing
    returning 1
  )
  select count(*) into v_inserted from inserted;

  return jsonb_build_object('received', jsonb_array_length(p_trades), 'added', v_inserted);
end;
$$;

revoke execute on function public.mt5_ingest(text, jsonb) from public;
grant execute on function public.mt5_ingest(text, jsonb) to anon, authenticated;
