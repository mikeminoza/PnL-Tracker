-- Date MetaTrader trades by the trader's own day ------------------------------------------------
--
-- MT5 dates deals by the broker's server clock, often GMT+2 or GMT+3, which can put an evening trade
-- in New York on the next day: today's net, the loss limit alert and the cooldown then miss it, and
-- the next morning starts in a cooldown. Now the app saves the phone's time zone here, the EA (2.10
-- and later) sends each position's close time in UTC (closed_at), and mt5_ingest dates the trade in
-- that zone. Without a saved zone, or from an older EA, it keeps the server's date (closed_on).
--
-- Run after 20261204000000_mt5_pairing.sql. Safe to run twice.

alter table public.user_settings
  add column if not exists time_zone text check (time_zone is null or length(time_zone) between 1 and 64);

create or replace function public.mt5_ingest(p_key text, p_trades jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key_id   uuid;
  v_user_id  uuid;
  v_tz       text;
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

  -- The trader's time zone, if the app saved one Postgres knows.
  select s.time_zone into v_tz
  from public.user_settings s
  where s.user_id = v_user_id
    and exists (select 1 from pg_catalog.pg_timezone_names z where z.name = s.time_zone);

  with incoming as (
    select
      t.*,
      coalesce(
        case
          when v_tz is not null and t.closed_at between 946684800 and 4102444800
          then (pg_catalog.to_timestamp(t.closed_at) at time zone v_tz)::date
        end,
        t.closed_on
      ) as trade_day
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
      closed_at    bigint,
      note         text
    )
    where t.external_id like 'mt5:%'
      and t.side in ('long', 'short')
      and t.quantity > 0
      and t.entry_price >= 0
      and t.exit_price >= 0
      and t.closed_on is not null
      and coalesce(t.symbol, '') <> ''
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
      trade_day,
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

-- create or replace keeps the function's grants; restated so this file stands on its own.
revoke execute on function public.mt5_ingest(text, jsonb) from public;
grant execute on function public.mt5_ingest(text, jsonb) to anon, authenticated;
