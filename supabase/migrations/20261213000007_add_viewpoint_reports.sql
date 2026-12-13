create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
$$;

grant execute on function public.is_admin() to anon, authenticated;

alter table public.viewpoints add column if not exists hidden boolean not null default false;

do $$
declare
  viewpoint_id_type text;
begin
  select format_type(atttypid, atttypmod) into viewpoint_id_type
  from pg_attribute
  where attrelid = 'public.viewpoints'::regclass and attname = 'id';

  execute format('create table if not exists public.viewpoint_reports (
    viewpoint_id %s not null references public.viewpoints (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    reason text not null check (char_length(btrim(reason)) between 1 and 500),
    created_at timestamptz not null default now(),
    primary key (viewpoint_id, user_id)
  )', viewpoint_id_type);
end
$$;

alter table public.viewpoint_reports enable row level security;
grant select, insert, delete on public.viewpoint_reports to authenticated;
grant update on public.viewpoints to authenticated;

drop policy if exists "Users can report other viewpoints" on public.viewpoint_reports;
create policy "Users can report other viewpoints" on public.viewpoint_reports for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and not exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_reports.viewpoint_id and viewpoints.user_id = (select auth.uid()))
  );

drop policy if exists "Users can read their own reports" on public.viewpoint_reports;
create policy "Users can read their own reports" on public.viewpoint_reports for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "Admins can remove reports" on public.viewpoint_reports;
create policy "Admins can remove reports" on public.viewpoint_reports for delete to authenticated
  using ((select public.is_admin()));

create or replace function public.hide_reported_viewpoint()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.viewpoint_reports where viewpoint_id = new.viewpoint_id) >= 3 then
    update public.viewpoints set hidden = true where id = new.viewpoint_id and not hidden;
  end if;
  return null;
end;
$$;

drop trigger if exists hide_reported_viewpoint on public.viewpoint_reports;
create trigger hide_reported_viewpoint
  after insert on public.viewpoint_reports
  for each row execute function public.hide_reported_viewpoint();

drop policy if exists "Anyone can view viewpoints" on public.viewpoints;
create policy "Anyone can view viewpoints" on public.viewpoints for select
  using (not hidden or (select auth.uid()) = user_id or (select public.is_admin()));

drop policy if exists "Admins can moderate viewpoints" on public.viewpoints;
create policy "Admins can moderate viewpoints" on public.viewpoints for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "Admins can remove viewpoints" on public.viewpoints;
create policy "Admins can remove viewpoints" on public.viewpoints for delete to authenticated
  using ((select public.is_admin()));

drop policy if exists "Viewpoint images are publicly readable" on public.viewpoint_images;
create policy "Viewpoint images are publicly readable" on public.viewpoint_images for select
  using (not exists (select 1 from public.viewpoints v where v.id = viewpoint_images.viewpoint_id and v.hidden and v.user_id is distinct from (select auth.uid()) and not (select public.is_admin())));

drop policy if exists "Viewpoint categories are publicly readable" on public.viewpoint_categories;
create policy "Viewpoint categories are publicly readable" on public.viewpoint_categories for select
  using (not exists (select 1 from public.viewpoints v where v.id = viewpoint_categories.viewpoint_id and v.hidden and v.user_id is distinct from (select auth.uid()) and not (select public.is_admin())));

drop policy if exists "Reviews are publicly readable" on public.viewpoint_reviews;
create policy "Reviews are publicly readable" on public.viewpoint_reviews for select
  using (not exists (select 1 from public.viewpoints v where v.id::text = viewpoint_reviews.viewpoint_id and v.hidden and v.user_id is distinct from (select auth.uid()) and not (select public.is_admin())));

drop policy if exists "Signed-in users can add viewpoint photos" on public.viewpoint_images;
create policy "Signed-in users can add viewpoint photos" on public.viewpoint_images for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and position >= 0 and position <= 9
    and split_part(media_path, '/', 1) = (select auth.uid())::text
    and image_url like ('%/storage/v1/object/public/viewpoints/' || media_path)
    and exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_images.viewpoint_id and not viewpoints.hidden)
    and (position > 0 or exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_images.viewpoint_id and viewpoints.user_id = (select auth.uid())))
  );
