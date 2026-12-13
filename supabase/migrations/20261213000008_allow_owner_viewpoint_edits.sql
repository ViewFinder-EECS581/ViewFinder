drop policy if exists "Users can update their own viewpoints" on public.viewpoints;
create policy "Users can update their own viewpoints" on public.viewpoints for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.guard_viewpoint_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') and not public.is_admin()
    and (new.hidden is distinct from old.hidden or new.id is distinct from old.id) then
    raise exception 'Not allowed to change this viewpoint field' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_viewpoint_update on public.viewpoints;
create trigger guard_viewpoint_update
  before update on public.viewpoints
  for each row execute function public.guard_viewpoint_update();
