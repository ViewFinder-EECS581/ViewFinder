create table if not exists public.saved_viewpoints (
  user_id uuid not null references auth.users (id) on delete cascade,
  viewpoint_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, viewpoint_id)
);

create index if not exists saved_viewpoints_user_created_at_idx
  on public.saved_viewpoints (user_id, created_at desc);

alter table public.saved_viewpoints enable row level security;
grant select, insert, delete on public.saved_viewpoints to authenticated;

drop policy if exists "Users can view their own saved viewpoints" on public.saved_viewpoints;
create policy "Users can view their own saved viewpoints"
  on public.saved_viewpoints for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can save their own viewpoints" on public.saved_viewpoints;
create policy "Users can save their own viewpoints"
  on public.saved_viewpoints for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can remove their own saved viewpoints" on public.saved_viewpoints;
create policy "Users can remove their own saved viewpoints"
  on public.saved_viewpoints for delete to authenticated
  using ((select auth.uid()) = user_id);
