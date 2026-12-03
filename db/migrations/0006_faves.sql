-- TSBI Faves: once a year colleagues vote for their favourite colleague businesses (Nextdoor Faves style).
-- Up to 3 votes each, never for your own listing. Counts stay hidden; voters are never shown.

create table fave_seasons (
  year int primary key check (year between 2026 and 2100),
  opens_at timestamptz not null default now(),
  closes_at timestamptz not null,
  announced_at timestamptz,
  winners uuid[] not null default '{}'
);

create table fave_votes (
  year int not null references fave_seasons(year) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  listing_id uuid not null references listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (year, user_id, listing_id)
);
create index fave_votes_listing_idx on fave_votes (year, listing_id);

create function fave_vote_rules() returns trigger language plpgsql as $$
begin
  perform pg_advisory_xact_lock(hashtext('fave:' || new.user_id::text)); -- votes cast at once take turns
  if not exists (select 1 from fave_seasons
                 where year = new.year and announced_at is null and now() between opens_at and closes_at) then
    raise exception 'TSBI Faves voting is closed';
  end if;
  if exists (select 1 from listings where id = new.listing_id and owner_id = new.user_id) then
    raise exception 'cannot vote for your own listing';
  end if;
  if (select count(*) from fave_votes where year = new.year and user_id = new.user_id) >= 3 then
    raise exception 'three votes per person';
  end if;
  return new;
end $$;
create trigger fave_votes_rules before insert on fave_votes for each row execute function fave_vote_rules();

-- Cards show the latest year a listing won.
create or replace view listing_cards as
select l.id, l.owner_id, l.kind, l.title, l.category, l.city, l.photos, l.checked, l.is_active,
  l.created_at, l.updated_at,
  case when l.offer_until is null or l.offer_until >= ist_today() then l.offer end as offer,
  case when l.offer is not null and l.offer_until >= ist_today() then l.offer_until - ist_today() end as offer_days_left,
  case when l.offer_until is null or l.offer_until >= ist_today() then l.offer_set_at end as offer_set_at,
  (select count(*) from vouches v where v.listing_id = l.id)::int as vouch_count,
  (select max(s.year) from fave_seasons s where l.id = any(s.winners)) as fave
from listings l;

-- Close voting and name the top 5 (most votes, then most vouches). Returns the winners.
create function announce_faves(y int) returns uuid[] language sql as $$
  update fave_seasons set announced_at = now(), closes_at = least(closes_at, now()),
    winners = coalesce(array(
      select v.listing_id from fave_votes v join listing_cards c on c.id = v.listing_id
      where v.year = y and c.is_active
      group by v.listing_id, c.vouch_count
      order by count(*) desc, c.vouch_count desc, min(v.created_at)
      limit 5), '{}')
  where year = y and announced_at is null
  returning winners
$$;
