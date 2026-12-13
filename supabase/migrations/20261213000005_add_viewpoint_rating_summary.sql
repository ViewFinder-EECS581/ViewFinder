create or replace view public.viewpoint_rating_summary
with (security_invoker = true)
as
select
  viewpoint_id,
  round(avg(rating), 1) as average_rating,
  count(*)::int as review_count
from public.viewpoint_reviews
group by viewpoint_id;

grant select on public.viewpoint_rating_summary to anon, authenticated;
