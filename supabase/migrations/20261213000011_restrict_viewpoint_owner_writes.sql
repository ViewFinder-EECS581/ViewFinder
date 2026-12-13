revoke update on public.viewpoints from authenticated;
grant update (title, description, description_text, area, hidden) on public.viewpoints to authenticated;

drop policy if exists "Users can create their own viewpoints" on public.viewpoints;
create policy "Users can create their own viewpoints" on public.viewpoints for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and split_part(media_path, '/', 1) = (select auth.uid())::text
  );
