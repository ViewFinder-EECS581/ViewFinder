-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261212210000_add_viewpoint_reviews.sql
-- Description: Creates viewpoint_reviews, one rating and comment per user per viewpoint, with public read and owner-only insert and update through RLS.
-- Inputs: auth.users (user_id FK).
-- Outputs: table public.viewpoint_reviews with composite primary key; index viewpoint_reviews_viewpoint_created_at_idx; grants; RLS policies for select, insert and update.
-- Author: Lily Tran
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-12

-- Block: creates viewpoint_reviews, one review per user per viewpoint, if missing
create table if not exists public.viewpoint_reviews (
  -- Id of the reviewed viewpoint, stored as text
  viewpoint_id text not null,
  -- Reviewer; deleting the user removes their reviews
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Star rating, required, integer from 1 to 5
  rating smallint not null check (rating between 1 and 5),
  -- Review text, required, 1 to 1000 characters after trimming spaces
  comment text not null check (char_length(btrim(comment)) between 1 and 1000),
  -- Author display name shown with the review, 1 to 100 characters
  author_name text not null check (char_length(author_name) between 1 and 100),
  -- Creation timestamp, defaults to now
  created_at timestamptz not null default now(),
  -- Last update timestamp, defaults to now
  updated_at timestamptz not null default now(),
  -- Composite primary key: one review per viewpoint per user
  primary key (viewpoint_id, user_id)
);

-- Block: index for listing a viewpoint's reviews newest first
create index if not exists viewpoint_reviews_viewpoint_created_at_idx
  -- Indexes viewpoint_id and created_at in descending order
  on public.viewpoint_reviews (viewpoint_id, created_at desc);

-- Block: turns on RLS for viewpoint_reviews
alter table public.viewpoint_reviews enable row level security;
-- Block: grants read to anon and authenticated, and insert and update to authenticated
grant select on public.viewpoint_reviews to anon, authenticated;
-- Insert and update are allowed for signed-in users, limited by the policies below
grant insert, update on public.viewpoint_reviews to authenticated;

-- Block: drops the old public read policy so it can be recreated
drop policy if exists "Reviews are publicly readable" on public.viewpoint_reviews;
-- Block: creates the policy that lets everyone read all reviews
create policy "Reviews are publicly readable"
  -- Applies to select queries
  on public.viewpoint_reviews for select
  -- Every review row is visible
  using (true);

-- Block: drops the old insert policy so it can be recreated
drop policy if exists "Users can write their own reviews" on public.viewpoint_reviews;
-- Block: creates the policy that lets signed-in users insert only reviews under their own uid
create policy "Users can write their own reviews"
  -- Applies to inserts by signed-in users
  on public.viewpoint_reviews for insert to authenticated
  -- New review's user_id must equal the caller's uid
  with check ((select auth.uid()) = user_id);

-- Block: drops the old update policy so it can be recreated
drop policy if exists "Users can update their own reviews" on public.viewpoint_reviews;
-- Block: creates the policy that lets users edit only their own reviews
create policy "Users can update their own reviews"
  -- Applies to updates by signed-in users
  on public.viewpoint_reviews for update to authenticated
  -- Only rows the caller owns can be targeted by the update
  using ((select auth.uid()) = user_id)
  -- Updated row must still belong to the caller
  with check ((select auth.uid()) = user_id);
