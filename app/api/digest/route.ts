import { handleSchedule } from '@vercel/schedules'
import { adminDb } from '@/lib/supabase'
import { sendEmail } from '@/lib/notify'
import { asLang, inr, t } from '@/lib/i18n'

// Monday 9:00 IST (vercel.json). A private function target: on Vercel only the scheduler can call it.
// ponytail: locally `next dev` serves it like any route; it only ever runs on Vercel in production.
export const POST = handleSchedule(async ({ scheduledAt }) => {
  // After an outage Vercel replays missed runs; a digest that's hours late is noise.
  if (Date.now() - scheduledAt.getTime() > 6 * 36e5) return

  const db = adminDb()
  const since = new Date(Date.now() - 7 * 864e5).toISOString()
  const app = process.env.APP_URL ?? 'http://localhost:3000'
  const [{ data: people }, { data: active }, { data: open }, { data: wins }] = await Promise.all([
    db.from('profiles').select('id, email, lang').eq('digest_opt_out', false).neq('name', ''),
    db.from('listings').select('id, title, category, owner_id, created_at').eq('is_active', true),
    db.from('requests').select('id, title, category, requester_id').eq('status', 'open').gte('created_at', since).order('created_at', { ascending: false }),
    db.from('connections').select('value_inr').eq('status', 'closed_won').gte('closed_at', since),
  ])
  const fresh = (active ?? []).filter((l) => l.created_at >= since).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const deals = wins?.length ?? 0
  const value = (wins ?? []).reduce((s, w) => s + (w.value_inr ?? 0), 0)

  for (const p of people ?? []) {
    const lang = asLang(p.lang)
    const myCats = new Set((active ?? []).filter((l) => l.owner_id === p.id).map((l) => l.category))
    const reqs = (open ?? []).filter((r) => r.requester_id !== p.id && myCats.has(r.category)).slice(0, 5)
    const news = fresh.filter((l) => l.owner_id !== p.id).slice(0, 8)
    if (!deals && !reqs.length && !news.length) continue

    const parts = [
      deals ? t(lang, 'digest_wins', { deals, value: inr(value) }) : '',
      reqs.length ? `${t(lang, 'digest_requests')}\n${reqs.map((r) => `- ${r.title}: ${app}/requests/${r.id}`).join('\n')}` : '',
      news.length ? `${t(lang, 'digest_new')}\n${news.map((l) => `- ${l.title}: ${app}/l/${l.id}`).join('\n')}` : '',
      t(lang, 'digest_off', { url: `${app}/me` }),
    ]
    try {
      await sendEmail(p.email, t(lang, 'digest_subject'), parts.filter(Boolean).join('\n\n'))
    } catch (e) {
      console.error('digest email failed', p.id, e)
    }
    // ponytail: Outlook allows 30 emails a minute, so ~140 digests fit in one 5-minute run.
    // Past that, add a second schedule for the rest or move to a transactional email service.
    if (process.env.MAIL_PROVIDER) await new Promise((r) => setTimeout(r, 2100))
  }
})
