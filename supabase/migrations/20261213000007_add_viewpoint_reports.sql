-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213000007_add_viewpoint_reports.sql
-- Description: Adds the admin check is_admin(), a hidden flag on viewpoints, a viewpoint_reports table, a trigger that hides a viewpoint at three reports, and RLS that hides hidden viewpoints from non-owners and non-admins.
-- Inputs: public.viewpoints, public.viewpoint_images, public.viewpoint_categories, public.viewpoint_reviews, auth.users, auth.jwt().
-- Outputs: function public.is_admin(); column viewpoints.hidden; table viewpoint_reports; function hide_reported_viewpoint() and trigger hide_reported_viewpoint; rebuilt policies on viewpoints, viewpoint_images, viewpoint_categories and viewpoint_reviews; new policies on viewpoint_reports; grants.
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: creates is_admin, which is true when the JWT app role is admin
create or replace function public.is_admin()
-- Returns a boolean
returns boolean
-- Plain SQL body
language sql
-- Result is stable within a single statement
stable
-- Empty search path forces fully qualified names
set search_path = ''
-- Starts the function body
as $$
  -- Reads the role from JWT app_metadata; false when it is missing
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
-- Ends the function body
$$;

-- Block: lets anon and authenticated call is_admin
grant execute on function public.is_admin() to anon, authenticated;

-- Block: adds the hidden flag to viewpoints, default false
alter table public.viewpoints add column if not exists hidden boolean not null default false;

-- Block: creates viewpoint_reports with an id type matching viewpoints.id
do $$
-- Declares a variable for the viewpoint id type
declare
  -- Holds the type name of the viewpoint id
  viewpoint_id_type text;
-- Starts the migration body
begin
  -- Reads the formatted type of viewpoints.id from the catalog
  select format_type(atttypid, atttypmod) into viewpoint_id_type
  -- Source catalog of table columns
  from pg_attribute
  -- Targets the id column of public.viewpoints
  where attrelid = 'public.viewpoints'::regclass and attname = 'id';

  -- Block: creates viewpoint_reports, one report per user per viewpoint, using the matched id type
  execute format('create table if not exists public.viewpoint_reports (
    viewpoint_id %s not null references public.viewpoints (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    reason text not null check (char_length(btrim(reason)) between 1 and 500),
    created_at timestamptz not null default now(),
    primary key (viewpoint_id, user_id)
  )', viewpoint_id_type);
-- Ends the PL/pgSQL body
end
-- Closes the dollar-quoted block
$$;

-- Block: turns on RLS for viewpoint_reports
alter table public.viewpoint_reports enable row level security;
-- Block: lets signed-in users select, insert and delete reports; RLS limits rows
grant select, insert, delete on public.viewpoint_reports to authenticated;
-- Block: grants update on all viewpoint columns; later migrations narrow this grant
grant update on public.viewpoints to authenticated;

-- Block: drops the old report insert policy so it can be recreated
drop policy if exists "Users can report other viewpoints" on public.viewpoint_reports;
-- Block: creates the policy that lets signed-in users report viewpoints
create policy "Users can report other viewpoints" on public.viewpoint_reports for insert to authenticated
  -- Insert is allowed only when both conditions below hold
  with check (
    -- Report must be recorded under the caller's uid
    user_id = (select auth.uid())
    -- Caller cannot report a viewpoint they own
    and not exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_reports.viewpoint_id and viewpoints.user_id = (select auth.uid()))
  );

-- Block: drops the old report read policy so it can be recreated
drop policy if exists "Users can read their own reports" on public.viewpoint_reports;
-- Block: creates the policy that lets users read their own reports and admins read all
create policy "Users can read their own reports" on public.viewpoint_reports for select to authenticated
  -- Visible to the reporter or to an admin
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Block: drops the old admin delete policy so it can be recreated
drop policy if exists "Admins can remove reports" on public.viewpoint_reports;
-- Block: creates the policy that lets admins remove reports
create policy "Admins can remove reports" on public.viewpoint_reports for delete to authenticated
  -- Only admins may delete reports
  using ((select public.is_admin()));

-- Block: creates the trigger function that hides a viewpoint once it has three reports
create or replace function public.hide_reported_viewpoint()
-- Function returns a trigger value
returns trigger
-- Written in PL/pgSQL
language plpgsql
-- Runs with the owner's rights so it can update hidden
security definer
-- Empty search path forces fully qualified names
set search_path = ''
-- Starts the function body
as $$
-- Starts the function statements
begin
  -- Counts the reports for this viewpoint and checks for three or more
  if (select count(*) from public.viewpoint_reports where viewpoint_id = new.viewpoint_id) >= 3 then
    -- Hides the viewpoint if it is not already hidden
    update public.viewpoints set hidden = true where id = new.viewpoint_id and not hidden;
  -- Ends the threshold check
  end if;
  -- Returns null; an AFTER trigger ignores the return value
  return null;
-- Ends the function statements
end;
-- Closes the function body
$$;

-- Block: drops the old trigger so it can be recreated
drop trigger if exists hide_reported_viewpoint on public.viewpoint_reports;
-- Block: creates the trigger that runs the hide check after each new report
create trigger hide_reported_viewpoint
  -- Runs after an insert into viewpoint_reports
  after insert on public.viewpoint_reports
  -- Runs once per inserted report
  for each row execute function public.hide_reported_viewpoint();

-- Block: drops the old viewpoint read policy so it can be recreated
drop policy if exists "Anyone can view viewpoints" on public.viewpoints;
-- Block: creates the policy that lets everyone read viewpoints that are not hidden
create policy "Anyone can view viewpoints" on public.viewpoints for select
  -- Visible when not hidden, or to the owner, or to an admin
  using (not hidden or (select auth.uid()) = user_id or (select public.is_admin()));

-- Block: drops the old moderation policy so it can be recreated
drop policy if exists "Admins can moderate viewpoints" on public.viewpoints;
-- Block: creates the policy that lets admins update any viewpoint
create policy "Admins can moderate viewpoints" on public.viewpoints for update to authenticated
  -- Admin check on the rows that can be updated
  using ((select public.is_admin()))
  -- Updated row must also pass the admin check
  with check ((select public.is_admin()));

-- Block: drops the old admin delete policy so it can be recreated
drop policy if exists "Admins can remove viewpoints" on public.viewpoints;
-- Block: creates the policy that lets admins delete viewpoints
create policy "Admins can remove viewpoints" on public.viewpoints for delete to authenticated
  -- Only admins may delete viewpoints
  using ((select public.is_admin()));

-- Block: drops the old image read policy so it can be recreated
drop policy if exists "Viewpoint images are publicly readable" on public.viewpoint_images;
-- Block: hides images of hidden viewpoints from non-owners and non-admins
create policy "Viewpoint images are publicly readable" on public.viewpoint_images for select
  -- Images are visible unless their viewpoint is hidden for this caller
  using (not exists (select 1 from public.viewpoints v where v.id = viewpoint_images.viewpoint_id and v.hidden and v.user_id is distinct from (select auth.uid()) and not (select public.is_admin())));

-- Block: drops the old tag read policy so it can be recreated
drop policy if exists "Viewpoint categories are publicly readable" on public.viewpoint_categories;
-- Block: hides category tags of hidden viewpoints from non-owners and non-admins
create policy "Viewpoint categories are publicly readable" on public.viewpoint_categories for select
  -- Tags are visible unless their viewpoint is hidden for this caller
  using (not exists (select 1 from public.viewpoints v where v.id = viewpoint_categories.viewpoint_id and v.hidden and v.user_id is distinct from (select auth.uid()) and not (select public.is_admin())));

-- Block: drops the old review read policy so it can be recreated
drop policy if exists "Reviews are publicly readable" on public.viewpoint_reviews;
-- Block: hides reviews of hidden viewpoints from non-owners and non-admins
create policy "Reviews are publicly readable" on public.viewpoint_reviews for select
  -- Reviews are visible unless their viewpoint is hidden for this caller
  using (not exists (select 1 from public.viewpoints v where v.id::text = viewpoint_reviews.viewpoint_id and v.hidden and v.user_id is distinct from (select auth.uid()) and not (select public.is_admin())));

-- Block: drops the old image insert policy so it can be recreated
drop policy if exists "Signed-in users can add viewpoint photos" on public.viewpoint_images;
-- Block: rebuilds the photo insert policy so it also requires a visible viewpoint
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
    -- The viewpoint must exist and must not be hidden
    and exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_images.viewpoint_id and not viewpoints.hidden)
    -- Position 0 (cover) requires the caller to own the viewpoint
    and (position > 0 or exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_images.viewpoint_id and viewpoints.user_id = (select auth.uid())))
  );
