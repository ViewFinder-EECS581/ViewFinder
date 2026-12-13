alter table public.viewpoint_images
  add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete set null;

update public.viewpoint_images i
  set user_id = u.id
  from auth.users u
  where i.user_id is null and u.id::text = split_part(i.media_path, '/', 1);

revoke insert, update, delete, truncate, references, trigger on public.viewpoint_images from anon;
grant delete on public.viewpoint_images to authenticated;

drop policy if exists "Signed-in users can add viewpoint photos" on public.viewpoint_images;
create policy "Signed-in users can add viewpoint photos" on public.viewpoint_images for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and position >= 0 and position <= 9
    and split_part(media_path, '/', 1) = (select auth.uid())::text
    and image_url like ('%/storage/v1/object/public/viewpoints/' || media_path)
    and (position > 0 or exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_images.viewpoint_id and viewpoints.user_id = (select auth.uid())))
  );

drop policy if exists "Uploaders and owners can remove viewpoint photos" on public.viewpoint_images;
create policy "Uploaders and owners can remove viewpoint photos" on public.viewpoint_images for delete to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.viewpoints where viewpoints.id = viewpoint_images.viewpoint_id and viewpoints.user_id = (select auth.uid()))
  );
