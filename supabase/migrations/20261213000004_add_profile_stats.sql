-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213000004_add_profile_stats.sql
-- Description: Creates profile_stats(target), a stable function returning counts of a user's visible viewpoints, extra photos and saves, and grants execute to the API roles.
-- Inputs: public.viewpoints, public.viewpoint_images, public.saved_viewpoints.
-- Outputs: function public.profile_stats(uuid) returning viewpoint_count, photo_count and favorite_count (int); execute grant to anon and authenticated.
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: creates or replaces profile_stats, which returns counts for one user
create or replace function public.profile_stats(target uuid)
-- Returns three integer counts: viewpoints, photos and favorites
returns table (viewpoint_count int, photo_count int, favorite_count int)
-- PL/pgSQL body
language plpgsql
-- Result does not change within a single statement
stable
-- Runs as the owner so the counts can be read without row access
security definer
-- Empty search path forces fully qualified names
set search_path = ''
-- Starts the function body
as $$
-- Starts the function statements
begin
  -- Block: returns the query result as rows
  return query
  -- Named subquery of the target user's visible viewpoints
  with owned as (
    -- Gets ids of the target's viewpoints that are not hidden
    select v.id from public.viewpoints v where v.user_id = target and not v.hidden
  )
  -- Selects the three counts, one per returned column
  select
    -- First count: number of visible viewpoints as int
    (select count(*) from owned)::int,
    -- Photo count starts with the viewpoint count (covers)
    ((select count(*) from owned)
      -- Adds extra photos (position above 0) on the target's viewpoints
      + (select count(*) from public.viewpoint_images i join public.viewpoints v on v.id = i.viewpoint_id
         -- Only extra photos uploaded by the target on visible viewpoints
         where i.user_id = target and i.position > 0 and not v.hidden))::int,
    -- Favorite count: saves of the target's visible viewpoints as int
    (select count(*) from public.saved_viewpoints s join owned o on o.id::text = s.viewpoint_id)::int;
-- Ends the function statements
end;
-- Closes the function body
$$;

-- Block: lets anon and authenticated call profile_stats
grant execute on function public.profile_stats(uuid) to anon, authenticated;
