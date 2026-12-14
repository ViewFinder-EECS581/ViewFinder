-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213000003_add_profiles.sql
-- Description: Creates the profiles table with public read and owner-only update, a trigger function and trigger that create a profile for each new auth user, and backfills profiles for existing users.
-- Inputs: auth.users (id FK, trigger source, raw_user_meta_data), auth.uid().
-- Outputs: table public.profiles; RLS policies "Profiles are publicly readable" and "Users can update their own profile"; function public.create_profile_for_new_user(); trigger create_profile_for_new_user on auth.users; inserted rows for existing users.
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: creates the profiles table, one public row per user account, if missing
create table if not exists public.profiles (
  -- Id that references auth.users; deleting the user removes the profile
  id uuid primary key references auth.users (id) on delete cascade,
  -- Display name, required, 1 to 100 characters
  display_name text not null check (char_length(display_name) between 1 and 100),
  -- Optional https avatar URL up to 500 characters
  avatar_url text check (avatar_url ~ '^https://' and char_length(avatar_url) <= 500),
  -- Optional bio text up to 500 characters
  bio text check (char_length(bio) <= 500),
  -- Creation timestamp, defaults to now
  created_at timestamptz not null default now(),
  -- Last update timestamp, defaults to now
  updated_at timestamptz not null default now()
);

-- Block: turns on RLS for profiles
alter table public.profiles enable row level security;
-- Block: grants read to anon and authenticated, and update to authenticated
grant select on public.profiles to anon, authenticated;
-- Update is allowed for signed-in users, limited by the policy below
grant update on public.profiles to authenticated;

-- Block: drops the old public read policy so it can be recreated
drop policy if exists "Profiles are publicly readable" on public.profiles;
-- Block: creates the policy that lets everyone read every profile
create policy "Profiles are publicly readable" on public.profiles for select using (true);

-- Block: drops the old update policy so it can be recreated
drop policy if exists "Users can update their own profile" on public.profiles;
-- Block: creates the policy that lets users update only their own profile
create policy "Users can update their own profile" on public.profiles for update to authenticated
  -- Only the row whose id equals the caller's uid can be updated
  using ((select auth.uid()) = id)
  -- Updated row must keep the caller's uid as its id
  with check ((select auth.uid()) = id);

-- Block: creates a trigger function that inserts a profile for each new auth user
create or replace function public.create_profile_for_new_user()
-- Function returns a trigger value
returns trigger
-- Written in PL/pgSQL
language plpgsql
-- Runs with the owner's rights so it can write to profiles
security definer
-- Empty search path forces fully qualified names
set search_path = ''
-- Starts the function body
as $$
-- Starts the function statements
begin
  -- Block: inserts the new user's profile row
  insert into public.profiles (id, display_name)
  -- Values for the new profile row
  values (
    -- Id of the newly created auth user
    new.id,
    -- Uses the first non-empty value of the expression below
    coalesce(
      -- Takes display_name from signup metadata, trimmed and cut to 100 chars; blank becomes null
      nullif(left(btrim(new.raw_user_meta_data ->> 'display_name'), 100), ''),
      -- Fallback display name when none was supplied
      'Explorer'
    )
  )
  -- Does nothing if a profile for this id already exists
  on conflict (id) do nothing;
  -- Returns the new row so the triggering insert proceeds
  return new;
-- Ends the function statements
end;
-- Closes the function body
$$;

-- Block: drops the old trigger so it can be recreated
drop trigger if exists create_profile_for_new_user on auth.users;
-- Block: creates the trigger that runs the profile function after each new auth user
create trigger create_profile_for_new_user
  -- Runs after an insert into auth.users
  after insert on auth.users
  -- Runs once per inserted user
  for each row execute function public.create_profile_for_new_user();

-- Block: backfills profiles for existing users who do not have one yet
insert into public.profiles (id, display_name)
-- Selects the existing users' ids and display names
select
  -- User id for each existing account
  id,
  -- Uses the first non-empty display name
  coalesce(
    -- Same display name rule as the trigger function
    nullif(left(btrim(raw_user_meta_data ->> 'display_name'), 100), ''),
    -- Fallback display name when none was supplied
    'Explorer'
  )
-- Reads existing accounts from auth.users
from auth.users
-- Skips users who already have a profile
on conflict (id) do nothing;
