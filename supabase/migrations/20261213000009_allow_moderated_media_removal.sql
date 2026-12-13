drop policy if exists "Admins and viewpoint owners can remove viewpoint media" on storage.objects;
create policy "Admins and viewpoint owners can remove viewpoint media" on storage.objects for delete to authenticated
  using (
    bucket_id = 'viewpoints'
    and (
      (select public.is_admin())
      or exists (
        select 1 from public.viewpoint_images i join public.viewpoints v on v.id = i.viewpoint_id
        where v.user_id = (select auth.uid())
          and storage.objects.name in (i.media_path, replace(i.media_path, '-full.webp', '-thumb.webp'))
      )
    )
  );
