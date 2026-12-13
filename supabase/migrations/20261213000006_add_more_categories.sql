insert into public.categories (value, label, group_key) values
  ('pond', 'Pond', 'water-bodies'),
  ('cliff', 'Cliff', 'terrain'),
  ('valley', 'Valley', 'terrain'),
  ('overlook', 'Overlook', 'terrain'),
  ('sunset', 'Sunset', 'lighting-astronomy'),
  ('golden-hour', 'Golden hour', 'lighting-astronomy'),
  ('stargazing', 'Stargazing', 'lighting-astronomy')
on conflict (value) do update set label = excluded.label, group_key = excluded.group_key;
