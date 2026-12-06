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

create index if not exists viewpoints_created_at_idx
  on public.viewpoints (created_at desc);

alter table public.viewpoints enable row level security;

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
