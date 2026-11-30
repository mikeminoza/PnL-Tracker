-- Trades for the PnL Tracker app. Run this once in the Supabase SQL editor
-- (or with `npx supabase db push` if the project is linked to the Supabase CLI).

create table public.trades (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol      text not null check (char_length(symbol) between 1 and 16),
  side        text not null check (side in ('long', 'short')),
  quantity    numeric not null check (quantity > 0),
  multiplier  numeric not null default 1 check (multiplier > 0),
  entry_price numeric not null check (entry_price >= 0),
  exit_price  numeric not null check (exit_price >= 0),
  fees        numeric not null default 0 check (fees >= 0),
  closed_on   date not null,
  note        text not null default '' check (char_length(note) <= 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index trades_user_closed_on_idx on public.trades (user_id, closed_on desc);

-- Let signed-in users reach the table through the Data API; the row level security policies below
-- still limit each of them to their own rows. Needed when the project has "Grant API access to new
-- tables automatically" turned off, and harmless when it's on. Signed-out (anon) users get nothing.
grant select, insert, update, delete on table public.trades to authenticated;

-- Keep updated_at current on every edit.
create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trades_touch_updated_at
before update on public.trades
for each row execute function public.touch_updated_at();

-- Row level security: a signed-in user can only see and change their own trades.
alter table public.trades enable row level security;

create policy "Users read their own trades"
on public.trades for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users add their own trades"
on public.trades for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users edit their own trades"
on public.trades for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users delete their own trades"
on public.trades for delete
to authenticated
using ((select auth.uid()) = user_id);

-- Lets a signed-in user delete their own account from inside the app
-- (Apple requires in-app account deletion for apps that offer sign-up).
-- Their trades go with it through the foreign key's ON DELETE CASCADE.
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
