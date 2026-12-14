-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213000009_allow_moderated_media_removal.sql
-- Description: Replaces the storage delete policy so admins and viewpoint owners can remove media files from the viewpoints bucket.
-- Inputs: storage.objects, public.viewpoint_images, public.viewpoints, public.is_admin(), auth.uid().
-- Outputs: policy "Admins and viewpoint owners can remove viewpoint media" on storage.objects (delete, authenticated).
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: drops the old storage delete policy so it can be recreated
drop policy if exists "Admins and viewpoint owners can remove viewpoint media" on storage.objects;
-- Block: creates the policy that lets admins and viewpoint owners delete viewpoint media files
create policy "Admins and viewpoint owners can remove viewpoint media" on storage.objects for delete to authenticated
  -- Delete is allowed when the conditions below hold
  using (
    -- Limits the policy to the viewpoints bucket
    bucket_id = 'viewpoints'
    -- Opens the admin-or-owner condition
    and (
      -- Admins may delete any file in the bucket
      (select public.is_admin())
      -- Owners may delete files that belong to their viewpoints
      or exists (
        -- Joins image rows to their viewpoints
        select 1 from public.viewpoint_images i join public.viewpoints v on v.id = i.viewpoint_id
        -- Keeps only viewpoints owned by the caller
        where v.user_id = (select auth.uid())
          -- Matches the object name to the image's full or thumbnail path
          and storage.objects.name in (i.media_path, replace(i.media_path, '-full.webp', '-thumb.webp'))
      )
    )
  );
