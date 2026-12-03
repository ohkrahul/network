-- Referrals (BNI-style "referral slips") and live group rooms.

-- ───────────────────────── referrals ─────────────────────────
create table referrals (
  id bigint generated always as identity primary key,
  referrer_id uuid not null references profiles(id) on delete cascade,
  to_id uuid not null references profiles(id) on delete cascade,
  listing_id uuid not null references listings(id) on delete cascade,
  note text not null default '' check (char_length(note) <= 280),
  created_at timestamptz not null default now(),
  unique (referrer_id, to_id, listing_id),
  check (referrer_id <> to_id)
);
create index referrals_to_idx on referrals (to_id, listing_id);

create function referral_rules() returns trigger language plpgsql as $$
begin
  if exists (select 1 from listings where id = new.listing_id and owner_id = new.to_id) then
    raise exception 'cannot refer a listing to its own owner';
  end if;
  return new;
end $$;
create trigger referrals_rules before insert on referrals for each row execute function referral_rules();

-- A chat, WhatsApp or call with a listing within 60 days of being referred to it credits the referrer.
alter table connections add column referred_by uuid references profiles(id) on delete set null;
create index connections_referred_idx on connections (referred_by) where referred_by is not null;

create function credit_referral() returns trigger language plpgsql as $$
begin
  if new.listing_id is not null and new.referred_by is null then
    new.referred_by := (select referrer_id from referrals
      where to_id = new.asker_id and listing_id = new.listing_id and created_at > now() - interval '60 days'
      order by created_at desc limit 1);
  end if;
  return new;
end $$;
create trigger connections_referral before insert on connections for each row execute function credit_referral();

-- ───────────────────────── rooms ─────────────────────────
create table rooms (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 2 and 60),
  name_hi text not null default '',
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
insert into rooms (slug, name, name_hi) values
  ('general', 'General', 'सामान्य'),
  ('buy-sell', 'Buy and sell', 'ख़रीदें और बेचें'),
  ('recommendations', 'Recommendations', 'सुझाव');

create table room_messages (
  id bigint generated always as identity primary key,
  room text not null references rooms(slug) on delete cascade,
  sender_id uuid not null references profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index room_messages_room_idx on room_messages (room, id desc);
create index room_messages_sender_idx on room_messages (sender_id, created_at desc);

-- Slow mode: one message every 3 seconds per person, and nothing in an archived room.
create function room_message_rules() returns trigger language plpgsql as $$
begin
  perform pg_advisory_xact_lock(hashtext('room:' || new.sender_id::text)); -- two sends at once take turns
  if (select archived from rooms where slug = new.room) then
    raise exception 'room is archived';
  end if;
  if exists (select 1 from room_messages where sender_id = new.sender_id and created_at > now() - interval '3 seconds') then
    raise exception 'slow mode: one message every 3 seconds';
  end if;
  return new;
end $$;
create trigger room_messages_rules before insert on room_messages for each row execute function room_message_rules();

-- ───────────────────────── impact and badges count referrals ─────────────────────────
create or replace function impact_summary() returns jsonb language sql stable as $$
  select jsonb_build_object(
    'totals', (select jsonb_build_object(
      'people_listed', (select count(distinct owner_id) from listings where is_active),
      'listings', (select count(*) from listings where is_active),
      'requests', (select count(*) from requests where type = 'need'),
      'questions', (select count(*) from requests where type = 'question'),
      'answers', (select count(*) from replies),
      'referrals', (select count(*) from referrals),
      'referred_deals', count(*) filter (where status = 'closed_won' and referred_by is not null),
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
  if (select count(*) from connections where referred_by = uid) >= 3 then
    b := array_append(b, 'referrer'); end if;
  if exists (select 1 from listings where owner_id = uid and created_at < '2027-01-18') then
    b := array_append(b, 'early_bird'); end if;
  if uid = (select helper_id from connections
            where created_at > now() - interval '30 days' and helper_id is not null
            group by helper_id having count(*) >= 3 order by count(*) desc limit 1) then
    b := array_append(b, 'top_connector'); end if;
  return b;
end $$;
