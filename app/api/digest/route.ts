import { handleSchedule } from '@vercel/schedules'
import { sql } from '@/lib/db'
import { queueEmails } from '@/lib/notify'
import { asLang, inr, t } from '@/lib/i18n'

// Monday 9:00 IST (vercel.json). A private function target: on Vercel only the scheduler can call it.
// ponytail: locally `next dev` serves it like any route; it only ever runs on Vercel in production.
export const POST = handleSchedule(async ({ scheduledAt }) => {
  // After an outage Vercel replays missed runs; a digest that's hours late is noise.
  if (Date.now() - scheduledAt.getTime() > 6 * 36e5) return

  const since = new Date(Date.now() - 7 * 864e5).toISOString()
  const app = process.env.APP_URL ?? 'http://localhost:3000'
  const [people, active, open, wins, offers, insights] = await Promise.all([
    sql<{ id: string; email: string; lang: string }>`select id, email, lang from profiles where not digest_opt_out and name <> ''`,
    sql<{ id: string; title: string; category: string; owner_id: string; created_at: string }>`
      select id, title, category, owner_id, created_at from listings where is_active`,
    sql<{ id: string; title: string; category: string; requester_id: string }>`
      select id, title, category, requester_id from requests
      where status = 'open' and type <> 'discussion' and created_at >= ${since} order by created_at desc`,
    sql<{ value_inr: number | null }>`select value_inr from connections where status = 'closed_won' and closed_at >= ${since}`,
    sql<{ id: string; title: string; offer: string; owner_id: string }>`select id, title, offer, owner_id from listing_cards
      where is_active and offer is not null and offer_set_at >= ${since} order by offer_set_at desc limit 20`,
    // Each lister's week: colleagues' views and new chats across their listings.
    sql<{ owner_id: string; views: number; chats: number }>`select o.owner_id,
        coalesce((select sum(v.views) from listing_views v join listings x on x.id = v.listing_id
          where x.owner_id = o.owner_id and v.day > ist_today() - 7), 0)::int as views,
        (select count(*) from connections c join listings x on x.id = c.listing_id
          where x.owner_id = o.owner_id and c.created_at >= ${since})::int as chats
      from (select distinct owner_id from listings where is_active) o`,
  ])
  const weekOf = Object.fromEntries(insights.map((i) => [i.owner_id, i]))
  const fresh = active.filter((l) => l.created_at >= since).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const deals = wins.length
  const value = wins.reduce((s, w) => s + (w.value_inr ?? 0), 0)

  const digests: { to: string; subject: string; text: string }[] = []
  for (const p of people) {
    const lang = asLang(p.lang)
    const myCats = new Set(active.filter((l) => l.owner_id === p.id).map((l) => l.category))
    const reqs = open.filter((r) => r.requester_id !== p.id && myCats.has(r.category)).slice(0, 5)
    const news = fresh.filter((l) => l.owner_id !== p.id).slice(0, 8)
    const newOffers = offers.filter((o) => o.owner_id !== p.id).slice(0, 6)
    const week = weekOf[p.id]
    const hasWeek = Boolean(week && (week.views || week.chats))
    if (!deals && !reqs.length && !news.length && !newOffers.length && !hasWeek) continue

    const parts = [
      deals ? t(lang, 'digest_wins', { deals, value: inr(value) }) : '',
      reqs.length ? `${t(lang, 'digest_requests')}\n${reqs.map((r) => `- ${r.title}: ${app}/requests/${r.id}`).join('\n')}` : '',
      news.length ? `${t(lang, 'digest_new')}\n${news.map((l) => `- ${l.title}: ${app}/l/${l.id}`).join('\n')}` : '',
      newOffers.length ? `${t(lang, 'digest_offers')}\n${newOffers.map((o) => `- ${o.title}: ${o.offer} (${app}/l/${o.id})`).join('\n')}` : '',
      hasWeek ? t(lang, 'digest_insights', { views: week.views, chats: week.chats }) : '',
      t(lang, 'digest_off', { url: `${app}/me` }),
    ]
    digests.push({ to: p.email, subject: t(lang, 'digest_subject'), text: parts.filter(Boolean).join('\n\n') })
  }
  // The queue spreads these under Outlook's per-minute limit, so any number of people works.
  await queueEmails(digests)
  await sql`delete from email_outbox where sent_at < now() - interval '30 days'`
})
