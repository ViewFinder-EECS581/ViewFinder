-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261212200000_add_saved_viewpoints.sql
-- Description: Creates saved_viewpoints, a per-user bookmark table, with RLS so each user can view, save and remove only their own saves.
-- Inputs: auth.users (user_id FK).
-- Outputs: table public.saved_viewpoints with composite primary key; index saved_viewpoints_user_created_at_idx; grants to authenticated; three RLS policies (select, insert, delete).
-- Author: Lily Tran
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-12

-- Block: creates saved_viewpoints, one row per user and saved viewpoint, if missing
create table if not exists public.saved_viewpoints (
  -- User who saved the viewpoint; deleting the user removes their saves
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Id of the saved viewpoint, stored as text
  viewpoint_id text not null,
  -- Save timestamp, defaults to now
  created_at timestamptz not null default now(),
  -- Composite primary key: a user can save a given viewpoint only once
  primary key (user_id, viewpoint_id)
);

-- Block: index for listing a user's saves newest first
create index if not exists saved_viewpoints_user_created_at_idx
  -- Indexes user_id and created_at in descending order
  on public.saved_viewpoints (user_id, created_at desc);

-- Block: turns on RLS for saved_viewpoints
alter table public.saved_viewpoints enable row level security;
-- Block: lets signed-in users select, insert and delete; RLS limits rows
grant select, insert, delete on public.saved_viewpoints to authenticated;

-- Block: drops the old select policy so it can be recreated
drop policy if exists "Users can view their own saved viewpoints" on public.saved_viewpoints;
-- Block: creates the policy that lets users read only their own saves
create policy "Users can view their own saved viewpoints"
  -- Applies to select queries by signed-in users
  on public.saved_viewpoints for select to authenticated
  -- Row is visible only when user_id equals the caller's uid
  using ((select auth.uid()) = user_id);

-- Block: drops the old insert policy so it can be recreated
drop policy if exists "Users can save their own viewpoints" on public.saved_viewpoints;
-- Block: creates the policy that lets users save viewpoints only as themselves
create policy "Users can save their own viewpoints"
  -- Applies to inserts by signed-in users
  on public.saved_viewpoints for insert to authenticated
  -- New row must have user_id equal to the caller's uid
  with check ((select auth.uid()) = user_id);

-- Block: drops the old delete policy so it can be recreated
drop policy if exists "Users can remove their own saved viewpoints" on public.saved_viewpoints;
-- Block: creates the policy that lets users remove only their own saves
create policy "Users can remove their own saved viewpoints"
  -- Applies to deletes by signed-in users
  on public.saved_viewpoints for delete to authenticated
  -- Delete is allowed only when user_id equals the caller's uid
  using ((select auth.uid()) = user_id);
