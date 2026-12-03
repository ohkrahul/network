import 'server-only'
import * as webpush from 'web-push'
import nodemailer, { type Transporter } from 'nodemailer'
import { send } from '@vercel/queue'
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

const OUTLOOK_PER_MINUTE = 25 // Outlook allows 30 a minute; keep a margin

/**
 * Queues emails: each is written to email_outbox, then its id goes on the "emails" queue, spread
 * at OUTLOOK_PER_MINUTE so a large batch (the digest) never trips the mailbox's limit. The worker
 * (app/api/queues/email) sends it. Off Vercel there is no queue, so they are delivered right here.
 */
export async function queueEmails(list: { to: string; subject: string; text: string }[]) {
  const mail = list.filter((m) => m.to.toLowerCase().endsWith('@tsbi.in'))
  if (!mail.length) return
  const rows = await sql<{ id: string }>`insert into email_outbox (to_email, subject, body)
    select * from unnest(${mail.map((m) => m.to)}::text[], ${mail.map((m) => m.subject)}::text[], ${mail.map((m) => m.text)}::text[])
    returning id`
  for (const [i, { id }] of rows.entries()) {
    try {
      if (!process.env.VERCEL) throw new Error('no queue outside Vercel')
      await send('emails', { id }, { delaySeconds: Math.floor(i / OUTLOOK_PER_MINUTE) * 60, idempotencyKey: id })
    } catch (e) {
      if (process.env.VERCEL) console.error('queue send failed, delivering directly', e)
      await deliverEmail(id).catch((err) => console.error('email failed', id, err))
    }
  }
}

/** Sends one outbox row, once. Throws on SMTP failure so the queue retries it later. */
export async function deliverEmail(id: string) {
  const [m] = await sql<{ to_email: string; subject: string; body: string }>`
    update email_outbox set attempts = attempts + 1 where id = ${id} and sent_at is null returning to_email, subject, body`
  if (!m) return // already sent (a repeated delivery) or not ours
  try {
    await sendEmail(m.to_email, m.subject, m.body)
  } catch (e) {
    await sql`update email_outbox set last_error = ${String(e).slice(0, 500)} where id = ${id}`
    throw e
  }
  await sql`update email_outbox set sent_at = now(), last_error = null where id = ${id}`
}

/**
 * Alerts people: a bell row (picked up by the app's polling), a web push to each of their devices,
 * and optionally an email. Never throws: an alert failing must not fail the action that caused it.
 */
export async function notify(
  userIds: string[],
  n: { kind: string; body: string; link: string; actor?: string },
  opts: { bell?: boolean; email?: { subject: string; text: string } } = {},
) {
  const ids = [...new Set(userIds)].filter(Boolean)
  if (!ids.length) return
  try {
    if (opts.bell !== false) {
      await sql`insert into notifications (user_id, kind, body, link, actor_id)
        select u, ${n.kind}, ${n.body}, ${n.link}, ${n.actor ?? null}::uuid from unnest(${ids}::uuid[]) u`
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
      await queueEmails(people.map((p) => ({ to: p.email, subject: opts.email!.subject, text })))
    }
  } catch (e) {
    console.error('notify failed', e)
  }
}
