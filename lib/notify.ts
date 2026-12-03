import 'server-only'
import * as webpush from 'web-push'
import { adminDb } from './supabase'

const appUrl = () => process.env.APP_URL ?? 'http://localhost:3000'

if (process.env.VAPID_PRIVATE_KEY && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) {
  webpush.setVapidDetails(
    'mailto:' + (process.env.EMAIL_FROM?.match(/<(.+)>/)?.[1] ?? 'network@tsbi.in'),
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  )
}

/** Sends one email. Without EMAIL_API_KEY (local dev) it prints to the console instead. */
export async function sendEmail(to: string, subject: string, text: string) {
  if (!process.env.EMAIL_API_KEY) {
    console.log(`\n[email] to=${to}\n[email] subject=${subject}\n${text}\n`)
    return
  }
  // Resend-compatible API (Vercel Marketplace email integration). Swap the URL/body for another provider.
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.EMAIL_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, text }),
  })
  if (!res.ok) console.error('email failed', res.status, await res.text())
}

/**
 * Alerts people: a bell row (live via Realtime), a web push to each of their devices,
 * and optionally an email. Never throws: an alert failing must not fail the action that caused it.
 */
export async function notify(
  userIds: string[],
  n: { kind: string; body: string; link: string },
  opts: { bell?: boolean; email?: { subject: string; text: string } } = {},
) {
  const ids = [...new Set(userIds)].filter(Boolean)
  if (!ids.length) return
  const sb = adminDb()
  try {
    if (opts.bell !== false) {
      await sb.from('notifications').insert(ids.map((user_id) => ({ user_id, ...n })))
    }

    const { data: subs } = await sb.from('push_subscriptions').select('*').in('user_id', ids)
    const payload = JSON.stringify({ title: 'TSBI Network', body: n.body, url: n.link })
    await Promise.all(
      (subs ?? []).map(async (s) => {
        if (!process.env.VAPID_PRIVATE_KEY) return console.log(`[push] to=${s.user_id} ${n.body}`)
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload)
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode
          if (code === 404 || code === 410) await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
          else console.error('push failed', code)
        }
      }),
    )

    if (opts.email) {
      const { data: people } = await sb.from('profiles').select('email').in('id', ids)
      const text = `${opts.email.text}\n\nOpen: ${appUrl()}${n.link}\n\n— TSBI Network`
      for (const p of people ?? []) await sendEmail(p.email, opts.email.subject, text)
    }
  } catch (e) {
    console.error('notify failed', e)
  }
}
