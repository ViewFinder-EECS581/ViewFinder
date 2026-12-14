-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261206220000_create_viewpoints.sql
-- Description: Creates the viewpoints table for user-owned places (coordinates, text, cover media paths), backfills legacy columns, adds an index, RLS policies and the viewpoints storage bucket with upload and delete policies.
-- Inputs: auth.users (owner FK), storage.buckets and storage.objects (Supabase storage schema). Legacy columns name, note and photo_path are read only if they exist.
-- Outputs: table public.viewpoints; index viewpoints_created_at_idx; RLS policies on viewpoints (public select, owner insert); storage bucket viewpoints; policies on storage.objects for insert and delete.
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-06

-- Block: creates the viewpoints table with one row per user-owned viewpoint, if it is missing
create table if not exists public.viewpoints (
  -- Primary key id, generated as a random UUID
  id uuid primary key default gen_random_uuid(),
  -- Owner user; deleting that user also deletes their viewpoints
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Title, required, 1 to 80 characters
  title text not null check (char_length(title) between 1 and 80),
  -- Area label, defaults to 'Uploaded viewpoint'
  area text not null default 'Uploaded viewpoint',
  -- Latitude in degrees, must be between -90 and 90
  latitude double precision not null check (latitude between -90 and 90),
  -- Longitude in degrees, must be between -180 and 180
  longitude double precision not null check (longitude between -180 and 180),
  -- Rich description stored as JSON, required
  description jsonb not null,
  -- Plain-text description, required, 1 to 2000 characters
  description_text text not null check (char_length(description_text) between 1 and 2000),
  -- Public URL of the cover image, required
  image_url text not null,
  -- Storage path of the cover media, required
  media_path text not null,
  -- Original photo file name, required
  photo_name text not null,
  -- Optional creator credit as free text
  creator text,
  -- Optional capture date as free text
  captured_at text,
  -- Creation timestamp, defaults to now
  created_at timestamptz not null default now()
);

-- Block: adds newer columns to viewpoints when an older table already exists
alter table public.viewpoints
  -- Title column, added if missing (nullable here, backfilled below)
  add column if not exists title text,
  -- Plain-text description column, added if missing
  add column if not exists description_text text,
  -- Cover image URL column, added if missing
  add column if not exists image_url text,
  -- Storage path column, added if missing
  add column if not exists media_path text,
  -- Creator column, added if missing
  add column if not exists creator text,
  -- Capture date column, added if missing
  add column if not exists captured_at text;

-- Block: one-off PL/pgSQL block that backfills and relaxes legacy columns
do $$
-- Declares a variable for the current type of the id column
declare
  -- Holds the data type name of viewpoints.id
  viewpoint_id_type text;
-- Starts the migration body
begin
  -- Reads the data type of viewpoints.id from the catalog
  select data_type into viewpoint_id_type
  -- Source catalog of column metadata
  from information_schema.columns
  -- Limits the lookup to the public schema
  where table_schema = 'public'
    -- Limits the lookup to the viewpoints table
    and table_name = 'viewpoints'
    -- Limits the lookup to the id column
    and column_name = 'id';

  -- Checks whether id is text so it can switch to a text default
  if viewpoint_id_type in ('text', 'character varying') then
    -- Sets the id default to a random UUID cast to text
    execute 'alter table public.viewpoints alter column id set default gen_random_uuid()::text';
  -- Closes the id type check
  end if;

  -- Checks whether a legacy name column still exists
  if exists (
    -- Looks up the legacy name column in the catalog
    select 1 from information_schema.columns
    -- Targets the legacy name column
    where table_schema = 'public' and table_name = 'viewpoints' and column_name = 'name'
  -- Only runs when the legacy name column is present
  ) then
    -- Copies legacy name into title where title is still null
    execute 'update public.viewpoints set title = coalesce(title, name) where title is null';
    -- Makes the legacy name column nullable so new rows can omit it
    execute 'alter table public.viewpoints alter column name drop not null';
  -- Closes the legacy name check
  end if;
  -- Checks whether a legacy note column exists
  if exists (
    -- Looks up the legacy note column in the catalog
    select 1 from information_schema.columns
    -- Targets the legacy note column
    where table_schema = 'public' and table_name = 'viewpoints' and column_name = 'note'
  -- Only runs when the legacy note column is present
  ) then
    -- Copies legacy note into description_text where that is still null
    execute 'update public.viewpoints set description_text = coalesce(description_text, note) where description_text is null';
    -- Makes the legacy note column nullable
    execute 'alter table public.viewpoints alter column note drop not null';
  -- Closes the legacy note check
  end if;
  -- Checks whether a legacy photo_path column exists
  if exists (
    -- Looks up the legacy photo_path column in the catalog
    select 1 from information_schema.columns
    -- Targets the legacy photo_path column
    where table_schema = 'public' and table_name = 'viewpoints' and column_name = 'photo_path'
  -- Only runs when the legacy photo_path column is present
  ) then
    -- Copies photo_path into media_path where media_path is still null
    execute 'update public.viewpoints set media_path = coalesce(media_path, photo_path) where media_path is null';
    -- Copies photo_path into image_url only when it is an http URL
    execute 'update public.viewpoints set image_url = coalesce(image_url, photo_path) where image_url is null and photo_path like ''http%''';
    -- Makes the legacy photo_path column nullable
    execute 'alter table public.viewpoints alter column photo_path drop not null';
  -- Closes the legacy photo_path check
  end if;
-- Ends the migration block
end
-- Ends the PL/pgSQL body
$$;

-- Block: creates an index for newest-first ordering of viewpoints
create index if not exists viewpoints_created_at_idx
  -- Indexes created_at in descending order
  on public.viewpoints (created_at desc);

-- Block: turns on row level security so the policies below control access
alter table public.viewpoints enable row level security;

-- Block: grants table privileges used by the API roles on viewpoints
grant select on public.viewpoints to anon, authenticated;
-- Lets signed-in users insert viewpoints; RLS limits which rows they may insert
grant insert on public.viewpoints to authenticated;

-- Block: drops the old public read policy so it can be recreated
drop policy if exists "Viewpoints are publicly readable" on public.viewpoints;
-- Drops the same-named policy if it already exists
drop policy if exists "Anyone can view viewpoints" on public.viewpoints;
-- Block: creates the policy that lets everyone read every viewpoint
create policy "Anyone can view viewpoints"
  -- Applies to select queries on viewpoints
  on public.viewpoints for select
  -- Condition true: every row is visible
  using (true);

-- Block: drops the old insert policy so it can be recreated
drop policy if exists "Users can create their own viewpoints" on public.viewpoints;
-- Block: creates the policy that lets a signed-in user insert only their own viewpoints
create policy "Users can create their own viewpoints"
  -- Applies to inserts by authenticated users only
  on public.viewpoints for insert to authenticated
  -- Requires user_id to equal the caller's auth uid
  with check ((select auth.uid()) = user_id);

-- Block: creates or updates the viewpoints storage bucket
insert into storage.buckets (
  -- Bucket id column
  id,
  -- Bucket name column
  name,
  -- Bucket is public, so media URLs are readable without auth
  public,
  -- Per-file size limit column
  file_size_limit,
  -- Allowed MIME types column
  allowed_mime_types
)
-- Inserts the bucket row with these values
values (
  -- Bucket id value
  'viewpoints',
  -- Bucket name value
  'viewpoints',
  -- Public flag value
  true,
  -- File size limit in bytes (52428800, which is 50 MiB)
  52428800,
  -- Allowed image and video MIME types
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']
)
-- Updates settings if the bucket already exists
on conflict (id) do update
-- Applies the new settings to the existing bucket
set
  -- Syncs the public flag
  public = excluded.public,
  -- Syncs the file size limit
  file_size_limit = excluded.file_size_limit,
  -- Syncs the allowed MIME types
  allowed_mime_types = excluded.allowed_mime_types;

-- Block: drops the old upload policy on storage objects so it can be recreated
drop policy if exists "Users can upload their own viewpoint media" on storage.objects;
-- Block: creates the policy for uploads into the viewpoints bucket
create policy "Users can upload their own viewpoint media"
  -- Applies to inserts by authenticated users
  on storage.objects for insert to authenticated
  -- Upload is allowed only when the check below holds
  with check (
    -- Limits the policy to the viewpoints bucket
    bucket_id = 'viewpoints'
    -- Only allows uploads into the folder named after the caller's uid
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Block: creates the policy that lets users delete their own viewpoint media
drop policy if exists "Users can remove their own viewpoint media" on storage.objects;
-- Applies to deletes by authenticated users
create policy "Users can remove their own viewpoint media"
  -- Delete is allowed only when the check below holds
  on storage.objects for delete to authenticated
  -- Limits the policy to the viewpoints bucket
  using (
    -- Only allows deletes inside the caller's own uid folder
    bucket_id = 'viewpoints'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
