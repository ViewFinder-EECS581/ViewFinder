-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261207210000_add_viewpoint_categories.sql
-- Description: Creates the categories lookup table with 16 seeded categories in three groups, and the viewpoint_categories join table linking viewpoints to categories, with RLS policies and a viewpoint delete grant.
-- Inputs: public.viewpoints (its id column type decides the join column type), auth.users through viewpoints.
-- Outputs: tables public.categories and public.viewpoint_categories; seeded category rows; RLS policies on both tables; grant delete on viewpoints to authenticated; policy to delete viewpoints.
-- Author: Lily Tran
-- Collaborators: Heidi Schieb
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-07

-- Block: creates the categories lookup table of allowed category values
create table if not exists public.categories (
  -- Primary key: the category value, such as 'river'
  value text primary key,
  -- Human-readable label shown in the UI
  label text not null,
  -- Group key, limited to three allowed groups
  group_key text not null check (group_key in ('water-bodies', 'terrain', 'lighting-astronomy'))
);

-- Block: seeds the initial category rows
insert into public.categories (value, label, group_key) values
  -- Seeds River in the water-bodies group
  ('river', 'River', 'water-bodies'),
  -- Seeds Lake in the water-bodies group
  ('lake', 'Lake', 'water-bodies'),
  -- Seeds Waterfall in the water-bodies group
  ('waterfall', 'Waterfall', 'water-bodies'),
  -- Seeds Wetland in the water-bodies group
  ('wetland', 'Wetland', 'water-bodies'),
  -- Seeds Mountain in the terrain group
  ('mountain', 'Mountain', 'terrain'),
  -- Seeds Hill in the terrain group
  ('hill', 'Hill', 'terrain'),
  -- Seeds Forest in the terrain group
  ('forest', 'Forest', 'terrain'),
  -- Seeds Prairie in the terrain group
  ('prairie', 'Prairie', 'terrain'),
  -- Seeds Cliff or overlook in the terrain group
  ('cliff', 'Cliff or overlook', 'terrain'),
  -- Seeds Canyon in the terrain group
  ('canyon', 'Canyon', 'terrain'),
  -- Seeds Sunrise and dawn in the lighting-astronomy group
  ('sunrise', 'Sunrise & dawn', 'lighting-astronomy'),
  -- Seeds Sunset and golden hour in the lighting-astronomy group
  ('sunset', 'Sunset & golden hour', 'lighting-astronomy'),
  -- Seeds Moonrise and moonset in the lighting-astronomy group
  ('moonrise', 'Moonrise & moonset', 'lighting-astronomy'),
  -- Seeds Dark-sky viewing in the lighting-astronomy group
  ('dark-sky', 'Dark-sky viewing', 'lighting-astronomy'),
  -- Seeds Seasonal astronomy in the lighting-astronomy group
  ('seasonal-events', 'Seasonal astronomy', 'lighting-astronomy'),
  -- Seeds City lights in the lighting-astronomy group
  ('city-lights', 'City lights', 'lighting-astronomy')
-- Re-running updates the label and group of existing categories instead of failing
on conflict (value) do update set label = excluded.label, group_key = excluded.group_key;

-- Block: creates viewpoint_categories with a key type that matches viewpoints.id
do $$
-- Declares a variable for the viewpoints id type
declare
  -- Holds the data type name of viewpoints.id
  viewpoint_id_type text;
-- Starts the migration body
begin
  -- Reads the data type of viewpoints.id from the catalog
  select data_type into viewpoint_id_type
  -- Source catalog of column metadata
  from information_schema.columns
  -- Limits the lookup to the public schema
  where table_schema = 'public'
    -- Limits the lookup to the viewpoints table
    and table_name = 'viewpoints'
    -- Limits the lookup to the id column
    and column_name = 'id';

  -- Chooses the uuid version of the join table when viewpoints.id is uuid
  if viewpoint_id_type = 'uuid' then
    -- Creates the join table with a uuid viewpoint id, referencing viewpoints and categories
    execute 'create table if not exists public.viewpoint_categories (
      viewpoint_id uuid not null references public.viewpoints (id) on delete cascade,
      category_value text not null references public.categories (value) on delete restrict,
      primary key (viewpoint_id, category_value)
    )';
  -- Otherwise the join table uses a text viewpoint id
  else
    -- Creates the join table with a text viewpoint id to match a text id column
    execute 'create table if not exists public.viewpoint_categories (
      viewpoint_id text not null references public.viewpoints (id) on delete cascade,
      category_value text not null references public.categories (value) on delete restrict,
      primary key (viewpoint_id, category_value)
    )';
  -- Closes the id type check
  end if;
-- Ends the PL/pgSQL body
end
-- Closes the dollar-quoted block
$$;

-- Block: turns on RLS for both new tables
alter table public.categories enable row level security;
-- Turns on RLS for viewpoint_categories
alter table public.viewpoint_categories enable row level security;
-- Block: grants read access to categories and viewpoint_categories for the API roles
grant select on public.categories, public.viewpoint_categories to anon, authenticated;
-- Block: lets signed-in users insert category tags; the policy below limits rows
grant insert on public.viewpoint_categories to authenticated;
-- Block: lets signed-in users delete viewpoints; the owner-only policy below limits rows
grant delete on public.viewpoints to authenticated;

-- Block: drops the old categories read policy so it can be recreated
drop policy if exists "Categories are publicly readable" on public.categories;
-- Block: creates the policy that lets everyone read categories
create policy "Categories are publicly readable" on public.categories for select using (true);
-- Block: drops the old tag read policy so it can be recreated
drop policy if exists "Viewpoint categories are publicly readable" on public.viewpoint_categories;
-- Block: creates the policy that lets everyone read viewpoint category tags
create policy "Viewpoint categories are publicly readable" on public.viewpoint_categories for select using (true);
-- Block: drops the old tag insert policy so it can be recreated
drop policy if exists "Users can tag their own viewpoints" on public.viewpoint_categories;
-- Block: creates the policy that lets a signed-in user tag only viewpoints they own
create policy "Users can tag their own viewpoints" on public.viewpoint_categories for insert to authenticated
  -- Requires the viewpoint to exist and belong to the caller
  with check (exists (select 1 from public.viewpoints where id = viewpoint_categories.viewpoint_id and user_id = (select auth.uid())));
-- Block: drops the old viewpoint delete policy so it can be recreated
drop policy if exists "Users can remove their own viewpoints" on public.viewpoints;
-- Block: creates the policy that lets users delete viewpoints they own
create policy "Users can remove their own viewpoints" on public.viewpoints for delete to authenticated
  -- Only the owner's uid matches
  using ((select auth.uid()) = user_id);
