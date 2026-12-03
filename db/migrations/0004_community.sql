-- Community: needs, questions and discussions on one board (Quora / Viva Engage style).
-- Helpful votes, a best answer chosen by the asker, following a post, "ask a colleague".

-- ───────────────────────── post types ─────────────────────────
alter table requests
  add column type text not null default 'need' check (type in ('need', 'question', 'discussion')),
  add column best_reply_id uuid references replies(id) on delete set null;
-- Only a need has urgency or a budget.
alter table requests add constraint requests_need_fields
  check (type = 'need' or (urgency = 'anytime' and budget_inr is null));
create index requests_type_created_idx on requests (type, created_at desc);

-- The best answer has to be an answer on the same post.
create function best_reply_same_post() returns trigger language plpgsql as $$
begin
  if new.best_reply_id is not null
     and not exists (select 1 from replies where id = new.best_reply_id and request_id = new.id) then
    raise exception 'best answer must be an answer on this post';
  end if;
  return new;
end $$;
create trigger requests_best_reply before update of best_reply_id on requests
  for each row execute function best_reply_same_post();

-- ───────────────────────── Helpful votes ─────────────────────────
create table reply_votes (
  user_id uuid not null references profiles(id) on delete cascade,
  reply_id uuid not null references replies(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, reply_id)
);
create index reply_votes_reply_idx on reply_votes (reply_id);

create function no_self_vote() returns trigger language plpgsql as $$
begin
  if exists (select 1 from replies where id = new.reply_id and author_id = new.user_id) then
    raise exception 'cannot mark your own answer helpful';
  end if;
  return new;
end $$;
create trigger reply_votes_no_self before insert on reply_votes for each row execute function no_self_vote();

-- ───────────────────────── following ─────────────────────────
create table request_follows (
  user_id uuid not null references profiles(id) on delete cascade,
  request_id uuid not null references requests(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, request_id)
);
create index request_follows_request_idx on request_follows (request_id);
-- Askers and everyone who answered already follow what they took part in.
insert into request_follows (user_id, request_id) select requester_id, id from requests on conflict do nothing;
insert into request_follows (user_id, request_id) select distinct author_id, request_id from replies on conflict do nothing;

-- Who caused an alert (for "ask a colleague": at most 3 per person per post).
alter table notifications add column actor_id uuid references profiles(id) on delete set null;
create index notifications_ask_idx on notifications (link, actor_id) where kind = 'ask';

-- ───────────────────────── search: label posts by type ─────────────────────────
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

-- ───────────────────────── impact: needs and questions apart ─────────────────────────
create or replace function impact_summary() returns jsonb language sql stable as $$
  select jsonb_build_object(
    'totals', (select jsonb_build_object(
      'people_listed', (select count(distinct owner_id) from listings where is_active),
      'listings', (select count(*) from listings where is_active),
      'requests', (select count(*) from requests where type = 'need'),
      'questions', (select count(*) from requests where type = 'question'),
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

-- ───────────────────────── badges: expert = answers others found helpful ─────────────────────────
create or replace function user_badges(uid uuid) returns text[] language plpgsql stable as $$
declare b text[] := '{}';
begin
  if exists (select 1 from connections where helper_id = uid and status = 'closed_won') then
    b := array_append(b, 'first_deal'); end if;
  if (select count(distinct asker_id) from connections
      where helper_id = uid and status in ('talking', 'closed_won')) >= 10 then
    b := array_append(b, 'helped_10'); end if;
  if (select count(*) from replies x where x.author_id = uid
        and (exists (select 1 from reply_votes v where v.reply_id = x.id)
             or exists (select 1 from requests r where r.best_reply_id = x.id))) >= 5 then
    b := array_append(b, 'expert_answerer'); end if;
  if exists (select 1 from listings where owner_id = uid and created_at < '2027-01-18') then
    b := array_append(b, 'early_bird'); end if;
  if uid = (select helper_id from connections
            where created_at > now() - interval '30 days' and helper_id is not null
            group by helper_id having count(*) >= 3 order by count(*) desc limit 1) then
    b := array_append(b, 'top_connector'); end if;
  return b;
end $$;
