create table if not exists public.viewpoint_visits (
  user_id uuid not null references auth.users (id) on delete cascade,
  viewpoint_id text not null,
  visited_at timestamptz not null default now(),
  primary key (user_id, viewpoint_id)
);

alter table public.viewpoint_visits enable row level security;
grant select, insert, delete on public.viewpoint_visits to authenticated;

drop policy if exists "Users can view their own viewpoint visits" on public.viewpoint_visits;
create policy "Users can view their own viewpoint visits"
  on public.viewpoint_visits for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can mark their own viewpoint visits" on public.viewpoint_visits;
create policy "Users can mark their own viewpoint visits"
  on public.viewpoint_visits for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can clear their own viewpoint visits" on public.viewpoint_visits;
create policy "Users can clear their own viewpoint visits"
  on public.viewpoint_visits for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.saved_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create unique index if not exists saved_collections_user_title_idx
  on public.saved_collections (user_id, lower(btrim(title)));

alter table public.saved_collections enable row level security;
grant select, insert, update, delete on public.saved_collections to authenticated;

drop policy if exists "Users can view their own saved collections" on public.saved_collections;
create policy "Users can view their own saved collections"
  on public.saved_collections for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own saved collections" on public.saved_collections;
create policy "Users can create their own saved collections"
  on public.saved_collections for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can rename their own saved collections" on public.saved_collections;
create policy "Users can rename their own saved collections"
  on public.saved_collections for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own saved collections" on public.saved_collections;
create policy "Users can delete their own saved collections"
  on public.saved_collections for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.saved_collection_viewpoints (
  user_id uuid not null,
  collection_id uuid not null,
  viewpoint_id text not null,
  created_at timestamptz not null default now(),
  primary key (collection_id, viewpoint_id),
  foreign key (collection_id, user_id)
    references public.saved_collections (id, user_id) on delete cascade,
  foreign key (user_id, viewpoint_id)
    references public.saved_viewpoints (user_id, viewpoint_id) on delete cascade
);

create index if not exists saved_collection_viewpoints_user_idx
  on public.saved_collection_viewpoints (user_id, collection_id, created_at desc);

alter table public.saved_collection_viewpoints enable row level security;
grant select, insert, delete on public.saved_collection_viewpoints to authenticated;

drop policy if exists "Users can view their own collection viewpoints" on public.saved_collection_viewpoints;
create policy "Users can view their own collection viewpoints"
  on public.saved_collection_viewpoints for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own collection viewpoints" on public.saved_collection_viewpoints;
create policy "Users can add their own collection viewpoints"
  on public.saved_collection_viewpoints for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can remove their own collection viewpoints" on public.saved_collection_viewpoints;
create policy "Users can remove their own collection viewpoints"
  on public.saved_collection_viewpoints for delete to authenticated
  using ((select auth.uid()) = user_id);
