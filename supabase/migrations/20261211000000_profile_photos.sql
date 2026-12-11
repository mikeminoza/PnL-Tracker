-- Profile photos ---------------------------------------------------------------------------------
--
-- A person's profile is their name and an optional photo, kept in their account's user metadata
-- (pnl_profile) like the avatar's look. The photo itself goes in this storage bucket, at
-- <user id>/<random id>.jpg, resized on the phone to 512 × 512 or smaller first. Without a photo
-- the app shows the person's avatar instead.
--
-- The bucket is public, so the app can show a photo from its address alone. The address has a random
-- part and is only shown to its owner, so photos can't be listed or guessed. Only the owner can add or
-- remove files in their own folder.
--
-- Run after 20261210000000_trader_time_zone.sql. Safe to run twice.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', true, 1048576, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Removing a file needs to see it first, so owners can read their own folder's listing.
drop policy if exists "Users see their own profile photos" on storage.objects;
create policy "Users see their own profile photos"
  on storage.objects for select to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users add their own profile photos" on storage.objects;
create policy "Users add their own profile photos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users remove their own profile photos" on storage.objects;
create policy "Users remove their own profile photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
