import 'server-only'
import * as webpush from 'web-push'
import nodemailer, { type Transporter } from 'nodemailer'
import { sql } from './db'

const appUrl = () => process.env.APP_URL ?? 'http://localhost:3000'

if (process.env.VAPID_PRIVATE_KEY && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) {
  webpush.setVapidDetails(
    'mailto:' + (process.env.MAIL_FROM ?? 'network@tsbi.in'),
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  )
}

/** The mailbox the app sends from: MAIL_PROVIDER=outlook | gmail. Unset (local dev) = print to the console. */
function smtp() {
  const e = process.env
  if (e.MAIL_PROVIDER === 'outlook')
    return { host: e.OUTLOOK_SMTP_HOST || 'smtp.office365.com', port: 587, requireTLS: true, auth: { user: e.OUTLOOK_SMTP_USER, pass: e.OUTLOOK_APP_PASS } }
  if (e.MAIL_PROVIDER === 'gmail') return { service: 'gmail', auth: { user: e.GMAIL_SMTP_USER, pass: e.GMAIL_APP_PASS } }
  return null
}
let mailer: Transporter | undefined

/** Sends one email. Throws on SMTP failure; callers that must not fail wrap it. */
export async function sendEmail(to: string, subject: string, text: string) {
  const config = smtp()
  if (!config) {
    console.log(`\n[email] to=${to}\n[email] subject=${subject}\n${text}\n`)
    return
  }
  mailer ??= nodemailer.createTransport(config)
  await mailer.sendMail({ from: { name: 'TSBI Network', address: process.env.MAIL_FROM! }, to, subject, text })
}

/**
 * Alerts people: a bell row (picked up by the app's polling), a web push to each of their devices,
 * and optionally an email. Never throws: an alert failing must not fail the action that caused it.
 */
export async function notify(
  userIds: string[],
  n: { kind: string; body: string; link: string },
  opts: { bell?: boolean; email?: { subject: string; text: string } } = {},
) {
  const ids = [...new Set(userIds)].filter(Boolean)
  if (!ids.length) return
  try {
    if (opts.bell !== false) {
      await sql`insert into notifications (user_id, kind, body, link)
        select u, ${n.kind}, ${n.body}, ${n.link} from unnest(${ids}::uuid[]) u`
    }

    const subs = await sql`select * from push_subscriptions where user_id = any(${ids}::uuid[])`
    const payload = JSON.stringify({ title: 'TSBI Network', body: n.body, url: n.link })
    await Promise.all(
      subs.map(async (s) => {
        if (!process.env.VAPID_PRIVATE_KEY) return console.log(`[push] to=${s.user_id} ${n.body}`)
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload)
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode
          if (code === 404 || code === 410) await sql`delete from push_subscriptions where endpoint = ${s.endpoint}`
          else console.error('push failed', code)
        }
      }),
    )

    if (opts.email) {
      const people = await sql<{ email: string }>`select email from profiles where id = any(${ids}::uuid[])`
      const text = `${opts.email.text}\n\nOpen: ${appUrl()}${n.link}\n\n— TSBI Network`
      for (const p of people) await sendEmail(p.email, opts.email.subject, text).catch((e) => console.error('email failed', e))
    }
  } catch (e) {
    console.error('notify failed', e)
  }
}
