create or replace function public.profile_stats(target uuid)
returns table (viewpoint_count int, photo_count int, favorite_count int)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
  with owned as (
    select v.id from public.viewpoints v where v.user_id = target and not v.hidden
  )
  select
    (select count(*) from owned)::int,
    ((select count(*) from owned)
      + (select count(*) from public.viewpoint_images i join owned o on o.id = i.viewpoint_id where i.position > 0))::int,
    (select count(*) from public.saved_viewpoints s join owned o on o.id::text = s.viewpoint_id)::int;
end;
$$;

grant execute on function public.profile_stats(uuid) to anon, authenticated;
