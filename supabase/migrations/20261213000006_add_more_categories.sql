-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213000006_add_more_categories.sql
-- Description: Adds seven more categories to the categories table; existing values (cliff, sunset) are updated with their label and group instead of duplicated.
-- Inputs: public.categories (created by the 20261207210000 migration).
-- Outputs: upserted rows in public.categories; no schema change.
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: adds the seven new category rows, updating existing values
insert into public.categories (value, label, group_key) values
  -- Adds Pond in the water-bodies group
  ('pond', 'Pond', 'water-bodies'),
  -- Adds Cliff in the terrain group; existing row's label and group are updated
  ('cliff', 'Cliff', 'terrain'),
  -- Adds Valley in the terrain group
  ('valley', 'Valley', 'terrain'),
  -- Adds Overlook in the terrain group
  ('overlook', 'Overlook', 'terrain'),
  -- Adds Sunset in the lighting-astronomy group; existing row's label and group are updated
  ('sunset', 'Sunset', 'lighting-astronomy'),
  -- Adds Golden hour in the lighting-astronomy group
  ('golden-hour', 'Golden hour', 'lighting-astronomy'),
  -- Adds Stargazing in the lighting-astronomy group
  ('stargazing', 'Stargazing', 'lighting-astronomy')
-- Re-running updates the label and group of existing values instead of failing
on conflict (value) do update set label = excluded.label, group_key = excluded.group_key;
