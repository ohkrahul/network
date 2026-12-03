-- TSBI Network schema (Neon Postgres). Who-can-see-what lives in the app's server code
-- (every query runs on the server, filtered by the signed-in person); the database keeps
-- the rules that must hold whoever writes: company emails only, consent, closed dates.

create extension if not exists vector;

-- ───────────────────────── sign-in (Better Auth tables, generated) ─────────────────────────

create table "user" ("id" uuid default gen_random_uuid() not null primary key, "name" text not null, "email" text not null unique, "emailVerified" boolean not null, "image" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);
create table "session" ("id" uuid default gen_random_uuid() not null primary key, "expiresAt" timestamptz not null, "token" text not null unique, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text, "userId" uuid not null references "user" ("id") on delete cascade);
create table "account" ("id" uuid default gen_random_uuid() not null primary key, "accountId" text not null, "providerId" text not null, "userId" uuid not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null);
create table "verification" ("id" uuid default gen_random_uuid() not null primary key, "identifier" text not null, "value" text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);
create table "rateLimit" ("id" uuid default gen_random_uuid() not null primary key, "key" text not null unique, "count" integer not null, "lastRequest" bigint not null);
create index "session_userId_idx" on "session" ("userId");
create index "account_userId_idx" on "account" ("userId");
create index "verification_identifier_idx" on "verification" ("identifier");

-- ───────────────────────── tables ─────────────────────────

create function touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create table categories (
  slug text primary key,
  name text not null,
  name_hi text not null
);

create table profiles (
  id uuid primary key references "user"(id) on delete cascade,
  email text not null,
  name text not null default '',
  department text not null default '',
  whatsapp text check (whatsapp ~ '^\+?[0-9 ]{8,16}$'),
  lang text not null default 'en' check (lang in ('en', 'hi')),
  digest_opt_out boolean not null default false,
  show_on_leaderboard boolean not null default true,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('business', 'family', 'connect', 'expertise')),
  title text not null check (char_length(title) between 3 and 120),
  category text not null references categories(slug),
  description text not null default '' check (char_length(description) <= 2000),
  city text not null default '' check (char_length(city) <= 60),
  offer text check (char_length(offer) <= 200),
  -- Cloudinary refs: "<image|video>/<public_id>"
  photos text[] not null default '{}' check (cardinality(photos) <= 3),
  consent_confirmed boolean not null default false,
  checked boolean not null default false,
  is_active boolean not null default true,
  embedding vector(1536),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- someone else's business may only be listed with their agreement
  check (kind in ('business', 'expertise') or consent_confirmed)
);
create index listings_owner_idx on listings (owner_id);
create index listings_category_idx on listings (category) where is_active;
create trigger listings_touch before update on listings for each row execute function touch();

create table requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  category text not null references categories(slug),
  details text not null default '' check (char_length(details) <= 2000),
  city text not null default '' check (char_length(city) <= 60),
  urgency text not null default 'anytime' check (urgency in ('today', 'week', 'anytime')),
  budget_inr integer check (budget_inr >= 0),
  status text not null default 'open' check (status in ('open', 'matched', 'closed')),
  embedding vector(1536),
  created_at timestamptz not null default now()
);
create index requests_requester_idx on requests (requester_id);
create index requests_created_idx on requests (created_at desc);

create table replies (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references requests(id) on delete cascade,
  author_id uuid not null references profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  listing_id uuid references listings(id) on delete set null,
  embedding vector(1536),
  created_at timestamptz not null default now()
);
create index replies_request_idx on replies (request_id);
create index replies_author_idx on replies (author_id);
create index replies_listing_idx on replies (listing_id);

-- One row = one private conversation = one tracked connection.
-- People are set null on account deletion so totals survive without names.
create table connections (
  id uuid primary key default gen_random_uuid(),
  asker_id uuid references profiles(id) on delete set null,
  helper_id uuid references profiles(id) on delete set null,
  listing_id uuid references listings(id) on delete set null,
  request_id uuid references requests(id) on delete set null,
  category text not null references categories(slug),
  status text not null default 'introduced'
    check (status in ('introduced', 'talking', 'closed_won', 'closed_lost')),
  value_inr integer check (value_inr >= 0),
  saved_inr integer check (saved_inr >= 0),
  recommend boolean not null default false,
  testimonial text check (char_length(testimonial) <= 280),
  asker_read_at timestamptz not null default now(),
  helper_read_at timestamptz not null default 'epoch',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  check (asker_id is distinct from helper_id)
);
create index connections_asker_idx on connections (asker_id);
create index connections_helper_idx on connections (helper_id);
create index connections_listing_idx on connections (listing_id);
create index connections_request_idx on connections (request_id);

create function connection_closed_at() returns trigger language plpgsql as $$
begin
  if new.status in ('closed_won', 'closed_lost') and old.status not in ('closed_won', 'closed_lost') then
    new.closed_at := now();
  elsif new.status not in ('closed_won', 'closed_lost') then
    new.closed_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger connections_closed_at before update on connections
  for each row execute function connection_closed_at();

create table messages (
  id bigint generated always as identity primary key,
  connection_id uuid not null references connections(id) on delete cascade,
  sender_id uuid references profiles(id) on delete set null,
  kind text not null default 'text' check (kind in ('text', 'quote', 'file')),
  body text not null default '' check (char_length(body) <= 2000),
  quote_amount_inr integer check (quote_amount_inr >= 0),
  quote_timeline text check (char_length(quote_timeline) <= 100),
  quote_accepted_at timestamptz,
  -- Cloudinary ref: "<image|video|raw>/<public_id>"
  attachment_path text,
  created_at timestamptz not null default now(),
  check (kind <> 'text' or char_length(body) >= 1),
  check (kind <> 'quote' or quote_amount_inr is not null),
  check (kind <> 'file' or attachment_path is not null)
);
create index messages_connection_idx on messages (connection_id, id);
create index messages_sender_idx on messages (sender_id);

create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null,
  body text not null,
  link text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on notifications (user_id, id desc);

create table saves (
  user_id uuid not null references profiles(id) on delete cascade,
  listing_id uuid not null references listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);
create index saves_listing_idx on saves (listing_id);

create table push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on push_subscriptions (user_id);

-- ───────────────────────── company emails only ─────────────────────────

-- Checked on every insert and every email change, so nobody can sign up with an outside
-- address, sign up without one, or move their account to a personal address before leaving.
create function tsbi_only() returns trigger language plpgsql as $$
begin
  if coalesce(lower(split_part(new.email, '@', 2)), '') <> 'tsbi.in' then
    raise exception 'Only TSBI email addresses can join';
  end if;
  return new;
end $$;
create trigger tsbi_only before insert or update of email on "user"
  for each row execute function tsbi_only();

create function new_profile() returns trigger language plpgsql as $$
begin
  insert into profiles (id, email) values (new.id, lower(new.email));
  return new;
end $$;
create trigger new_profile after insert on "user" for each row execute function new_profile();

create function sync_profile_email() returns trigger language plpgsql as $$
begin
  update profiles set email = lower(new.email) where id = new.id;
  return new;
end $$;
create trigger sync_profile_email after update of email on "user"
  for each row when (new.email is distinct from old.email) execute function sync_profile_email();

-- ───────────────────────── search ─────────────────────────

-- Hybrid search: keyword hit scores 1, plus cosine similarity when an embedding is given.
-- min_similarity is the tuning knob for AI matches.
-- ponytail: sequential scan over embeddings; add an HNSW index above ~10k rows.
create function search_all(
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
      (case when l.title ilike p.pat or l.description ilike p.pat or coalesce(l.offer, '') ilike p.pat then 1 else 0 end)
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

-- ───────────────────────── my chats ─────────────────────────

-- Inbox rows for one person, with the last message and an unread flag.
create function my_chats(uid uuid) returns table (
  id uuid, other_id uuid, i_am_asker boolean, listing_id uuid, request_id uuid, category text,
  status text, last_body text, last_kind text, last_at timestamptz, unread boolean,
  created_at timestamptz, updated_at timestamptz
)
language sql stable as $$
  select c.id,
    case when c.asker_id = uid then c.helper_id else c.asker_id end,
    c.asker_id = uid, c.listing_id, c.request_id, c.category, c.status,
    lm.body, lm.kind, coalesce(lm.created_at, c.created_at),
    coalesce(lm.sender_id is distinct from uid
      and lm.created_at > case when c.asker_id = uid then c.asker_read_at else c.helper_read_at end, false),
    c.created_at, c.updated_at
  from connections c
  left join lateral (
    select m.body, m.kind, m.created_at, m.sender_id from messages m
    where m.connection_id = c.id order by m.id desc limit 1) lm on true
  where uid in (c.asker_id, c.helper_id)
  order by coalesce(lm.created_at, c.created_at) desc
$$;

-- ───────────────────────── reporting (aggregates only) ─────────────────────────

-- Totals across everyone; never returns a single deal's ₹.
create function impact_summary() returns jsonb language sql stable as $$
  select jsonb_build_object(
    'totals', (select jsonb_build_object(
      'people_listed', (select count(distinct owner_id) from listings where is_active),
      'listings', (select count(*) from listings where is_active),
      'requests', (select count(*) from requests),
      'answers', (select count(*) from replies),
      'connections', count(*),
      'deals', count(*) filter (where status = 'closed_won'),
      'value_inr', coalesce(sum(value_inr) filter (where status = 'closed_won'), 0),
      'saved_inr', coalesce(sum(saved_inr) filter (where status = 'closed_won'), 0))
      from connections),
    'monthly', coalesce((select jsonb_agg(m order by m.month) from (
      select to_char(date_trunc('month', created_at), 'YYYY-MM') as month,
             count(*) as connections,
             count(*) filter (where status = 'closed_won') as deals,
             coalesce(sum(value_inr) filter (where status = 'closed_won'), 0) as value_inr
      from connections group by 1) m), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(c order by c.connections desc) from (
      select cat.name as category, cat.name_hi as category_hi,
             count(*) as connections,
             count(*) filter (where status = 'closed_won') as deals,
             coalesce(sum(value_inr) filter (where status = 'closed_won'), 0) as value_inr
      from connections x join categories cat on cat.slug = x.category
      group by cat.name, cat.name_hi) c), '[]'::jsonb),
    'top_helpers', coalesce((select jsonb_agg(h order by h.helped desc) from (
      select p.id, p.name, count(distinct x.asker_id) as helped
      from connections x join profiles p on p.id = x.helper_id
      where x.status in ('talking', 'closed_won') and p.show_on_leaderboard
      group by p.id, p.name order by helped desc limit 10) h), '[]'::jsonb)
  )
$$;

-- "Used by N colleagues" + recommendations for a listing. No ₹ figures.
create function listing_recommendations(lid uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'used_by', (select count(distinct asker_id) from connections
                where listing_id = lid and status = 'closed_won'),
    'recs', coalesce((select jsonb_agg(r order by r.at desc) from (
      select p.id as asker_id, p.name, x.testimonial, x.closed_at as at
      from connections x join profiles p on p.id = x.asker_id
      where x.listing_id = lid and x.status = 'closed_won' and x.recommend) r), '[]'::jsonb))
$$;

-- Earned badges, worked out from activity.
create function user_badges(uid uuid) returns text[] language plpgsql stable as $$
declare b text[] := '{}';
begin
  if exists (select 1 from connections where helper_id = uid and status = 'closed_won') then
    b := array_append(b, 'first_deal'); end if;
  if (select count(distinct asker_id) from connections
      where helper_id = uid and status in ('talking', 'closed_won')) >= 10 then
    b := array_append(b, 'helped_10'); end if;
  if (select count(*) from replies where author_id = uid) >= 10 then
    b := array_append(b, 'expert_answerer'); end if;
  if exists (select 1 from listings where owner_id = uid and created_at < '2027-01-18') then
    b := array_append(b, 'early_bird'); end if;
  if uid = (select helper_id from connections
            where created_at > now() - interval '30 days' and helper_id is not null
            group by helper_id having count(*) >= 3 order by count(*) desc limit 1) then
    b := array_append(b, 'top_connector'); end if;
  return b;
end $$;

-- ───────────────────────── categories ─────────────────────────

insert into categories (slug, name, name_hi) values
  ('jewellery', 'Jewellery', 'आभूषण'),
  ('fragrance', 'Perfume & Fragrance', 'इत्र और सुगंध'),
  ('food', 'Food, Tiffin & Sweets', 'भोजन, टिफ़िन और मिठाई'),
  ('insurance', 'Insurance', 'बीमा'),
  ('property', 'Property & Brokers', 'प्रॉपर्टी और ब्रोकर'),
  ('auto', 'Cars, Bikes & Auto', 'गाड़ी और ऑटो'),
  ('construction', 'Paint, Hardware & Construction', 'पेंट, हार्डवेयर और निर्माण'),
  ('travel', 'Travel & Tickets', 'यात्रा और टिकट'),
  ('health', 'Health & Wellness', 'स्वास्थ्य'),
  ('education', 'Education & Tutoring', 'शिक्षा और ट्यूशन'),
  ('finance', 'CA, Legal & Finance', 'सीए, क़ानूनी और वित्त'),
  ('electronics', 'Electronics & Mobiles', 'इलेक्ट्रॉनिक्स और मोबाइल'),
  ('events', 'Events & Catering', 'आयोजन और कैटरिंग'),
  ('clothing', 'Clothing & Textiles', 'कपड़े और वस्त्र'),
  ('pets', 'Pets & Aquarium', 'पालतू और एक्वेरियम'),
  ('home', 'Home Services & Repairs', 'घरेलू सेवाएँ और मरम्मत'),
  ('beauty', 'Beauty & Salon', 'सौंदर्य और सैलून'),
  ('industrial', 'Industrial & Office Supplies', 'औद्योगिक और ऑफ़िस सामान'),
  ('agri', 'Farming & Agri Products', 'खेती और कृषि उत्पाद'),
  ('other', 'Other', 'अन्य');
