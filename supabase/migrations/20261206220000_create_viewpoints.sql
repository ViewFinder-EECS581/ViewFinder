create table if not exists public.viewpoints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  area text not null default 'Uploaded viewpoint',
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  description jsonb not null,
  description_text text not null check (char_length(description_text) between 1 and 2000),
  image_url text not null,
  media_path text not null,
  photo_name text not null,
  creator text,
  captured_at text,
  created_at timestamptz not null default now()
);

alter table public.viewpoints
  add column if not exists title text,
  add column if not exists description_text text,
  add column if not exists image_url text,
  add column if not exists media_path text,
  add column if not exists creator text,
  add column if not exists captured_at text;

do $$
declare
  viewpoint_id_type text;
begin
  select data_type into viewpoint_id_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'viewpoints'
    and column_name = 'id';

  if viewpoint_id_type in ('text', 'character varying') then
    execute 'alter table public.viewpoints alter column id set default gen_random_uuid()::text';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'viewpoints' and column_name = 'name'
  ) then
    execute 'update public.viewpoints set title = coalesce(title, name) where title is null';
    execute 'alter table public.viewpoints alter column name drop not null';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'viewpoints' and column_name = 'note'
  ) then
    execute 'update public.viewpoints set description_text = coalesce(description_text, note) where description_text is null';
    execute 'alter table public.viewpoints alter column note drop not null';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'viewpoints' and column_name = 'photo_path'
  ) then
    execute 'update public.viewpoints set media_path = coalesce(media_path, photo_path) where media_path is null';
    execute 'update public.viewpoints set image_url = coalesce(image_url, photo_path) where image_url is null and photo_path like ''http%''';
    execute 'alter table public.viewpoints alter column photo_path drop not null';
  end if;
end
$$;

create index if not exists viewpoints_created_at_idx
  on public.viewpoints (created_at desc);

alter table public.viewpoints enable row level security;

grant select on public.viewpoints to anon, authenticated;
grant insert on public.viewpoints to authenticated;

drop policy if exists "Viewpoints are publicly readable" on public.viewpoints;
drop policy if exists "Anyone can view viewpoints" on public.viewpoints;
create policy "Anyone can view viewpoints"
  on public.viewpoints for select
  using (true);

drop policy if exists "Users can create their own viewpoints" on public.viewpoints;
create policy "Users can create their own viewpoints"
  on public.viewpoints for insert to authenticated
  with check ((select auth.uid()) = user_id);

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'viewpoints',
  'viewpoints',
  true,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can upload their own viewpoint media" on storage.objects;
create policy "Users can upload their own viewpoint media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'viewpoints'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can remove their own viewpoint media" on storage.objects;
create policy "Users can remove their own viewpoint media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'viewpoints'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
