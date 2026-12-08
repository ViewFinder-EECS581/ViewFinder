create table if not exists public.categories (
  value text primary key,
  label text not null,
  group_key text not null check (group_key in ('water-bodies', 'terrain', 'lighting-astronomy'))
);

insert into public.categories (value, label, group_key) values
  ('river', 'River', 'water-bodies'),
  ('lake', 'Lake', 'water-bodies'),
  ('ocean', 'Ocean or sea', 'water-bodies'),
  ('waterfall', 'Waterfall', 'water-bodies'),
  ('wetland', 'Wetland', 'water-bodies'),
  ('mountain', 'Mountain', 'terrain'),
  ('hill', 'Hill', 'terrain'),
  ('forest', 'Forest', 'terrain'),
  ('prairie', 'Prairie', 'terrain'),
  ('cliff', 'Cliff or overlook', 'terrain'),
  ('canyon', 'Canyon', 'terrain'),
  ('sunrise', 'Sunrise & dawn', 'lighting-astronomy'),
  ('sunset', 'Sunset & golden hour', 'lighting-astronomy'),
  ('moonrise', 'Moonrise & moonset', 'lighting-astronomy'),
  ('dark-sky', 'Dark-sky viewing', 'lighting-astronomy'),
  ('seasonal-events', 'Seasonal astronomy', 'lighting-astronomy'),
  ('city-lights', 'City lights', 'lighting-astronomy')
on conflict (value) do update set label = excluded.label, group_key = excluded.group_key;

do $$
declare
  viewpoint_id_type text;
begin
  select data_type into viewpoint_id_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'viewpoints'
    and column_name = 'id';

  if viewpoint_id_type = 'uuid' then
    execute 'create table if not exists public.viewpoint_categories (
      viewpoint_id uuid not null references public.viewpoints (id) on delete cascade,
      category_value text not null references public.categories (value) on delete restrict,
      primary key (viewpoint_id, category_value)
    )';
  else
    execute 'create table if not exists public.viewpoint_categories (
      viewpoint_id text not null references public.viewpoints (id) on delete cascade,
      category_value text not null references public.categories (value) on delete restrict,
      primary key (viewpoint_id, category_value)
    )';
  end if;
end
$$;

alter table public.categories enable row level security;
alter table public.viewpoint_categories enable row level security;
grant select on public.categories, public.viewpoint_categories to anon, authenticated;
grant insert on public.viewpoint_categories to authenticated;
grant delete on public.viewpoints to authenticated;

drop policy if exists "Categories are publicly readable" on public.categories;
create policy "Categories are publicly readable" on public.categories for select using (true);
drop policy if exists "Viewpoint categories are publicly readable" on public.viewpoint_categories;
create policy "Viewpoint categories are publicly readable" on public.viewpoint_categories for select using (true);
drop policy if exists "Users can tag their own viewpoints" on public.viewpoint_categories;
create policy "Users can tag their own viewpoints" on public.viewpoint_categories for insert to authenticated
  with check (exists (select 1 from public.viewpoints where id = viewpoint_categories.viewpoint_id and user_id = (select auth.uid())));
drop policy if exists "Users can remove their own viewpoints" on public.viewpoints;
create policy "Users can remove their own viewpoints" on public.viewpoints for delete to authenticated
  using ((select auth.uid()) = user_id);
