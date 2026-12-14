-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213000008_allow_owner_viewpoint_edits.sql
-- Description: Lets owners update their own viewpoints and adds a guard trigger that blocks non-admin API roles from changing hidden or id.
-- Inputs: public.viewpoints, public.is_admin(), auth.uid(), current_user.
-- Outputs: update policy "Users can update their own viewpoints" on viewpoints; function guard_viewpoint_update(); trigger guard_viewpoint_update before update on viewpoints.
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: drops the old owner update policy so it can be recreated
drop policy if exists "Users can update their own viewpoints" on public.viewpoints;
-- Block: creates the policy that lets owners update their own viewpoints
create policy "Users can update their own viewpoints" on public.viewpoints for update to authenticated
  -- Only rows owned by the caller can be targeted by the update
  using ((select auth.uid()) = user_id)
  -- Updated row must still belong to the caller
  with check ((select auth.uid()) = user_id);

-- Block: creates a trigger function that blocks non-admin API roles from changing hidden or id
create or replace function public.guard_viewpoint_update()
-- Function returns a trigger value
returns trigger
-- Written in PL/pgSQL
language plpgsql
-- Empty search path forces fully qualified names
set search_path = ''
-- Starts the function body
as $$
-- Starts the function statements
begin
  -- Applies only to API roles (anon, authenticated) that are not admins
  if current_user in ('anon', 'authenticated') and not public.is_admin()
    -- Raises when hidden or id changed, using null-safe comparisons
    and (new.hidden is distinct from old.hidden or new.id is distinct from old.id) then
    -- Rejects the update with insufficient-privilege error 42501
    raise exception 'Not allowed to change this viewpoint field' using errcode = '42501';
  -- Ends the guard check
  end if;
  -- Lets the update proceed otherwise
  return new;
-- Ends the function statements
end;
-- Closes the function body
$$;

-- Block: drops the old guard trigger so it can be recreated
drop trigger if exists guard_viewpoint_update on public.viewpoints;
-- Block: creates the trigger that runs the guard before every viewpoint update
create trigger guard_viewpoint_update
  -- Runs before each update on viewpoints
  before update on public.viewpoints
  -- Runs once per updated row
  for each row execute function public.guard_viewpoint_update();
