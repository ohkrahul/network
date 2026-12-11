-- A listing's business name, website and up to 3 social pages (Instagram, Facebook, YouTube...).
-- Links are plain http(s) web addresses only, so nothing else (javascript: and the like) can be stored.
alter table listings
  add column business_name text check (char_length(business_name) between 1 and 80),
  add column website text check (website ~ '^https?://\S+$' and char_length(website) <= 300),
  add column socials text[] not null default '{}' check (
    cardinality(socials) <= 3
    and char_length(array_to_string(socials, ' ')) <= 1000
    and (cardinality(socials) = 0 or array_to_string(socials, ' ') ~ '^https?://\S+( https?://\S+)*$'));

-- Cards show the business name (new columns go last in a replaced view).
create or replace view listing_cards as
select l.id, l.owner_id, l.kind, l.title, l.category, l.city, l.photos, l.checked, l.is_active,
  l.created_at, l.updated_at,
  case when l.offer_until is null or l.offer_until >= ist_today() then l.offer end as offer,
  case when l.offer is not null and l.offer_until >= ist_today() then l.offer_until - ist_today() end as offer_days_left,
  case when l.offer_until is null or l.offer_until >= ist_today() then l.offer_set_at end as offer_set_at,
  (select count(*) from vouches v where v.listing_id = l.id)::int as vouch_count,
  (select max(s.year) from fave_seasons s where l.id = any(s.winners)) as fave,
  l.business_name
from listings l;

-- Search finds a listing by its business name too.
create or replace function search_all(
  q text,
  q_embedding vector(1536) default null,
  city_filter text default null,
  min_similarity double precision default 0.35,
  max_results integer default 40
) returns table (
  kind text, id uuid, title text, snippet text, category text, city text,
  score double precision, parent_id uuid
)
language sql stable as $$
  with p as (select '%' || coalesce(q, '') || '%' as pat)
  select * from (
    select 'listing'::text, l.id, l.title, left(l.description, 200), l.category, l.city,
      (case when l.title ilike p.pat or l.description ilike p.pat or coalesce(l.business_name, '') ilike p.pat
              or coalesce(case when l.offer_until is null or l.offer_until >= ist_today() then l.offer end, '') ilike p.pat
              or exists (select 1 from jsonb_array_elements(l.items) i where i->>'name' ilike p.pat or i->>'note' ilike p.pat)
            then 1 else 0 end)
        + coalesce(1 - (l.embedding <=> q_embedding), 0),
      null::uuid
    from listings l, p
    where l.is_active and (city_filter is null or l.city ilike city_filter)
    union all
    select r.type, r.id, r.title, left(r.details, 200), r.category, r.city,
      (case when r.title ilike p.pat or r.details ilike p.pat then 1 else 0 end)
        + coalesce(1 - (r.embedding <=> q_embedding), 0),
      null::uuid
    from requests r, p
    where city_filter is null or r.city ilike city_filter
    union all
    select 'reply', rp.id, r.title, left(rp.body, 200), r.category, r.city,
      (case when rp.body ilike p.pat then 1 else 0 end)
        + coalesce(1 - (rp.embedding <=> q_embedding), 0),
      r.id
    from replies rp join requests r on r.id = rp.request_id, p
    where city_filter is null or r.city ilike city_filter
  ) s (kind, id, title, snippet, category, city, score, parent_id)
  where s.score >= least(1, min_similarity)
  order by s.score desc
  limit max_results
$$;
