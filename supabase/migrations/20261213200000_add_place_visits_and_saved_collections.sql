-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213200000_add_place_visits_and_saved_collections.sql
-- Description: Creates viewpoint_visits, saved_collections (named per-user groups with unique case-insensitive names) and saved_collection_viewpoints, with RLS so each user manages only their own rows.
-- Inputs: auth.users, public.saved_viewpoints (composite foreign key for collection entries), auth.uid().
-- Outputs: tables viewpoint_visits, saved_collections and saved_collection_viewpoints; unique index saved_collections_user_title_idx; index saved_collection_viewpoints_user_idx; grants; RLS policies on all three tables.
-- Author: Audrey Facer
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: creates viewpoint_visits, one visit record per user per viewpoint, if missing
create table if not exists public.viewpoint_visits (
  -- User who visited; deleting the user removes their visits
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Id of the visited viewpoint, stored as text
  viewpoint_id text not null,
  -- Visit time, defaults to now
  visited_at timestamptz not null default now(),
  -- Composite primary key: one visit row per user and viewpoint
  primary key (user_id, viewpoint_id)
);

-- Block: turns on RLS for viewpoint_visits
alter table public.viewpoint_visits enable row level security;
-- Block: lets signed-in users read, add and remove their own visits
grant select, insert, delete on public.viewpoint_visits to authenticated;

-- Block: drops the old visit read policy so it can be recreated
drop policy if exists "Users can view their own viewpoint visits" on public.viewpoint_visits;
-- Block: creates the policy that lets users read only their own visits
create policy "Users can view their own viewpoint visits"
  -- Applies to select queries by signed-in users
  on public.viewpoint_visits for select to authenticated
  -- Row is visible only when user_id equals the caller's uid
  using ((select auth.uid()) = user_id);

-- Block: drops the old visit insert policy so it can be recreated
drop policy if exists "Users can mark their own viewpoint visits" on public.viewpoint_visits;
-- Block: creates the policy that lets users mark visits only for themselves
create policy "Users can mark their own viewpoint visits"
  -- Applies to inserts by signed-in users
  on public.viewpoint_visits for insert to authenticated
  -- New visit must have user_id equal to the caller's uid
  with check ((select auth.uid()) = user_id);

-- Block: drops the old visit delete policy so it can be recreated
drop policy if exists "Users can clear their own viewpoint visits" on public.viewpoint_visits;
-- Block: creates the policy that lets users clear only their own visits
create policy "Users can clear their own viewpoint visits"
  -- Applies to deletes by signed-in users
  on public.viewpoint_visits for delete to authenticated
  -- Delete is allowed only for rows whose user_id matches the caller's uid
  using ((select auth.uid()) = user_id);

-- Block: creates saved_collections, named groups of a user's saved viewpoints
create table if not exists public.saved_collections (
  -- Collection id, random UUID
  id uuid primary key default gen_random_uuid(),
  -- Owner; deleting the user removes their collections
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Collection name, 1 to 40 characters after trimming spaces
  title text not null check (char_length(btrim(title)) between 1 and 40),
  -- Creation timestamp, defaults to now
  created_at timestamptz not null default now(),
  -- Unique pair of id and owner, so child rows can reference both
  unique (id, user_id)
);

-- Block: enforces unique collection names per user, ignoring case and outer spaces
create unique index if not exists saved_collections_user_title_idx
  -- Index key: owner plus the lowercased, trimmed name
  on public.saved_collections (user_id, lower(btrim(title)));

-- Block: turns on RLS for saved_collections
alter table public.saved_collections enable row level security;
-- Block: lets signed-in users read, create, rename and delete their own collections
grant select, insert, update, delete on public.saved_collections to authenticated;

-- Block: drops the old collection read policy so it can be recreated
drop policy if exists "Users can view their own saved collections" on public.saved_collections;
-- Block: creates the policy that lets users read only their own collections
create policy "Users can view their own saved collections"
  -- Applies to select queries by signed-in users
  on public.saved_collections for select to authenticated
  -- Row is visible only to its owner
  using ((select auth.uid()) = user_id);

-- Block: drops the old collection insert policy so it can be recreated
drop policy if exists "Users can create their own saved collections" on public.saved_collections;
-- Block: creates the policy that lets users create collections only for themselves
create policy "Users can create their own saved collections"
  -- Applies to inserts by signed-in users
  on public.saved_collections for insert to authenticated
  -- New collection must be owned by the caller
  with check ((select auth.uid()) = user_id);

-- Block: drops the old collection rename policy so it can be recreated
drop policy if exists "Users can rename their own saved collections" on public.saved_collections;
-- Block: creates the policy that lets users rename only their own collections
create policy "Users can rename their own saved collections"
  -- Applies to updates by signed-in users
  on public.saved_collections for update to authenticated
  -- Only the caller's own collections can be targeted
  using ((select auth.uid()) = user_id)
  -- Renamed row must still be owned by the caller
  with check ((select auth.uid()) = user_id);

-- Block: drops the old collection delete policy so it can be recreated
drop policy if exists "Users can delete their own saved collections" on public.saved_collections;
-- Block: creates the policy that lets users delete only their own collections
create policy "Users can delete their own saved collections"
  -- Applies to deletes by signed-in users
  on public.saved_collections for delete to authenticated
  -- Only the caller's own collections can be deleted
  using ((select auth.uid()) = user_id);

-- Block: creates the join table of viewpoints placed inside a collection
create table if not exists public.saved_collection_viewpoints (
  -- Owner of the entry, copied from the collection
  user_id uuid not null,
  -- Collection the viewpoint belongs to
  collection_id uuid not null,
  -- Viewpoint placed in the collection, stored as text
  viewpoint_id text not null,
  -- Time the viewpoint was added to the collection, defaults to now
  created_at timestamptz not null default now(),
  -- A viewpoint appears at most once per collection
  primary key (collection_id, viewpoint_id),
  -- Ties the entry to a collection owned by the same user
  foreign key (collection_id, user_id)
    -- Deleting the collection removes its entries
    references public.saved_collections (id, user_id) on delete cascade,
  -- Ties the entry to a save the same user already has
  foreign key (user_id, viewpoint_id)
    -- Unsaving a viewpoint removes it from all of that user's collections
    references public.saved_viewpoints (user_id, viewpoint_id) on delete cascade
);

-- Block: index for listing a user's collection entries newest first
create index if not exists saved_collection_viewpoints_user_idx
  -- Indexes owner, collection and created_at in descending order
  on public.saved_collection_viewpoints (user_id, collection_id, created_at desc);

-- Block: turns on RLS for saved_collection_viewpoints
alter table public.saved_collection_viewpoints enable row level security;
-- Block: lets signed-in users read, add and remove their own collection entries
grant select, insert, delete on public.saved_collection_viewpoints to authenticated;

-- Block: drops the old entry read policy so it can be recreated
drop policy if exists "Users can view their own collection viewpoints" on public.saved_collection_viewpoints;
-- Block: creates the policy that lets users read only their own collection entries
create policy "Users can view their own collection viewpoints"
  -- Applies to select queries by signed-in users
  on public.saved_collection_viewpoints for select to authenticated
  -- Row is visible only to its owner
  using ((select auth.uid()) = user_id);

-- Block: drops the old entry insert policy so it can be recreated
drop policy if exists "Users can add their own collection viewpoints" on public.saved_collection_viewpoints;
-- Block: creates the policy that lets users add entries only for themselves
create policy "Users can add their own collection viewpoints"
  -- Applies to inserts by signed-in users
  on public.saved_collection_viewpoints for insert to authenticated
  -- New entry must have user_id equal to the caller's uid
  with check ((select auth.uid()) = user_id);

-- Block: drops the old entry delete policy so it can be recreated
drop policy if exists "Users can remove their own collection viewpoints" on public.saved_collection_viewpoints;
-- Block: creates the policy that lets users remove only their own collection entries
create policy "Users can remove their own collection viewpoints"
  -- Applies to deletes by signed-in users
  on public.saved_collection_viewpoints for delete to authenticated
  -- Delete is allowed only for rows whose user_id matches the caller's uid
  using ((select auth.uid()) = user_id);
