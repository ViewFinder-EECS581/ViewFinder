-- Program: EECS 581 Project - ViewFinder
-- File: supabase/migrations/20261213000010_revoke_trigger_function_execute.sql
-- Description: Removes execute permission on the two trigger functions from public, anon and authenticated, so they run only as triggers and cannot be called directly.
-- Inputs: public.create_profile_for_new_user() and public.hide_reported_viewpoint().
-- Outputs: revoked execute privileges on those two functions; no new objects.
-- Author: Aiman Boullaouz
-- Collaborators: None
-- Other sources: Claude Code (AI assistant), Supabase and PostgreSQL documentation
-- Creation date: 2026-12-13

-- Block: removes direct call rights on the profile creation trigger function
revoke execute on function public.create_profile_for_new_user() from public, anon, authenticated;
-- Block: removes direct call rights on the report hiding trigger function
revoke execute on function public.hide_reported_viewpoint() from public, anon, authenticated;
