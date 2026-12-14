-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213000005_add_viewpoint_rating_summary.sql
-- Description: Creates the view viewpoint_rating_summary with the average rating and review count per viewpoint, runs with caller rights so review RLS applies, and grants read access.
-- Inputs: public.viewpoint_reviews.
-- Outputs: view public.viewpoint_rating_summary (viewpoint_id, average_rating, review_count); select grant to anon and authenticated.
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: creates or replaces a view of average rating and review count per viewpoint
create or replace view public.viewpoint_rating_summary
-- View runs with the caller's rights so the reviews RLS applies
with (security_invoker = true)
-- Starts the view query
as
-- Columns exposed by the view
select
  -- Viewpoint being summarized
  viewpoint_id,
  -- Average rating rounded to one decimal place
  round(avg(rating), 1) as average_rating,
  -- Number of reviews as an integer
  count(*)::int as review_count
-- Source table of reviews
from public.viewpoint_reviews
-- One summary row per viewpoint
group by viewpoint_id;

-- Block: lets anon and authenticated read the summary view
grant select on public.viewpoint_rating_summary to anon, authenticated;
