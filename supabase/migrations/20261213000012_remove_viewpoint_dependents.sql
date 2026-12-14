-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213000012_remove_viewpoint_dependents.sql
-- Description: Adds an after-delete trigger that removes reviews and saves of a deleted viewpoint, and deletes leftover test reviews whose viewpoint no longer exists.
-- Inputs: public.viewpoints, public.viewpoint_reviews, public.saved_viewpoints.
-- Outputs: function remove_viewpoint_dependents() with execute revoked from public, anon and authenticated; trigger remove_viewpoint_dependents on viewpoints; rows deleted from viewpoint_reviews.
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: creates the trigger function that removes a deleted viewpoint's reviews and saves
create or replace function public.remove_viewpoint_dependents()
-- Returns a trigger value
returns trigger
-- Written in PL/pgSQL
language plpgsql
-- Runs with the owner's rights so the cleanup ignores RLS
security definer
-- Empty search path forces fully qualified names
set search_path = ''
-- Starts the function body
as $$
-- Starts the function statements
begin
  -- Deletes reviews of the deleted viewpoint
  delete from public.viewpoint_reviews where viewpoint_id = old.id::text;
  -- Deletes saves of the deleted viewpoint
  delete from public.saved_viewpoints where viewpoint_id = old.id::text;
  -- Returns the old row; an AFTER trigger ignores it
  return old;
-- Ends the function statements
end;
-- Closes the function body
$$;

-- Block: removes direct call rights on the cleanup function
revoke execute on function public.remove_viewpoint_dependents() from public, anon, authenticated;

-- Block: drops the old trigger so it can be recreated
drop trigger if exists remove_viewpoint_dependents on public.viewpoints;
-- Block: creates the trigger that runs the cleanup after each viewpoint delete
create trigger remove_viewpoint_dependents
  -- Runs after a viewpoint row is deleted
  after delete on public.viewpoints
  -- Runs once per deleted row
  for each row execute function public.remove_viewpoint_dependents();

-- Block: deletes leftover test reviews whose viewpoint no longer exists
delete from public.viewpoint_reviews r
  -- Targets reviews whose viewpoint row is gone
  where not exists (select 1 from public.viewpoints v where v.id::text = r.viewpoint_id)
    -- Limits the cleanup to reviews with the test comment text
    and r.comment = 'E2E review comment';
