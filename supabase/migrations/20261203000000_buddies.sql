-- Accountability buddies: two people pair up with an invite code, and each sees the other's mascot,
-- level, this week's discipline grade, weekly challenges done and "disciplined days" streak.
-- Never P&L, trades or the journal: the only thing a buddy can ever read is the small card below.
-- Run once in the Supabase SQL editor after the earlier migrations.

-- 1. Links: who is paired with whom ------------------------------------------------------------
-- Each pairing is stored twice, once from each side, so "my buddies" is simply my own rows.
-- Nobody writes here directly: accept_buddy_invite and remove_buddy (section 4) add and remove both
-- rows together.

create table public.buddy_links (
  user_id    uuid not null references auth.users (id) on delete cascade,
  buddy_id   uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, buddy_id),
  check (user_id <> buddy_id)
);

-- For the cascade when the other person deletes their account.
create index buddy_links_buddy_id_idx on public.buddy_links (buddy_id);

alter table public.buddy_links enable row level security;

create policy "Users see their own buddy links"
on public.buddy_links for select to authenticated
using ((select auth.uid()) = user_id);

-- Read only through the Data API, whatever the project's automatic grants are. Signed-out users get nothing.
revoke all on table public.buddy_links from anon, authenticated;
grant select on table public.buddy_links to authenticated;

-- 2. Cards: what a buddy sees ------------------------------------------------------------------
-- One row per person, kept current by the app from what's already on the phone.

create table public.buddy_cards (
  user_id         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- The mascot's name and costume, never the email address.
  name            text not null check (char_length(name) between 1 and 40),
  outfit          text not null check (char_length(outfit) between 1 and 40),
  level           integer not null check (level between 1 and 100),
  -- This week's discipline grade from the report card; null in a week without trades.
  grade           text check (grade in ('A', 'B', 'C', 'D', 'F')),
  -- The Monday of the week that grade and challenges_done belong to.
  week_start      date not null,
  challenges_done integer not null default 0 check (challenges_done between 0 and 3),
  -- Trading days in a row, most recent first, inside the daily loss limit and without a losing run.
  streak          integer not null default 0 check (streak >= 0),
  updated_at      timestamptz not null default now()
);

-- updated_at is always the server's clock, on insert too, so "updated 2 hours ago" is honest.
create trigger buddy_cards_touch_updated_at
before insert or update on public.buddy_cards
for each row execute function public.touch_updated_at();

alter table public.buddy_cards enable row level security;

create policy "Users and their buddies read a card"
on public.buddy_cards for select to authenticated
using (
  (select auth.uid()) = user_id
  or exists (
    select 1
    from public.buddy_links l
    where l.user_id = (select auth.uid())
      and l.buddy_id = buddy_cards.user_id
  )
);

create policy "Users add their own card"
on public.buddy_cards for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users update their own card"
on public.buddy_cards for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

revoke all on table public.buddy_cards from anon, authenticated;
grant select, insert, update on table public.buddy_cards to authenticated;

-- 3. Invites: one short code per person -------------------------------------------------------
-- 8 characters of Crockford base32 (digits and letters without I, L, O and U), made by
-- create_buddy_invite below, valid for 7 days. Anyone with the code can pair up until it expires;
-- making a new code replaces the old one.

create table public.buddy_invites (
  code       text primary key check (code ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),
  user_id    uuid not null unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);

alter table public.buddy_invites enable row level security;

create policy "Users see their own invite"
on public.buddy_invites for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users cancel their own invite"
on public.buddy_invites for delete to authenticated
using ((select auth.uid()) = user_id);

-- No insert or update: codes only come from create_buddy_invite, so nobody picks their own code or expiry.
revoke all on table public.buddy_invites from anon, authenticated;
grant select, delete on table public.buddy_invites to authenticated;

-- 4. Functions ---------------------------------------------------------------------------------
-- Problems a person can fix are raised with hint 'buddy' and a sentence the app shows as it is.

-- Returns the signed-in user's live invite code, making one if there's none (or if p_replace).
create function public.create_buddy_invite(p_replace boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me       uuid := auth.uid();
  v_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_invite   public.buddy_invites%rowtype;
  v_bytes    bytea;
  v_code     text;
begin
  if v_me is null then
    raise exception 'Not signed in';
  end if;

  if not coalesce(p_replace, false) then
    select * into v_invite from public.buddy_invites where user_id = v_me and expires_at > now();
    if found then
      return jsonb_build_object('code', v_invite.code, 'expires_at', v_invite.expires_at);
    end if;
  end if;

  -- Tidy up anyone's codes that ran out more than a week ago.
  delete from public.buddy_invites where expires_at < now() - interval '7 days';

  for attempt in 1..5 loop
    -- 8 characters of 5 random bits each, from bytes 8 to 15 of a version 4 UUID: those are random
    -- apart from the two variant bits at the top of byte 8, which the mask drops.
    v_bytes := uuid_send(gen_random_uuid());
    v_code := '';
    for i in 8..15 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) & 31) + 1, 1);
    end loop;

    begin
      insert into public.buddy_invites (code, user_id)
      values (v_code, v_me)
      on conflict (user_id) do update
        set code = excluded.code, created_at = now(), expires_at = now() + interval '7 days'
      returning * into v_invite;
      return jsonb_build_object('code', v_invite.code, 'expires_at', v_invite.expires_at);
    exception when unique_violation then
      -- Someone else holds that code (about one chance in a trillion): draw another.
      null;
    end;
  end loop;

  raise exception 'Couldn’t make an invite code. Try again.' using hint = 'buddy';
end;
$$;

-- Pairs the signed-in user with the owner of an invite code. Returns {buddy_id, name}.
create function public.accept_buddy_invite(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me    uuid := auth.uid();
  v_code  text;
  v_buddy uuid;
  v_name  text;
begin
  if v_me is null then
    raise exception 'Not signed in';
  end if;

  -- Forgive how it was typed: case, spaces and dashes, and O, I or L for 0, 1 and 1.
  v_code := translate(upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g')), 'OIL', '011');

  select user_id into v_buddy
  from public.buddy_invites
  where code = v_code and expires_at > now();

  if v_buddy is null then
    raise exception 'That code doesn’t match an invite. It may have expired or been replaced, so ask your friend for a new one.'
      using hint = 'buddy';
  end if;
  if v_buddy = v_me then
    raise exception 'That’s your own code. Send it to a friend, or type theirs here.' using hint = 'buddy';
  end if;

  -- Lock both people's pairings until this commits, so two accepts at once can't get past the limit
  -- or pair the same two people twice. Always lower id first, so two accepts can't deadlock.
  perform pg_advisory_xact_lock(hashtextextended('buddy:' || least(v_me, v_buddy)::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('buddy:' || greatest(v_me, v_buddy)::text, 0));

  if exists (select 1 from public.buddy_links where user_id = v_me and buddy_id = v_buddy) then
    raise exception 'You’re already buddies.' using hint = 'buddy';
  end if;
  if (select count(*) from public.buddy_links where user_id = v_me) >= 10 then
    raise exception 'You already have 10 buddies, the most there can be. Remove one to add another.' using hint = 'buddy';
  end if;
  if (select count(*) from public.buddy_links where user_id = v_buddy) >= 10 then
    raise exception 'Your friend already has 10 buddies, the most there can be.' using hint = 'buddy';
  end if;

  insert into public.buddy_links (user_id, buddy_id)
  values (v_me, v_buddy), (v_buddy, v_me);

  select name into v_name from public.buddy_cards where user_id = v_buddy;
  return jsonb_build_object('buddy_id', v_buddy, 'name', v_name);
end;
$$;

-- Unpairs the signed-in user and p_buddy, from both sides. Doing it twice is harmless.
create function public.remove_buddy(p_buddy uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from public.buddy_links
  where (user_id = auth.uid() and buddy_id = p_buddy)
     or (user_id = p_buddy and buddy_id = auth.uid());
end;
$$;

revoke execute on function public.create_buddy_invite(boolean) from public, anon;
grant execute on function public.create_buddy_invite(boolean) to authenticated;
revoke execute on function public.accept_buddy_invite(text) from public, anon;
grant execute on function public.accept_buddy_invite(text) to authenticated;
revoke execute on function public.remove_buddy(uuid) from public, anon;
grant execute on function public.remove_buddy(uuid) to authenticated;

-- 5. Deleting an account -----------------------------------------------------------------------
-- delete_my_account (first migration) deletes the auth.users row. Every table above references it
-- with ON DELETE CASCADE, so the card, the invite and the links from both sides go with it, and the
-- person disappears from their buddies' lists. Nothing to change there.
