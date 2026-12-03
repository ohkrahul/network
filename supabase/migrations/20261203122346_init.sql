-- TSBI Network: schema, row-level security, storage, search and reporting.

create extension if not exists vector with schema extensions;
create schema if not exists private;
grant usage on schema private to authenticated;

-- ───────────────────────── helpers ─────────────────────────

create function private.touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- ───────────────────────── tables ─────────────────────────

create table public.categories (
  slug text primary key,
  name text not null,
  name_hi text not null
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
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

create table public.listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('business', 'family', 'connect', 'expertise')),
  title text not null check (char_length(title) between 3 and 120),
  category text not null references public.categories(slug),
  description text not null default '' check (char_length(description) <= 2000),
  city text not null default '' check (char_length(city) <= 60),
  offer text check (char_length(offer) <= 200),
  photos text[] not null default '{}' check (cardinality(photos) <= 3),
  consent_confirmed boolean not null default false,
  checked boolean not null default false,
  is_active boolean not null default true,
  embedding extensions.vector(1536),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- someone else's business may only be listed with their agreement
  check (kind in ('business', 'expertise') or consent_confirmed)
);
create index listings_owner_idx on public.listings (owner_id);
create index listings_category_idx on public.listings (category) where is_active;

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  category text not null references public.categories(slug),
  details text not null default '' check (char_length(details) <= 2000),
  city text not null default '' check (char_length(city) <= 60),
  urgency text not null default 'anytime' check (urgency in ('today', 'week', 'anytime')),
  budget_inr integer check (budget_inr >= 0),
  status text not null default 'open' check (status in ('open', 'matched', 'closed')),
  embedding extensions.vector(1536),
  created_at timestamptz not null default now()
);
create index requests_requester_idx on public.requests (requester_id);
create index requests_created_idx on public.requests (created_at desc);

create table public.replies (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  listing_id uuid references public.listings(id) on delete set null,
  embedding extensions.vector(1536),
  created_at timestamptz not null default now()
);
create index replies_request_idx on public.replies (request_id);
create index replies_author_idx on public.replies (author_id);
create index replies_listing_idx on public.replies (listing_id);

-- One row = one private conversation = one tracked connection.
-- People are set null on account deletion so totals survive without names.
create table public.connections (
  id uuid primary key default gen_random_uuid(),
  asker_id uuid references public.profiles(id) on delete set null,
  helper_id uuid references public.profiles(id) on delete set null,
  listing_id uuid references public.listings(id) on delete set null,
  request_id uuid references public.requests(id) on delete set null,
  category text not null references public.categories(slug),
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
create index connections_asker_idx on public.connections (asker_id);
create index connections_helper_idx on public.connections (helper_id);
create index connections_listing_idx on public.connections (listing_id);
create index connections_request_idx on public.connections (request_id);

create table public.messages (
  id bigint generated always as identity primary key,
  connection_id uuid not null references public.connections(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  kind text not null default 'text' check (kind in ('text', 'quote', 'file')),
  body text not null default '' check (char_length(body) <= 2000),
  quote_amount_inr integer check (quote_amount_inr >= 0),
  quote_timeline text check (char_length(quote_timeline) <= 100),
  quote_accepted_at timestamptz,
  attachment_path text,
  created_at timestamptz not null default now(),
  check (kind <> 'text' or char_length(body) >= 1),
  check (kind <> 'quote' or quote_amount_inr is not null),
  check (kind <> 'file' or attachment_path is not null)
);
create index messages_connection_idx on public.messages (connection_id, created_at);
create index messages_sender_idx on public.messages (sender_id);

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  body text not null,
  link text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.saves (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);
create index saves_listing_idx on public.saves (listing_id);

create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ───────────────────────── signup: company emails only ─────────────────────────

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if lower(split_part(new.email, '@', 2)) <> 'tsbi.in' then
    raise exception 'Only TSBI email addresses can join';
  end if;
  insert into public.profiles (id, email) values (new.id, lower(new.email));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select is_admin from public.profiles where id = (select auth.uid())), false)
$$;
revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- ───────────────────────── guards ─────────────────────────

create function private.guard_listing() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.checked is distinct from old.checked and not private.is_admin() then
    raise exception 'Only admins can change the Checked badge';
  end if;
  return new;
end $$;
create trigger listings_guard before update on public.listings
  for each row execute function private.guard_listing();
create trigger listings_touch before update on public.listings
  for each row execute function private.touch();

create function private.guard_connection() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.recommend, new.testimonial) is distinct from (old.recommend, old.testimonial)
     and (select auth.uid()) is distinct from old.asker_id then
    raise exception 'Only the person who was helped can recommend';
  end if;
  if new.status in ('closed_won', 'closed_lost') and old.status not in ('closed_won', 'closed_lost') then
    new.closed_at := now();
  elsif new.status not in ('closed_won', 'closed_lost') then
    new.closed_at := null;
  end if;
  return new;
end $$;
create trigger connections_guard before update on public.connections
  for each row execute function private.guard_connection();
create trigger connections_touch before update on public.connections
  for each row execute function private.touch();

-- ───────────────────────── row-level security ─────────────────────────

alter table public.categories enable row level security;
alter table public.profiles enable row level security;
alter table public.listings enable row level security;
alter table public.requests enable row level security;
alter table public.replies enable row level security;
alter table public.connections enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.saves enable row level security;
alter table public.push_subscriptions enable row level security;

-- Start from nothing (older stacks grant ALL by default, which would defeat the
-- column-level limits below), then grant exactly what the app needs.
revoke all on all tables in schema public from anon, authenticated;
-- Tables are not exposed to the Data API by default any more: grant explicitly.
grant select on public.categories, public.profiles to authenticated;
grant update (name, department, whatsapp, lang, digest_opt_out, show_on_leaderboard)
  on public.profiles to authenticated;
grant select, update, delete on public.listings, public.requests, public.replies to authenticated;
-- Inserts are column-limited so nobody can create a row that is already Checked / closed / recommended.
grant insert (owner_id, kind, title, category, description, city, offer, photos, consent_confirmed, is_active, embedding)
  on public.listings to authenticated;
grant insert (requester_id, title, category, details, city, urgency, budget_inr, embedding) on public.requests to authenticated;
grant insert (request_id, author_id, body, listing_id, embedding) on public.replies to authenticated;
grant select on public.connections to authenticated;
grant insert (asker_id, helper_id, listing_id, request_id, category) on public.connections to authenticated;
grant update (status, value_inr, saved_inr, recommend, testimonial, asker_read_at, helper_read_at)
  on public.connections to authenticated;
grant select on public.messages to authenticated;
grant insert (connection_id, sender_id, kind, body, quote_amount_inr, quote_timeline, attachment_path)
  on public.messages to authenticated;
grant update (quote_accepted_at) on public.messages to authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, delete on public.saves to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
-- Server-side jobs (digest, alerts, account deletion) use the service role.
grant all on all tables in schema public to service_role;

create policy "signed in can read" on public.categories for select to authenticated using (true);

create policy "signed in can read" on public.profiles for select to authenticated using (true);
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "read active or own" on public.listings for select to authenticated
  using (is_active or owner_id = (select auth.uid()) or (select private.is_admin()));
create policy "create own" on public.listings for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "edit own or admin" on public.listings for update to authenticated
  using (owner_id = (select auth.uid()) or (select private.is_admin()))
  with check (owner_id = (select auth.uid()) or (select private.is_admin()));
create policy "delete own or admin" on public.listings for delete to authenticated
  using (owner_id = (select auth.uid()) or (select private.is_admin()));

create policy "signed in can read" on public.requests for select to authenticated using (true);
create policy "create own" on public.requests for insert to authenticated
  with check (requester_id = (select auth.uid()));
create policy "edit own or admin" on public.requests for update to authenticated
  using (requester_id = (select auth.uid()) or (select private.is_admin()))
  with check (requester_id = (select auth.uid()) or (select private.is_admin()));
create policy "delete own or admin" on public.requests for delete to authenticated
  using (requester_id = (select auth.uid()) or (select private.is_admin()));

create policy "signed in can read" on public.replies for select to authenticated using (true);
create policy "create own" on public.replies for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy "edit own" on public.replies for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "delete own or admin" on public.replies for delete to authenticated
  using (author_id = (select auth.uid()) or (select private.is_admin()));

create policy "parties and admins read" on public.connections for select to authenticated
  using ((select auth.uid()) in (asker_id, helper_id) or (select private.is_admin()));
create policy "parties create" on public.connections for insert to authenticated
  with check ((select auth.uid()) in (asker_id, helper_id));
create policy "parties update" on public.connections for update to authenticated
  using ((select auth.uid()) in (asker_id, helper_id))
  with check ((select auth.uid()) in (asker_id, helper_id));

-- Chats: only the two people. Admins deliberately excluded.
create policy "parties read" on public.messages for select to authenticated
  using (exists (select 1 from public.connections c
                 where c.id = connection_id and (select auth.uid()) in (c.asker_id, c.helper_id)));
create policy "parties send as themselves" on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid())
              and exists (select 1 from public.connections c
                          where c.id = connection_id and (select auth.uid()) in (c.asker_id, c.helper_id)));
create policy "other party accepts quote" on public.messages for update to authenticated
  using (kind = 'quote' and sender_id is distinct from (select auth.uid())
         and exists (select 1 from public.connections c
                     where c.id = connection_id and (select auth.uid()) in (c.asker_id, c.helper_id)))
  with check (kind = 'quote' and sender_id is distinct from (select auth.uid())
              and exists (select 1 from public.connections c
                          where c.id = connection_id and (select auth.uid()) in (c.asker_id, c.helper_id)));

create policy "own" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "mark own read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own" on public.saves for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Live updates for chat and the bell (RLS still decides who receives what).
alter publication supabase_realtime add table public.messages, public.notifications;

-- ───────────────────────── storage ─────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('listing-photos', 'listing-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('chat-files', 'chat-files', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

create policy "listing photos: signed in read" on storage.objects for select to authenticated
  using (bucket_id = 'listing-photos');
create policy "listing photos: own folder insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "listing photos: own folder update" on storage.objects for update to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "listing photos: own folder delete" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- chat-files/<connection_id>/<file>: only the two people in that connection.
create policy "chat files: parties read" on storage.objects for select to authenticated
  using (bucket_id = 'chat-files' and exists (
    select 1 from public.connections c
    where c.id::text = (storage.foldername(name))[1] and (select auth.uid()) in (c.asker_id, c.helper_id)));
create policy "chat files: parties upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-files' and exists (
    select 1 from public.connections c
    where c.id::text = (storage.foldername(name))[1] and (select auth.uid()) in (c.asker_id, c.helper_id)));

-- ───────────────────────── search ─────────────────────────

-- Hybrid search: keyword hit scores 1, plus cosine similarity when an embedding is given.
-- Runs as the caller, so RLS applies. min_similarity is the tuning knob for AI matches.
-- ponytail: sequential scan over embeddings; add an HNSW index above ~10k rows.
create function public.search_all(
  q text,
  q_embedding extensions.vector(1536) default null,
  city_filter text default null,
  min_similarity double precision default 0.35,
  max_results integer default 40
) returns table (
  kind text, id uuid, title text, snippet text, category text, city text,
  score double precision, parent_id uuid
)
language sql stable security invoker set search_path = '' as $$
  with p as (select '%' || coalesce(q, '') || '%' as pat)
  select * from (
    select 'listing'::text, l.id, l.title, left(l.description, 200), l.category, l.city,
      (case when l.title ilike p.pat or l.description ilike p.pat or coalesce(l.offer, '') ilike p.pat then 1 else 0 end)
        + coalesce(1 - (l.embedding operator(extensions.<=>) q_embedding), 0),
      null::uuid
    from public.listings l, p
    where l.is_active and (city_filter is null or l.city ilike city_filter)
    union all
    select 'request', r.id, r.title, left(r.details, 200), r.category, r.city,
      (case when r.title ilike p.pat or r.details ilike p.pat then 1 else 0 end)
        + coalesce(1 - (r.embedding operator(extensions.<=>) q_embedding), 0),
      null::uuid
    from public.requests r, p
    where city_filter is null or r.city ilike city_filter
    union all
    select 'reply', rp.id, r.title, left(rp.body, 200), r.category, r.city,
      (case when rp.body ilike p.pat then 1 else 0 end)
        + coalesce(1 - (rp.embedding operator(extensions.<=>) q_embedding), 0),
      r.id
    from public.replies rp join public.requests r on r.id = rp.request_id, p
    where city_filter is null or r.city ilike city_filter
  ) s (kind, id, title, snippet, category, city, score, parent_id)
  where s.score >= least(1, min_similarity)
  order by s.score desc
  limit max_results
$$;
grant execute on function public.search_all to authenticated;
revoke execute on function public.search_all from anon;

-- ───────────────────────── my chats ─────────────────────────

-- Inbox rows with the last message and an unread flag. Runs as the caller: own chats only.
create function public.my_chats() returns table (
  id uuid, other_id uuid, i_am_asker boolean, listing_id uuid, request_id uuid, category text,
  status text, last_body text, last_kind text, last_at timestamptz, unread boolean,
  created_at timestamptz, updated_at timestamptz
)
language sql stable security invoker set search_path = '' as $$
  select c.id,
    case when c.asker_id = me.uid then c.helper_id else c.asker_id end,
    c.asker_id = me.uid, c.listing_id, c.request_id, c.category, c.status,
    lm.body, lm.kind, coalesce(lm.created_at, c.created_at),
    coalesce(lm.sender_id is distinct from me.uid
      and lm.created_at > case when c.asker_id = me.uid then c.asker_read_at else c.helper_read_at end, false),
    c.created_at, c.updated_at
  from public.connections c
  cross join (select auth.uid() as uid) me
  left join lateral (
    select m.body, m.kind, m.created_at, m.sender_id from public.messages m
    where m.connection_id = c.id order by m.created_at desc limit 1) lm on true
  where me.uid in (c.asker_id, c.helper_id)
  order by coalesce(lm.created_at, c.created_at) desc
$$;
revoke execute on function public.my_chats from anon;
grant execute on function public.my_chats to authenticated;

-- ───────────────────────── reporting (aggregates only) ─────────────────────────

-- Totals across everyone, so it must bypass RLS; it never returns a single deal's ₹.
create function public.impact_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Sign in required'; end if;
  return jsonb_build_object(
    'totals', (select jsonb_build_object(
      'people_listed', (select count(distinct owner_id) from public.listings where is_active),
      'listings', (select count(*) from public.listings where is_active),
      'requests', (select count(*) from public.requests),
      'answers', (select count(*) from public.replies),
      'connections', count(*),
      'deals', count(*) filter (where status = 'closed_won'),
      'value_inr', coalesce(sum(value_inr) filter (where status = 'closed_won'), 0),
      'saved_inr', coalesce(sum(saved_inr) filter (where status = 'closed_won'), 0))
      from public.connections),
    'monthly', coalesce((select jsonb_agg(m order by m.month) from (
      select to_char(date_trunc('month', created_at), 'YYYY-MM') as month,
             count(*) as connections,
             count(*) filter (where status = 'closed_won') as deals,
             coalesce(sum(value_inr) filter (where status = 'closed_won'), 0) as value_inr
      from public.connections group by 1) m), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(c order by c.connections desc) from (
      select cat.name as category, cat.name_hi as category_hi,
             count(*) as connections,
             count(*) filter (where status = 'closed_won') as deals,
             coalesce(sum(value_inr) filter (where status = 'closed_won'), 0) as value_inr
      from public.connections x join public.categories cat on cat.slug = x.category
      group by cat.name, cat.name_hi) c), '[]'::jsonb),
    'top_helpers', coalesce((select jsonb_agg(h order by h.helped desc) from (
      select p.id, p.name, count(distinct x.asker_id) as helped
      from public.connections x join public.profiles p on p.id = x.helper_id
      where x.status in ('talking', 'closed_won') and p.show_on_leaderboard
      group by p.id, p.name order by helped desc limit 10) h), '[]'::jsonb)
  );
end $$;
revoke execute on function public.impact_summary from public, anon;
grant execute on function public.impact_summary to authenticated;

-- "Used by N colleagues" + recommendations for a listing. No ₹ figures.
create function public.listing_recommendations(lid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Sign in required'; end if;
  return jsonb_build_object(
    'used_by', (select count(distinct asker_id) from public.connections
                where listing_id = lid and status = 'closed_won'),
    'recs', coalesce((select jsonb_agg(r order by r.at desc) from (
      select p.id as asker_id, p.name, x.testimonial, x.closed_at as at
      from public.connections x join public.profiles p on p.id = x.asker_id
      where x.listing_id = lid and x.status = 'closed_won' and x.recommend) r), '[]'::jsonb));
end $$;
revoke execute on function public.listing_recommendations from public, anon;
grant execute on function public.listing_recommendations to authenticated;

-- Earned badges, worked out from activity.
create function public.user_badges(uid uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare b text[] := '{}';
begin
  if (select auth.uid()) is null then raise exception 'Sign in required'; end if;
  if exists (select 1 from public.connections where helper_id = uid and status = 'closed_won') then
    b := array_append(b, 'first_deal'); end if;
  if (select count(distinct asker_id) from public.connections
      where helper_id = uid and status in ('talking', 'closed_won')) >= 10 then
    b := array_append(b, 'helped_10'); end if;
  if (select count(*) from public.replies where author_id = uid) >= 10 then
    b := array_append(b, 'expert_answerer'); end if;
  if exists (select 1 from public.listings where owner_id = uid and created_at < '2027-01-18') then
    b := array_append(b, 'early_bird'); end if;
  if uid = (select helper_id from public.connections
            where created_at > now() - interval '30 days' and helper_id is not null
            group by helper_id having count(*) >= 3 order by count(*) desc limit 1) then
    b := array_append(b, 'top_connector'); end if;
  return b;
end $$;
revoke execute on function public.user_badges from public, anon;
grant execute on function public.user_badges to authenticated;

grant execute on all functions in schema public to service_role;

-- ───────────────────────── categories ─────────────────────────

insert into public.categories (slug, name, name_hi) values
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
