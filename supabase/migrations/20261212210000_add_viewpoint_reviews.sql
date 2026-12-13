create table if not exists public.viewpoint_reviews (
  viewpoint_id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text not null check (char_length(btrim(comment)) between 1 and 1000),
  author_name text not null check (char_length(author_name) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (viewpoint_id, user_id)
);

create index if not exists viewpoint_reviews_viewpoint_created_at_idx
  on public.viewpoint_reviews (viewpoint_id, created_at desc);

alter table public.viewpoint_reviews enable row level security;
grant select on public.viewpoint_reviews to anon, authenticated;
grant insert, update on public.viewpoint_reviews to authenticated;

drop policy if exists "Reviews are publicly readable" on public.viewpoint_reviews;
create policy "Reviews are publicly readable"
  on public.viewpoint_reviews for select
  using (true);

drop policy if exists "Users can write their own reviews" on public.viewpoint_reviews;
create policy "Users can write their own reviews"
  on public.viewpoint_reviews for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own reviews" on public.viewpoint_reviews;
create policy "Users can update their own reviews"
  on public.viewpoint_reviews for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
