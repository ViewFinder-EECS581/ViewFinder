-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213000011_restrict_viewpoint_owner_writes.sql
-- Description: Narrows owner updates of viewpoints to five columns and tightens the viewpoint insert policy so media must sit in the caller's uid folder.
-- Inputs: public.viewpoints, the existing insert policy "Users can create their own viewpoints", auth.uid().
-- Outputs: revoked table-wide update on viewpoints from authenticated; column-level grant on title, description, description_text, area, hidden; replaced insert policy "Users can create their own viewpoints".
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: removes all table-level update rights on viewpoints from signed-in users
revoke update on public.viewpoints from authenticated;
-- Block: re-grants update on five columns; the guard trigger still blocks non-admins from hidden
grant update (title, description, description_text, area, hidden) on public.viewpoints to authenticated;

-- Block: drops the old viewpoint insert policy so it can be recreated
drop policy if exists "Users can create their own viewpoints" on public.viewpoints;
-- Block: creates the insert policy that also requires media to sit in the caller's folder
create policy "Users can create their own viewpoints" on public.viewpoints for insert to authenticated
  -- Insert is allowed only when both conditions below hold
  with check (
    -- Row must be owned by the caller
    (select auth.uid()) = user_id
    -- Media path must start with the caller's uid folder
    and split_part(media_path, '/', 1) = (select auth.uid())::text
  );
