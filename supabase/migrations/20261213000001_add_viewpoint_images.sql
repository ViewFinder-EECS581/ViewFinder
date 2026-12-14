-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213000001_add_viewpoint_images.sql
-- Description: Creates viewpoint_images for extra photos on a viewpoint (positions 0 to 9), with RLS for public read and owner-or-uploader insert, and a storage read policy for the caller's own folder.
-- Inputs: public.viewpoints (id type is copied from it), public.viewpoint_categories (grant target), storage.objects, auth.uid().
-- Outputs: table public.viewpoint_images with unique (viewpoint_id, position); grants on viewpoint_images and viewpoint_categories; RLS policies on viewpoint_images (select, insert), viewpoint_categories (delete), and storage.objects (select).
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: creates viewpoint_images with a viewpoint id type that matches viewpoints.id
do $$
-- Declares a variable for the viewpoint id type
declare
  -- Holds the type name of the viewpoint id column
  viewpoint_id_type text;
-- Starts the migration body
begin
  -- Reads the formatted type of viewpoints.id from the catalog
  select format_type(atttypid, atttypmod) into viewpoint_id_type
  -- Source catalog of table columns
  from pg_attribute
  -- Targets the id column of public.viewpoints
  where attrelid = 'public.viewpoints'::regclass and attname = 'id';

  -- Block: creates viewpoint_images with the same id type as viewpoints, using a formatted string
  execute format('create table if not exists public.viewpoint_images (
    id uuid primary key default gen_random_uuid(),
    viewpoint_id %s not null references public.viewpoints (id) on delete cascade,
    image_url text not null,
    media_path text not null,
    photo_name text not null,
    position smallint not null check (position >= 0 and position <= 9),
    created_at timestamptz not null default now(),
    unique (viewpoint_id, position)
  )', viewpoint_id_type);
-- Ends the PL/pgSQL body
end
-- Closes the dollar-quoted block
$$;

-- Block: turns on RLS for viewpoint_images
alter table public.viewpoint_images enable row level security;
-- Block: lets anon and authenticated read viewpoint images
grant select on public.viewpoint_images to anon, authenticated;
-- Block: lets signed-in users insert image rows; the policy below limits them
grant insert on public.viewpoint_images to authenticated;
-- Block: lets signed-in users delete category tags; the policy below limits rows
grant delete on public.viewpoint_categories to authenticated;

-- Block: drops the old public read policy on images so it can be recreated
drop policy if exists "Viewpoint images are publicly readable" on public.viewpoint_images;
-- Block: creates the policy that lets everyone read viewpoint images
create policy "Viewpoint images are publicly readable" on public.viewpoint_images for select using (true);

-- Block: drops the old insert policy so it can be recreated
drop policy if exists "Signed-in users can add viewpoint photos" on public.viewpoint_images;
-- Block: creates the policy that lets signed-in users add photos under the rules below
create policy "Signed-in users can add viewpoint photos" on public.viewpoint_images for insert to authenticated
  -- Insert is allowed only when all the conditions below hold
  with check (
    -- Position must be between 0 and 9
    position >= 0 and position <= 9
    -- Media path must start with the caller's uid folder
    and split_part(media_path, '/', 1) = (select auth.uid())::text
    -- Image URL must point at the viewpoints bucket path for this media
    and image_url like ('%/storage/v1/object/public/viewpoints/' || media_path)
    -- Position 0 (cover) requires the caller to own the viewpoint
    and (position > 0 or exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_images.viewpoint_id and viewpoints.user_id = (select auth.uid())))
  );

-- Block: drops the old untag policy so it can be recreated
drop policy if exists "Users can untag their own viewpoints" on public.viewpoint_categories;
-- Block: creates the policy that lets users remove category tags from their own viewpoints
create policy "Users can untag their own viewpoints" on public.viewpoint_categories for delete to authenticated
  -- Delete is allowed only for tags on viewpoints the caller owns
  using (exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_categories.viewpoint_id and viewpoints.user_id = (select auth.uid())));

-- Block: drops the old storage read policy so it can be recreated
drop policy if exists "Users can read their own viewpoint media" on storage.objects;
-- Block: creates the policy that lets users read objects in their own folder of the viewpoints bucket
create policy "Users can read their own viewpoint media" on storage.objects for select to authenticated
  -- Read only objects in the caller's uid folder of the viewpoints bucket
  using (bucket_id = 'viewpoints' and (storage.foldername(name))[1] = (select auth.uid())::text);
