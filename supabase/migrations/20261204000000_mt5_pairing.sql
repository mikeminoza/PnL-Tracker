-- MT5 pairing: connect the Lotling EA to an account with a code shown on the MT5 chart, instead of
-- pasting a sync key. Run once in the Supabase SQL editor after the earlier migrations.
--
--   1. The EA calls mt5_pair_start and shows the code it gets back on the chart.
--   2. The person types the code into the app, which calls mt5_pair_claim.
--   3. The EA, asking every few seconds with mt5_pair_poll, collects an ordinary sync key, and from
--      then on sends trades through mt5_ingest exactly as before.
--
-- Problems a person can fix are raised with hint 'mt5' and a sentence the app shows as it is.

-- 1. Codes waiting to be typed in ------------------------------------------------------------

create table public.mt5_pairings (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique check (code ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),
  -- SHA-256 of the secret only the EA holds. The plain secret is never stored.
  secret_hash  text not null unique,
  mt5_login    bigint not null check (mt5_login > 0),
  mt5_server   text not null check (char_length(mt5_server) between 1 and 64),
  -- Who typed the code in. Null while it's waiting.
  user_id      uuid references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  -- 15 minutes after the code was made, and again 15 minutes after it was claimed.
  expires_at   timestamptz not null default now() + interval '15 minutes',
  claimed_at   timestamptz,
  -- When the EA first collected its key.
  delivered_at timestamptz
);

create index mt5_pairings_waiting_idx on public.mt5_pairings (mt5_login, mt5_server) where user_id is null;
create index mt5_pairings_expires_idx on public.mt5_pairings (expires_at);

-- 2. Wrong codes typed in, for the rate limit ------------------------------------------------

create table public.mt5_pair_failures (
  user_id uuid not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now()
);

create index mt5_pair_failures_user_at_idx on public.mt5_pair_failures (user_id, at);

-- Only the functions below touch these tables. Supabase grants new tables to anon and
-- authenticated by default, so take that back; row level security with no policies backs it up.
alter table public.mt5_pairings enable row level security;
alter table public.mt5_pair_failures enable row level security;
revoke all on table public.mt5_pairings from anon, authenticated;
revoke all on table public.mt5_pair_failures from anon, authenticated;

-- 3. Functions -------------------------------------------------------------------------------

-- Called by the EA (signed out): makes a code for one MT5 account. Returns {code, secret, expires_at}.
-- Each EA keeps its own code until it's used or runs out, so two EAs waiting on one account never
-- cancel each other's codes.
create function public.mt5_pair_start(p_login bigint, p_server text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_server   text := btrim(coalesce(p_server, ''));
  v_secret   text;
  v_bytes    bytea;
  v_code     text;
  v_row      public.mt5_pairings%rowtype;
begin
  if p_login is null or p_login <= 0 then
    raise exception 'MT5 didn’t report an account number. Log in to your account in MT5, then try again.'
      using hint = 'mt5';
  end if;
  if char_length(v_server) not between 1 and 64 then
    raise exception 'MT5 didn’t report a server name. Log in to your account in MT5, then try again.'
      using hint = 'mt5';
  end if;

  -- Tidy up codes that ran out, used or not.
  delete from public.mt5_pairings where expires_at < now();

  if (select count(*) from public.mt5_pairings where user_id is null) >= 1000 then
    raise exception 'Lotling is busy. Try again in a few minutes.' using hint = 'mt5';
  end if;

  if (
    select count(*) from public.mt5_pairings
    where user_id is null and mt5_login = p_login and mt5_server = v_server
  ) >= 5 then
    raise exception 'Too many codes are waiting for this account. Remove the EA from extra charts, or wait 15 minutes.'
      using hint = 'mt5';
  end if;

  -- Two version 4 UUIDs as 64 hex characters: 244 random bits.
  v_secret := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  for attempt in 1..5 loop
    -- 8 characters of 5 random bits each, from bytes 8 to 15 of a version 4 UUID (as for buddy codes).
    v_bytes := uuid_send(gen_random_uuid());
    v_code := '';
    for i in 8..15 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) & 31) + 1, 1);
    end loop;

    begin
      insert into public.mt5_pairings (code, secret_hash, mt5_login, mt5_server)
      values (v_code, encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), p_login, v_server)
      returning * into v_row;
      return jsonb_build_object('code', v_row.code, 'secret', v_secret, 'expires_at', v_row.expires_at);
    exception when unique_violation then
      -- That code is taken (about one chance in a trillion): draw another.
      null;
    end;
  end loop;

  raise exception 'Couldn’t make a code. Try again.' using hint = 'mt5';
end;
$$;

-- Called by the app (signed in) with the code from the chart. Returns {login, server} on a match,
-- or {error} with a sentence to show. A wrong code is returned rather than raised so that the try is
-- recorded for the rate limit; wrong, expired and used codes all get the same answer.
create function public.mt5_pair_claim(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me     uuid := auth.uid();
  -- Forgives case, spaces and dashes, and O, I or L typed for 0, 1 and 1, the same way the app does.
  v_code   text := translate(upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g')), 'OIL', '011');
  v_login  bigint;
  v_server text;
begin
  if v_me is null then
    raise exception 'Not signed in';
  end if;

  if (
    select count(*) from public.mt5_pair_failures
    where user_id = v_me and at > now() - interval '1 hour'
  ) >= 10 then
    raise exception 'Too many tries. Wait an hour and try again.' using hint = 'mt5';
  end if;

  update public.mt5_pairings
  set user_id = v_me, claimed_at = now(), expires_at = now() + interval '15 minutes'
  where code = v_code and user_id is null and expires_at > now()
  returning mt5_login, mt5_server into v_login, v_server;

  if not found then
    insert into public.mt5_pair_failures (user_id) values (v_me);
    delete from public.mt5_pair_failures where at < now() - interval '1 day';
    return jsonb_build_object('error', 'That code didn’t match. Check the code on the MT5 chart; codes last 15 minutes.');
  end if;

  return jsonb_build_object('login', v_login, 'server', v_server);
end;
$$;

-- Called by the EA (signed out) every few seconds while it shows a code. Returns {status: 'waiting'}
-- until the code is typed in, then {status: 'paired', sync_key}, or {status: 'expired'}.
-- Safe to repeat: the key is worked out from the EA's secret, so a lost reply gets the same key again,
-- and the server, which keeps only hashes, can't rebuild it without that secret.
create function public.mt5_pair_poll(p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row  public.mt5_pairings%rowtype;
  v_key  text;
  v_hash text;
begin
  if p_secret is null or p_secret !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('status', 'expired');
  end if;

  select * into v_row
  from public.mt5_pairings
  where secret_hash = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex') and expires_at > now()
  for update;

  if not found then
    return jsonb_build_object('status', 'expired');
  end if;
  if v_row.user_id is null then
    return jsonb_build_object('status', 'waiting');
  end if;

  -- Same format as keys made in the app: pnl_ and 48 hex characters.
  v_key  := 'pnl_' || left(encode(sha256(convert_to('lotling-sync-key:' || p_secret, 'UTF8')), 'hex'), 48);
  v_hash := encode(sha256(convert_to(v_key, 'UTF8')), 'hex');

  if v_row.delivered_at is null then
    insert into public.sync_keys (user_id, key_hash, label)
    values (v_row.user_id, v_hash, left(format('MT5 %s · %s', v_row.mt5_login, v_row.mt5_server), 60))
    on conflict (key_hash) do nothing;
    update public.mt5_pairings set delivered_at = now() where id = v_row.id;
  elsif not exists (select 1 from public.sync_keys where key_hash = v_hash) then
    -- Disconnected in the app since then: don't bring the key back.
    return jsonb_build_object('status', 'expired');
  end if;

  return jsonb_build_object('status', 'paired', 'sync_key', v_key);
end;
$$;

-- Supabase also grants new functions to anon and authenticated directly, so revoke from them too.
revoke execute on function public.mt5_pair_start(bigint, text) from public, anon, authenticated;
revoke execute on function public.mt5_pair_claim(text) from public, anon, authenticated;
revoke execute on function public.mt5_pair_poll(text) from public, anon, authenticated;
grant execute on function public.mt5_pair_start(bigint, text) to anon, authenticated;
grant execute on function public.mt5_pair_claim(text) to authenticated;
grant execute on function public.mt5_pair_poll(text) to anon, authenticated;
