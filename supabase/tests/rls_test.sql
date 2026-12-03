-- Security and logic checks. Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

-- People: A lists jewellery, B is a customer, C is a bystander, D is the admin.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'a@tsbi.in', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'b@tsbi.in', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'c@tsbi.in', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000d', 'd@tsbi.in', 'authenticated', 'authenticated');
update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-00000000000d';
update public.profiles set name = 'Asha' where id = '00000000-0000-0000-0000-00000000000a';

select throws_ok(
  $$insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 'x@gmail.com', 'authenticated', 'authenticated')$$,
  'P0001', 'Only TSBI email addresses can join', 'outside email is blocked');
select is((select count(*) from public.profiles where email like '%@tsbi.in' and id::text like '00000000-0000-0000-0000-00000000000_'), 4::bigint, 'company signups get a profile');
select throws_ok(
  $$insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 'x@tsbi.in.example.com', 'authenticated', 'authenticated')$$,
  'P0001', 'Only TSBI email addresses can join', 'lookalike domain is blocked');
select throws_ok(
  $$insert into auth.users (id, phone, aud, role) values (gen_random_uuid(), '919800000000', 'authenticated', 'authenticated')$$,
  'P0001', 'Only TSBI email addresses can join', 'an account without an email is blocked');
select throws_ok(
  $$update auth.users set email = 'a@gmail.com' where id = '00000000-0000-0000-0000-00000000000a'$$,
  'P0001', 'Only TSBI email addresses can join', 'nobody can move their account to an outside email');
select lives_ok(
  $$update auth.users set email = 'a.new@tsbi.in' where id = '00000000-0000-0000-0000-00000000000a'$$,
  'moving to another TSBI address is fine');

-- Fixed rows created as postgres
insert into public.listings (id, owner_id, kind, title, category, description, city, consent_confirmed)
values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
        'family', 'Family silver jewellery', 'jewellery', 'Handmade silver anklets and rings', 'Pune', true);
select throws_ok(
  $$insert into public.listings (owner_id, kind, title, category) values
    ('00000000-0000-0000-0000-00000000000a', 'family', 'No consent', 'jewellery')$$,
  '23514', null, 'family listing needs consent');
insert into public.connections (id, asker_id, helper_id, listing_id, category) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b',
   '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'jewellery');
insert into public.notifications (user_id, kind, body, link) values
  ('00000000-0000-0000-0000-00000000000a', 'request', 'New jewellery request', '/requests');

-- ── as A (lister)
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select lives_ok(
  $$insert into public.listings (owner_id, kind, title, category) values
    ('00000000-0000-0000-0000-00000000000a', 'expertise', 'Aquarium & fish care', 'pets')$$,
  'A can create a listing');
select throws_ok(
  $$insert into public.listings (owner_id, kind, title, category, checked) values
    ('00000000-0000-0000-0000-00000000000a', 'business', 'Self-checked', 'other', true)$$,
  '42501', null, 'A cannot create an already-Checked listing');
select throws_ok(
  $$update public.listings set checked = true where id = '10000000-0000-0000-0000-000000000001'$$,
  'P0001', 'Only admins can change the Checked badge', 'A cannot give herself the Checked badge');
select throws_ok(
  $$update public.connections set recommend = true where id = '20000000-0000-0000-0000-000000000001'$$,
  'P0001', 'Only the person who was helped can recommend', 'the helper cannot recommend herself');
select is((select count(*) from public.notifications), 1::bigint, 'A sees her own notification');

-- ── as B (customer)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
update public.listings set title = 'hacked' where id = '10000000-0000-0000-0000-000000000001';
select is((select title from public.listings where id = '10000000-0000-0000-0000-000000000001'),
  'Family silver jewellery', 'B cannot edit A''s listing');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('listing-photos', '00000000-0000-0000-0000-00000000000a/x.jpg')$$,
  '42501', null, 'B cannot write into A''s photo folder');
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('listing-photos', '00000000-0000-0000-0000-00000000000b/me.jpg')$$,
  'B can write into her own photo folder');
select throws_ok(
  $$update public.profiles set is_admin = true where id = '00000000-0000-0000-0000-00000000000b'$$,
  '42501', null, 'B cannot make herself admin');
select lives_ok(
  $$insert into public.connections (asker_id, helper_id, category) values
    ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', 'other')$$,
  'B can start a connection');
select throws_ok(
  $$insert into public.connections (asker_id, helper_id, category, status, value_inr) values
    ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', 'other', 'closed_won', 999999)$$,
  '42501', null, 'B cannot create a connection that is already a closed deal');
select lives_ok(
  $$insert into public.messages (connection_id, sender_id, body) values
    ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Hi, do you have toe rings?')$$,
  'B can message in her chat');
select throws_ok(
  $$insert into public.messages (connection_id, sender_id, body) values
    ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'fake')$$,
  '42501', null, 'B cannot send as A');
select lives_ok(
  $$insert into public.saves (listing_id) values ('10000000-0000-0000-0000-000000000001')$$, 'B can save a listing');
update public.connections
  set status = 'closed_won', value_inr = 20000, saved_inr = 2000, recommend = true, testimonial = 'Lovely work'
  where id = '20000000-0000-0000-0000-000000000001';
select isnt((select closed_at from public.connections where id = '20000000-0000-0000-0000-000000000001'), null,
  'B closes the deal and closed_at is set');

-- ── as C (bystander)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}';
select is((select count(*) from public.connections where id = '20000000-0000-0000-0000-000000000001'), 0::bigint,
  'C cannot see the A-B connection');
select is((select count(*) from public.messages), 0::bigint, 'C cannot read the A-B chat');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('chat-files', '20000000-0000-0000-0000-000000000001/q.pdf')$$,
  '42501', null, 'C cannot upload into the A-B chat');
select is((select count(*) from public.saves), 0::bigint, 'C cannot see B''s saves');
select is((select count(*) from public.notifications), 0::bigint, 'C cannot see A''s notifications');
select is((public.impact_summary() -> 'totals' ->> 'deals')::int, 1, 'impact counts the closed deal');
select is((public.impact_summary() -> 'totals' ->> 'value_inr')::int, 20000, 'impact sums the deal value');
select is((public.listing_recommendations('10000000-0000-0000-0000-000000000001') ->> 'used_by')::int, 1,
  'listing shows used by 1 colleague');
select ok(public.listing_recommendations('10000000-0000-0000-0000-000000000001')::text not like '%20000%',
  'recommendations never expose ₹ figures');
select ok('first_deal' = any(public.user_badges('00000000-0000-0000-0000-00000000000a')), 'A earns First deal');
select ok(exists(select 1 from public.search_all('silver') where kind = 'listing' and id = '10000000-0000-0000-0000-000000000001'),
  'keyword search finds the listing');

-- ── as D (admin)
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000d","role":"authenticated"}';
select is((select count(*) from public.connections where id = '20000000-0000-0000-0000-000000000001'), 1::bigint,
  'admin sees the connection status');
select is((select count(*) from public.messages), 0::bigint, 'admin cannot read chats');

-- ── account deletion keeps the totals, drops the person
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select is((select count(*) from public.listings where owner_id = '00000000-0000-0000-0000-00000000000a'), 0::bigint,
  'deleting A removes her listings');
select is((select helper_id from public.connections where id = '20000000-0000-0000-0000-000000000001'), null,
  'the deal stays, with her name removed');

select * from finish();
rollback;
