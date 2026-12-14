-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213000002_add_viewpoint_image_uploader.sql
-- Description: Records which user uploaded each viewpoint image, backfills existing rows from the media path folder, blocks anon writes, and rewrites the insert policy and adds a delete policy keyed on the uploader.
-- Inputs: public.viewpoint_images, public.viewpoints (owner check), auth.users, auth.uid().
-- Outputs: column viewpoint_images.user_id (FK to auth.users, on delete set null, default auth.uid()); revokes on viewpoint_images from anon; grant delete on viewpoint_images to authenticated; replaced insert policy and new delete policy "Uploaders and owners can remove viewpoint photos".
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: adds a user_id column that records the uploader of each viewpoint image
alter table public.viewpoint_images
  -- Uploader id defaults to the caller; deleting the user sets it to null
  add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete set null;

-- Block: backfills user_id for existing images
update public.viewpoint_images i
  -- Sets user_id from the matching auth user
  set user_id = u.id
  -- Source of user ids
  from auth.users u
  -- Only fills rows missing user_id whose media folder name matches a user id
  where i.user_id is null and u.id::text = split_part(i.media_path, '/', 1);

-- Block: removes all write privileges on viewpoint_images from anon
revoke insert, update, delete, truncate, references, trigger on public.viewpoint_images from anon;
-- Block: lets signed-in users delete image rows; the policy below limits which rows
grant delete on public.viewpoint_images to authenticated;

-- Block: drops the old insert policy so it can be recreated
drop policy if exists "Signed-in users can add viewpoint photos" on public.viewpoint_images;
-- Block: creates the insert policy that also requires user_id to be the caller
create policy "Signed-in users can add viewpoint photos" on public.viewpoint_images for insert to authenticated
  -- Insert is allowed only when all the conditions below hold
  with check (
    -- Row must record the caller as the uploader
    user_id = (select auth.uid())
    -- Position must be between 0 and 9
    and position >= 0 and position <= 9
    -- Media path must start with the caller's uid folder
    and split_part(media_path, '/', 1) = (select auth.uid())::text
    -- Image URL must point at the viewpoints bucket path for this media
    and image_url like ('%/storage/v1/object/public/viewpoints/' || media_path)
    -- Position 0 (cover) requires the caller to own the viewpoint
    and (position > 0 or exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_images.viewpoint_id and viewpoints.user_id = (select auth.uid())))
  );

-- Block: drops the old delete policy so it can be recreated
drop policy if exists "Uploaders and owners can remove viewpoint photos" on public.viewpoint_images;
-- Block: creates the policy that lets the uploader or the viewpoint owner delete a photo
create policy "Uploaders and owners can remove viewpoint photos" on public.viewpoint_images for delete to authenticated
  -- Delete is allowed when the condition below holds
  using (
    -- The uploader can delete their own photo
    user_id = (select auth.uid())
    -- The viewpoint owner can delete any photo on their viewpoint
    or exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_images.viewpoint_id and viewpoints.user_id = (select auth.uid()))
  );
