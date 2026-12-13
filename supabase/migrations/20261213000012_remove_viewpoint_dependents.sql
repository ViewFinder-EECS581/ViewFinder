create or replace function public.remove_viewpoint_dependents()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.viewpoint_reviews where viewpoint_id = old.id::text;
  delete from public.saved_viewpoints where viewpoint_id = old.id::text;
  return old;
end;
$$;

revoke execute on function public.remove_viewpoint_dependents() from public, anon, authenticated;

drop trigger if exists remove_viewpoint_dependents on public.viewpoints;
create trigger remove_viewpoint_dependents
  after delete on public.viewpoints
  for each row execute function public.remove_viewpoint_dependents();

delete from public.viewpoint_reviews r
  where not exists (select 1 from public.viewpoints v where v.id::text = r.viewpoint_id)
    and r.comment = 'E2E review comment';
