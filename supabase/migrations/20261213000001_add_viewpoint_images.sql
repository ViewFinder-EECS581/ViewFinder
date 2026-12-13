do $$
declare
  viewpoint_id_type text;
begin
  select format_type(atttypid, atttypmod) into viewpoint_id_type
  from pg_attribute
  where attrelid = 'public.viewpoints'::regclass and attname = 'id';

  execute format('create table if not exists public.viewpoint_images (
    id uuid primary key default gen_random_uuid(),
    viewpoint_id %s not null references public.viewpoints (id) on delete cascade,
    image_url text not null,
    media_path text not null,
    photo_name text not null,
    position smallint not null check (position >= 0 and position <= 9),
    created_at timestamptz not null default now(),
    unique (viewpoint_id, position)
  )', viewpoint_id_type);
end
$$;

alter table public.viewpoint_images enable row level security;
grant select on public.viewpoint_images to anon, authenticated;
grant insert on public.viewpoint_images to authenticated;
grant delete on public.viewpoint_categories to authenticated;

drop policy if exists "Viewpoint images are publicly readable" on public.viewpoint_images;
create policy "Viewpoint images are publicly readable" on public.viewpoint_images for select using (true);

drop policy if exists "Signed-in users can add viewpoint photos" on public.viewpoint_images;
create policy "Signed-in users can add viewpoint photos" on public.viewpoint_images for insert to authenticated
  with check (
    position >= 0 and position <= 9
    and split_part(media_path, '/', 1) = (select auth.uid())::text
    and image_url like ('%/storage/v1/object/public/viewpoints/' || media_path)
    and (position > 0 or exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_images.viewpoint_id and viewpoints.user_id = (select auth.uid())))
  );

drop policy if exists "Users can untag their own viewpoints" on public.viewpoint_categories;
create policy "Users can untag their own viewpoints" on public.viewpoint_categories for delete to authenticated
  using (exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_categories.viewpoint_id and viewpoints.user_id = (select auth.uid())));

drop policy if exists "Users can read their own viewpoint media" on storage.objects;
create policy "Users can read their own viewpoint media" on storage.objects for select to authenticated
  using (bucket_id = 'viewpoints' and (storage.foldername(name))[1] = (select auth.uid())::text);
