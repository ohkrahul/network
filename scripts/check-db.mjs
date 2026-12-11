// Checks the rules the database enforces. Runs in one transaction and rolls back.
// node --env-file=.env.local scripts/check-db.mjs
import assert from 'node:assert/strict'
import pg from 'pg'

const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
await db.connect()
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]
const throws = async (name, sql, p, re) => {
  await db.query('savepoint s')
  await assert.rejects(db.query(sql, p), re, name)
  await db.query('rollback to savepoint s')
}
let n = 0
const ok = (name) => console.log(`ok ${++n} - ${name}`)

await db.query('begin')
try {
  const A = '00000000-0000-0000-0000-00000000000a'
  const B = '00000000-0000-0000-0000-00000000000b'
  const user = (id, email) =>
    db.query(`insert into "user" (id, name, email, "emailVerified") values ($1, '', $2, true)`, [id, email])
  await user(A, 'a@tsbi.in')
  await user(B, 'b@tsbi.in')

  await throws('outside email', `insert into "user" (name, email, "emailVerified") values ('', 'x@gmail.com', true)`, [], /Only TSBI/)
  await throws('lookalike', `insert into "user" (name, email, "emailVerified") values ('', 'x@tsbi.in.example.com', true)`, [], /Only TSBI/)
  ok('only @tsbi.in can sign up')
  assert.equal((await one('select count(*)::int c from profiles where id = any($1)', [[A, B]])).c, 2)
  ok('sign-up creates a profile')
  await throws('move to gmail', `update "user" set email = 'a@gmail.com' where id = $1`, [A], /Only TSBI/)
  await db.query(`update "user" set email = 'A.New@tsbi.in' where id = $1`, [A])
  assert.equal((await one('select email from profiles where id = $1', [A])).email, 'a.new@tsbi.in')
  ok('email can only move to another TSBI address, and the profile follows')
  await db.query(`insert into admin_emails (email) values ('boss@tsbi.in')`)
  await user('00000000-0000-0000-0000-0000000000ad', 'Boss@tsbi.in')
  assert.equal((await one('select is_admin from profiles where email = $1', ['boss@tsbi.in'])).is_admin, true)
  assert.equal((await one('select is_admin from profiles where id = $1', [B])).is_admin, false)
  ok('people on the admin list are admins from their first sign-in; nobody else is')

  await throws('family without consent',
    `insert into listings (owner_id, kind, title, category) values ($1, 'family', 'Mum''s silver', 'jewellery')`, [A], /check/)
  const L = (await one(
    `insert into listings (owner_id, kind, title, category, description, city, consent_confirmed, created_at)
     values ($1, 'family', 'Family silver jewellery', 'jewellery', 'anklets and toe rings', 'Ahmedabad', true, '2026-12-01') returning id`, [A])).id
  ok("someone else's business needs consent")

  const hits = async (q, city = null) =>
    (await db.query(`select id from search_all($1, null, $2) where kind = 'listing'`, [q, city])).rows.map((r) => r.id)
  assert.ok((await hits('anklet')).includes(L))
  assert.ok((await hits('silver', 'ahmedabad')).includes(L))
  assert.ok(!(await hits('silver', 'Mumbai')).includes(L))
  ok('keyword search with city filter')

  const C = (await one(
    `insert into connections (asker_id, helper_id, listing_id, category) values ($1, $2, $3, 'jewellery') returning id`, [B, A, L])).id
  await db.query(`insert into messages (connection_id, sender_id, body) values ($1, $2, 'Hello')`, [C, B])
  assert.equal((await one('select unread from my_chats($1)', [A])).unread, true)
  assert.equal((await one('select unread from my_chats($1)', [B])).unread, false)
  ok('my_chats marks unread for the receiver only')

  await db.query(`update connections set status = 'closed_won', value_inr = 20000, recommend = true, testimonial = 'Lovely work' where id = $1`, [C])
  assert.ok((await one('select closed_at from connections where id = $1', [C])).closed_at)
  ok('closing a deal stamps closed_at')

  const impact = (await one('select impact_summary() j')).j
  assert.ok(impact.totals.deals >= 1 && impact.totals.value_inr >= 20000)
  const rec = (await one('select listing_recommendations($1) j', [L])).j
  assert.equal(rec.used_by, 1)
  assert.ok(!JSON.stringify(rec).includes('20000'))
  ok('impact totals count the deal; recommendations never show ₹')

  const badges = (await one('select user_badges($1) b', [A])).b
  assert.ok(badges.includes('first_deal') && badges.includes('early_bird'))
  ok('badges: first deal, early bird')

  await db.query(`update connections set status = 'talking' where id = $1`, [C])
  assert.equal((await one('select closed_at from connections where id = $1', [C])).closed_at, null)
  ok('reopening clears closed_at')

  await throws('vouch own listing', `insert into vouches (user_id, listing_id) values ($1, $2)`, [A, L], /own listing/)
  await db.query('insert into vouches (user_id, listing_id) values ($1, $2)', [B, L])
  assert.equal((await one('select vouch_count from listing_cards where id = $1', [L])).vouch_count, 1)
  ok("vouches: one per colleague, never for your own listing")

  await db.query(`update listings set offer = '10% off', offer_until = ist_today() - 1 where id = $1`, [L])
  assert.equal((await one('select offer from listing_cards where id = $1', [L])).offer, null)
  await db.query(`update listings set offer_until = ist_today() + 3 where id = $1`, [L])
  const live = await one('select offer, offer_days_left from listing_cards where id = $1', [L])
  assert.equal(live.offer, '10% off'); assert.equal(live.offer_days_left, 3)
  await throws('13 catalogue items', `update listings set items = (select jsonb_agg(jsonb_build_object('name', g)) from generate_series(1, 13) g) where id = $1`, [L], /check/)
  await db.query(`update listings set items = '[{"name": "Pooja thali set", "price_inr": 4500}]' where id = $1`, [L])
  assert.ok((await hits('thali')).includes(L))
  ok('offers end on their date; catalogue (max 12) is searchable')

  await throws('script link', `update listings set website = 'javascript:alert(1)' where id = $1`, [L], /check/)
  await throws('social not a web address', `update listings set socials = '{"https://instagram.com/a","data:x"}' where id = $1`, [L], /check/)
  await throws('four socials', `update listings set socials = '{"https://a.in","https://b.in","https://c.in","https://d.in"}' where id = $1`, [L], /check/)
  await db.query(`update listings set business_name = 'Mehta Silver House', website = 'https://mehtasilver.in/', socials = '{"https://instagram.com/mehta"}' where id = $1`, [L])
  assert.ok((await hits('mehta silver')).includes(L))
  assert.equal((await one('select business_name from listing_cards where id = $1', [L])).business_name, 'Mehta Silver House')
  ok('website and social pages are http(s) links only (3 at most); search finds the business name')

  assert.equal((await one(`insert into requests (requester_id, title, category) values ($1, 'CA for GST filing', 'finance') returning type`, [B])).type, 'need')
  await throws('question with urgency',
    `insert into requests (requester_id, title, category, type, urgency) values ($1, 'Any tips?', 'finance', 'question', 'today')`, [B], /check/)
  const Q = (await one(`insert into requests (requester_id, title, category, type) values ($1, 'Which CA do you trust?', 'finance', 'question') returning id`, [B])).id
  const Q2 = (await one(`insert into requests (requester_id, title, category, type) values ($1, 'Another question', 'finance', 'question') returning id`, [B])).id
  ok('posts are needs unless typed; only a need has urgency or a budget')
  const ans = (await one(`insert into replies (request_id, author_id, body) values ($1, $2, 'Try Mehta & Co') returning id`, [Q, A])).id
  await throws('helpful on own answer', 'insert into reply_votes (user_id, reply_id) values ($1, $2)', [A, ans], /own answer/)
  await db.query('insert into reply_votes (user_id, reply_id) values ($1, $2)', [B, ans])
  await throws('best answer from another post', 'update requests set best_reply_id = $1 where id = $2', [ans, Q2], /this post/)
  await db.query('update requests set best_reply_id = $1 where id = $2', [ans, Q])
  await db.query('delete from replies where id = $1', [ans])
  assert.equal((await one('select best_reply_id from requests where id = $1', [Q])).best_reply_id, null)
  ok('no Helpful vote on your own answer; the best answer is from the same post and clears if deleted')
  assert.ok((await db.query(`select 1 from search_all('trust', null) where kind = 'question' and id = $1`, [Q])).rowCount)
  ok('search labels a question as a question')

  const Z = '00000000-0000-0000-0000-00000000000c'
  await user(Z, 'c@tsbi.in')
  await throws('refer to the owner', 'insert into referrals (referrer_id, to_id, listing_id) values ($1, $2, $3)', [Z, A, L], /own owner/)
  await db.query('insert into referrals (referrer_id, to_id, listing_id) values ($1, $2, $3)', [Z, B, L])
  const RC = await one(`insert into connections (asker_id, helper_id, listing_id, category) values ($1, $2, $3, 'jewellery') returning id, referred_by`, [B, A, L])
  assert.equal(RC.referred_by, Z)
  await db.query(`update connections set status = 'closed_won', value_inr = 5000 where id = $1`, [RC.id])
  assert.ok((await one('select impact_summary() j')).j.totals.referred_deals >= 1)
  ok('referrals: never to the owner; a chat within 60 days credits the referrer, and its deal counts')

  await db.query(`insert into room_messages (room, sender_id, body) values ('general', $1, 'Hello all')`, [B])
  await throws('slow mode', `insert into room_messages (room, sender_id, body) values ('general', $1, 'again')`, [B], /slow mode/)
  await db.query(`update rooms set archived = true where slug = 'buy-sell'`)
  await throws('archived room', `insert into room_messages (room, sender_id, body) values ('buy-sell', $1, 'hi')`, [Z], /archived/)
  ok('rooms: one message every 3 seconds each; an archived room takes no messages')

  const Y = 2099
  await db.query(`insert into fave_seasons (year, closes_at) values ($1, now() + interval '7 days')`, [Y])
  await throws('vote for own listing', 'insert into fave_votes (year, user_id, listing_id) values ($1, $2, $3)', [Y, A, L], /own listing/)
  const more = []
  for (const title of ['One', 'Two', 'Three'])
    more.push((await one(`insert into listings (owner_id, kind, title, category) values ($1, 'business', $2, 'food') returning id`, [A, title])).id)
  for (const id of [L, more[0], more[1]]) await db.query('insert into fave_votes (year, user_id, listing_id) values ($1, $2, $3)', [Y, B, id])
  await throws('fourth vote', 'insert into fave_votes (year, user_id, listing_id) values ($1, $2, $3)', [Y, B, more[2]], /three votes/)
  assert.ok((await one('select announce_faves($1) w', [Y])).w.includes(L))
  assert.equal((await one('select fave from listing_cards where id = $1', [L])).fave, Y)
  await throws('vote after the announcement', 'insert into fave_votes (year, user_id, listing_id) values ($1, $2, $3)', [Y, Z, more[2]], /closed/)
  ok('Faves: 3 votes each, never your own, closed once announced; winners show on cards')

  await throws('outbox outside email', `insert into email_outbox (to_email, subject, body) values ('x@gmail.com', 's', 'b')`, [], /check/)
  const O = (await one(`insert into email_outbox (to_email, subject, body) values ('b@tsbi.in', 'Hi', 'Body') returning id`)).id
  const claim = () => db.query('update email_outbox set attempts = attempts + 1 where id = $1 and sent_at is null returning id', [O])
  assert.equal((await claim()).rowCount, 1)
  await db.query('update email_outbox set sent_at = now() where id = $1', [O])
  assert.equal((await claim()).rowCount, 0)
  ok('email outbox: TSBI addresses only, and a sent email is never claimed again')

  await db.query('delete from "user" where id = $1', [A])
  assert.equal((await one('select count(*)::int c from listings where id = $1', [L])).c, 0)
  assert.equal((await one('select helper_id from connections where id = $1', [C])).helper_id, null)
  ok('deleting an account removes listings and keeps the deal without the name')

  console.log(`\nAll ${n} checks passed.`)
} finally {
  await db.query('rollback')
  await db.end()
}
