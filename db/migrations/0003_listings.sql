-- Richer listings (Justdial-style business details and catalogue), offers that end,
-- colleague vouches, view counts for listers, and one view the listing cards read from.

create function ist_today() returns date language sql stable as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

alter table listings
  add column hours text check (char_length(hours) <= 80),
  add column service_area text check (char_length(service_area) <= 120),
  add column price_note text check (char_length(price_note) <= 80),
  -- catalogue: [{ name, price_inr?, note?, photo? }], at most 12
  add column items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 12),
  add column offer_until date,
  add column offer_set_at timestamptz;
update listings set offer_set_at = updated_at where offer is not null;

-- "Vouched by N colleagues": one per person per listing, never your own.
create table vouches (
  user_id uuid not null references profiles(id) on delete cascade,
  listing_id uuid not null references listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);
create index vouches_listing_idx on vouches (listing_id);

create function no_self_vouch() returns trigger language plpgsql as $$
begin
  if exists (select 1 from listings where id = new.listing_id and owner_id = new.user_id) then
    raise exception 'You can''t vouch for your own listing';
  end if;
  return new;
end $$;
create trigger no_self_vouch before insert on vouches for each row execute function no_self_vouch();

-- Daily view counts (never who viewed), for the lister's insights and "Trending".
create table listing_views (
  listing_id uuid not null references listings(id) on delete cascade,
  day date not null,
  views integer not null default 0 check (views >= 0),
  primary key (listing_id, day)
);

-- Everything a listing card shows. An offer past its end date simply isn't there.
create view listing_cards as
select l.id, l.owner_id, l.kind, l.title, l.category, l.city, l.photos, l.checked, l.is_active,
  l.created_at, l.updated_at,
  case when l.offer_until is null or l.offer_until >= ist_today() then l.offer end as offer,
  case when l.offer is not null and l.offer_until >= ist_today() then l.offer_until - ist_today() end as offer_days_left,
  case when l.offer_until is null or l.offer_until >= ist_today() then l.offer_set_at end as offer_set_at,
  (select count(*) from vouches v where v.listing_id = l.id)::int as vouch_count
from listings l;

-- Search: catalogue items count too, and only offers that are still running.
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
      (case when l.title ilike p.pat or l.description ilike p.pat
              or coalesce(case when l.offer_until is null or l.offer_until >= ist_today() then l.offer end, '') ilike p.pat
              or exists (select 1 from jsonb_array_elements(l.items) i where i->>'name' ilike p.pat or i->>'note' ilike p.pat)
            then 1 else 0 end)
        + coalesce(1 - (l.embedding <=> q_embedding), 0),
      null::uuid
    from listings l, p
    where l.is_active and (city_filter is null or l.city ilike city_filter)
    union all
    select 'request', r.id, r.title, left(r.details, 200), r.category, r.city,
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
