-- Adds stop prices (for R-multiples), setup and mistake tags, a daily journal and daily
-- goal / loss-limit settings. Run once in the Supabase SQL editor after the first migration.

-- 1. Trades: stop price and tags --------------------------------------------------------------

alter table public.trades
  add column stop_price numeric check (stop_price is null or stop_price >= 0),
  add column setups text[] not null default '{}' check (cardinality(setups) <= 10),
  add column mistakes text[] not null default '{}' check (cardinality(mistakes) <= 10);

-- 2. Journal: a pre-market plan and an end-of-day review for each day ------------------------

create table public.journal_entries (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day        date not null,
  plan       text not null default '' check (char_length(plan) <= 5000),
  review     text not null default '' check (char_length(review) <= 5000),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

create trigger journal_entries_touch_updated_at
before update on public.journal_entries
for each row execute function public.touch_updated_at();

alter table public.journal_entries enable row level security;

create policy "Users read their own journal"
on public.journal_entries for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users add to their own journal"
on public.journal_entries for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users edit their own journal"
on public.journal_entries for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users delete from their own journal"
on public.journal_entries for delete to authenticated
using ((select auth.uid()) = user_id);

grant select, insert, update, delete on table public.journal_entries to authenticated;

-- 3. Settings: daily goal and daily loss limit (one row per user) ----------------------------

create table public.user_settings (
  user_id          uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  daily_goal       numeric check (daily_goal is null or daily_goal > 0),
  daily_loss_limit numeric check (daily_loss_limit is null or daily_loss_limit > 0),
  updated_at       timestamptz not null default now()
);

create trigger user_settings_touch_updated_at
before update on public.user_settings
for each row execute function public.touch_updated_at();

alter table public.user_settings enable row level security;

create policy "Users read their own settings"
on public.user_settings for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users add their own settings"
on public.user_settings for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users edit their own settings"
on public.user_settings for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

grant select, insert, update on table public.user_settings to authenticated;
