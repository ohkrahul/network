'use server'

import { revalidatePath } from 'next/cache'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { auth } from '@/lib/auth'
import { sql } from '@/lib/db'
import { me } from '@/lib/session'
import { deleteFolder, deleteMedia, mediaEnabled, uploadTicket } from '@/lib/media'
import { draftDescription, embedText, suggestCategory } from '@/lib/ai'
import { notify } from '@/lib/notify'
import { t } from '@/lib/i18n'

// Every query here runs on the server as the app; who may do what is checked in the WHERE clauses.

export type Result = { ok: boolean; error?: string } | null

const str = (f: FormData, k: string, max = 2000) => String(f.get(k) ?? '').trim().slice(0, max)
/** "instagram.com/shop" → "https://instagram.com/shop". Empty → null. Anything that isn't an http(s) web address → false. */
function webLink(raw: string): string | null | false {
  if (!raw) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`)
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && u.href.length <= 300 ? u.href : false
  } catch {
    return false
  }
}
const rupees = (f: FormData, k: string) => {
  const v = str(f, k, 12).replace(/[^\d]/g, '')
  return v ? Math.min(Number(v), 2_000_000_000) : null
}
const KINDS = ['business', 'family', 'connect', 'expertise']
const ownMedia = (ref: unknown, uid: string): ref is string =>
  typeof ref === 'string' && /^(image|video)\/listings\//.test(ref) && ref.split('/')[2] === uid
type Item = { name: string; price_inr: number | null; note: string; photo: string | null }
/** Catalogue rows from the form: named rows only, at most 12, photos only from this person's folder. */
function parseItems(raw: string, uid: string): Item[] {
  let rows: unknown
  try {
    rows = JSON.parse(raw || '[]')
  } catch {
    return []
  }
  if (!Array.isArray(rows)) return []
  return rows
    .map((r) => ({
      name: String(r?.name ?? '').trim().slice(0, 80),
      price_inr: Number.isFinite(Number(r?.price_inr)) && String(r?.price_inr ?? '').trim() !== '' ? Math.max(0, Math.min(Math.round(Number(r.price_inr)), 2_000_000_000)) : null,
      note: String(r?.note ?? '').trim().slice(0, 160),
      photo: ownMedia(r?.photo, uid) ? (r.photo as string) : null,
    }))
    .filter((r) => r.name)
    .slice(0, 12)
}
const listingMedia = (l: { photos: string[]; items: Item[] }) => [...l.photos, ...l.items.map((i) => i.photo).filter((p): p is string => Boolean(p))]
const DATE = /^\d{4}-\d{2}-\d{2}$/
const URGENCY = ['today', 'week', 'anytime']
const TYPES = ['need', 'question', 'discussion']
const UUID = /^[0-9a-f-]{36}$/i

async function setLangCookie(lang: string) {
  ;(await cookies()).set('lang', lang === 'hi' ? 'hi' : 'en', { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
}

// ───────────── profile ─────────────

export async function saveProfile(_: Result, f: FormData): Promise<Result> {
  const { uid, lang: current } = await me({ allowIncomplete: true })
  const name = str(f, 'name', 80)
  const whatsapp = str(f, 'whatsapp', 20) || null
  const lang = str(f, 'lang') === 'hi' ? 'hi' : 'en'
  if (name.length < 2) return { ok: false, error: t(current, 'name') }
  if (whatsapp && !/^\+?[0-9 ]{8,16}$/.test(whatsapp)) return { ok: false, error: t(current, 'whatsapp') }
  await sql`update profiles set name = ${name}, department = ${str(f, 'department', 80)}, whatsapp = ${whatsapp}, lang = ${lang}
    where id = ${uid}`
  await setLangCookie(lang)
  revalidatePath('/', 'layout')
  const next = str(f, 'has_business') === 'yes' ? '/me/listing' : str(f, 'next') // sign-up: "I run a business" goes straight to listing it
  if (next.startsWith('/') && !next.startsWith('//')) redirect(next)
  return { ok: true }
}

export async function setLang(lang: 'en' | 'hi') {
  const { uid } = await me()
  await sql`update profiles set lang = ${lang === 'hi' ? 'hi' : 'en'} where id = ${uid}`
  await setLangCookie(lang)
  revalidatePath('/', 'layout')
}

export async function setPref(key: 'digest_opt_out' | 'show_on_leaderboard', value: boolean) {
  const { uid } = await me()
  if (key === 'digest_opt_out') await sql`update profiles set digest_opt_out = ${value} where id = ${uid}`
  else if (key === 'show_on_leaderboard') await sql`update profiles set show_on_leaderboard = ${value} where id = ${uid}`
  revalidatePath('/me')
}

export async function signOut() {
  await auth.api.signOut({ headers: await headers() })
  redirect('/login')
}

export async function deleteAccount(_: Result, f: FormData): Promise<Result> {
  const { uid, lang } = await me({ allowIncomplete: true })
  if (str(f, 'confirm') !== 'DELETE') return { ok: false, error: t(lang, 'delete_confirm') }
  if (mediaEnabled()) await deleteFolder(`listings/${uid}`)
  await auth.api.signOut({ headers: await headers() })
  // Cascades: sessions, profile, listings, requests, replies, saves, alerts.
  // Connections keep their totals with the name removed.
  await sql`delete from "user" where id = ${uid}`
  redirect('/login')
}

// ───────────── media uploads (signed, straight from the browser to Cloudinary) ─────────────

export async function mediaTicket(target: { chat?: string }) {
  const { uid } = await me()
  if (!mediaEnabled()) return null
  if (!target.chat) return uploadTicket(`listings/${uid}`)
  const [c] = await sql`select 1 from connections where id = ${target.chat} and ${uid} in (asker_id, helper_id)`
  return c ? uploadTicket(`chats/${target.chat}`) : null
}

// ───────────── listings ─────────────

export async function saveListing(_: Result, f: FormData): Promise<Result> {
  const { uid, lang } = await me()
  const id = str(f, 'id') || null
  const kind = str(f, 'kind')
  const title = str(f, 'title', 120)
  const description = str(f, 'description', 2000)
  const offer = str(f, 'offer', 200) || null
  let photos: string[] = []
  try {
    photos = JSON.parse(str(f, 'photos', 4000) || '[]')
  } catch {}
  // Only files this person uploaded into their own folder.
  photos = photos.filter((p) => ownMedia(p, uid)).slice(0, 3)
  const items = parseItems(str(f, 'items', 20000), uid)
  const [hours, serviceArea, priceNote] = [str(f, 'hours', 80) || null, str(f, 'service_area', 120) || null, str(f, 'price_note', 80) || null]
  const offerUntil = offer && DATE.test(str(f, 'offer_until', 10)) ? str(f, 'offer_until', 10) : null
  const businessName = str(f, 'business_name', 80) || null
  const [website, ...socialLinks] = [str(f, 'website', 300), ...f.getAll('socials').slice(0, 3).map((v) => String(v).trim().slice(0, 300))].map(webLink)
  if (website === false || socialLinks.includes(false)) return { ok: false, error: t(lang, 'f_links_bad') }
  const socials = socialLinks.filter((x): x is string => Boolean(x))

  if (!KINDS.includes(kind) || title.length < 3) return { ok: false, error: t(lang, 'f_title') }
  if (!id && f.get('rules') !== 'on') return { ok: false, error: t(lang, 'f_rules') }
  const consent = f.get('consent') === 'on'
  if ((kind === 'family' || kind === 'connect') && !consent) return { ok: false, error: t(lang, 'f_consent') }

  const embedding = await embedText(`${businessName ?? ''}\n${title}\n${description}\n${offer ?? ''}\n${items.map((i) => i.name).join(', ')}`)
  const [category, city] = [str(f, 'category', 40), str(f, 'city', 60)]
  let saved: { id: string }[]
  try {
    saved = id
      ? await sql`update listings set kind = ${kind}, title = ${title}, category = ${category}, description = ${description},
            city = ${city}, offer = ${offer}, offer_until = ${offerUntil}::date,
            offer_set_at = case when offer is distinct from ${offer} then (case when ${offer}::text is null then null else now() end) else offer_set_at end,
            photos = ${photos}, items = ${JSON.stringify(items)}::jsonb, hours = ${hours}, service_area = ${serviceArea}, price_note = ${priceNote},
            business_name = ${businessName}, website = ${website}, socials = ${socials},
            consent_confirmed = ${consent}, is_active = ${f.get('is_active') === 'on'}, embedding = coalesce(${embedding}::vector, embedding)
          where id = ${id} and owner_id = ${uid} returning id`
      : await sql`insert into listings (owner_id, kind, title, category, description, city, offer, offer_until, offer_set_at, photos, items,
            hours, service_area, price_note, business_name, website, socials, consent_confirmed, embedding)
          values (${uid}, ${kind}, ${title}, ${category}, ${description}, ${city}, ${offer}, ${offerUntil}::date, ${offer ? new Date().toISOString() : null},
            ${photos}, ${JSON.stringify(items)}::jsonb, ${hours}, ${serviceArea}, ${priceNote}, ${businessName}, ${website}, ${socials},
            ${consent}, ${embedding}::vector)
          returning id`
  } catch {
    return { ok: false, error: t(lang, 'error_generic') }
  }
  if (!saved[0]) return { ok: false, error: t(lang, 'error_generic') }
  revalidatePath('/me')
  redirect(`/l/${saved[0].id}`)
}

export async function deleteListing(id: string) {
  const { uid } = await me()
  const [gone] = await sql<{ photos: string[]; items: Item[] }>`delete from listings where id = ${id} and owner_id = ${uid} returning photos, items`
  if (gone && mediaEnabled()) after(() => deleteMedia(listingMedia(gone)))
  revalidatePath('/me')
  redirect('/me')
}

export async function draftDescriptionAction(input: { title: string; kind: string; category: string; notes: string }) {
  await me()
  return draftDescription(input)
}

export async function suggestCategoryAction(text: string) {
  await me()
  return suggestCategory(text, await sql<{ slug: string; name: string }>`select slug, name from categories`)
}

/** "Vouch": I know this business is good. The database refuses a vouch for your own listing. */
export async function toggleVouch(listingId: string, on: boolean) {
  const { uid } = await me()
  if (!UUID.test(listingId)) return
  if (on) await sql`insert into vouches (user_id, listing_id) select ${uid}, id from listings where id = ${listingId} and owner_id <> ${uid} on conflict do nothing`
  else await sql`delete from vouches where user_id = ${uid} and listing_id = ${listingId}`
  revalidatePath(`/l/${listingId}`)
}

/** One view, counted from the listing page in a colleague's browser (owners and link prefetches never count). */
export async function viewListing(listingId: string) {
  const { uid } = await me()
  if (!UUID.test(listingId)) return
  await sql`insert into listing_views (listing_id, day, views)
    select id, ist_today(), 1 from listings where id = ${listingId} and owner_id <> ${uid}
    on conflict (listing_id, day) do update set views = listing_views.views + 1`
}

export async function toggleSave(listingId: string, save: boolean) {
  const { uid } = await me()
  if (save) await sql`insert into saves (user_id, listing_id) values (${uid}, ${listingId}) on conflict do nothing`
  else await sql`delete from saves where user_id = ${uid} and listing_id = ${listingId}`
  revalidatePath('/me')
}

// ───────────── requests and public answers ─────────────

export async function postRequest(_: Result, f: FormData): Promise<Result> {
  const { uid, profile, lang } = await me()
  const title = str(f, 'title', 120)
  const details = str(f, 'details', 2000)
  const category = str(f, 'category', 40)
  const type = TYPES.includes(str(f, 'type')) ? str(f, 'type') : 'need'
  const need = type === 'need' // only a need has urgency or a budget (the database insists too)
  const urgency = need && URGENCY.includes(str(f, 'urgency')) ? str(f, 'urgency') : 'anytime'
  if (title.length < 3 || !category) return { ok: false, error: t(lang, 'r_title') }

  const embedding = await embedText(`${title}\n${details}`)
  let id: string
  try {
    ;[{ id }] = await sql`insert into requests (requester_id, type, title, details, category, city, urgency, budget_inr, embedding)
      values (${uid}, ${type}, ${title}, ${details}, ${category}, ${str(f, 'city', 60)}, ${urgency}, ${need ? rupees(f, 'budget') : null}, ${embedding}::vector)
      returning id`
    await sql`insert into request_follows (user_id, request_id) values (${uid}, ${id})`
  } catch {
    return { ok: false, error: t(lang, 'error_generic') }
  }

  // Like Justdial's "Best Deal": everyone who lists in this category hears about a need (bell and email).
  // A question reaches them by bell only; a discussion alerts nobody.
  const listers =
    type === 'discussion'
      ? []
      : await sql<{ owner_id: string }>`
          select distinct owner_id from listings where category = ${category} and is_active and owner_id <> ${uid}`
  after(() =>
    notify(
      listers.map((l) => l.owner_id),
      { kind: 'request', body: `${profile.name} ${need ? 'needs' : 'asked'}: ${title}`, link: `/requests/${id}` },
      need
        ? {
            email: {
              subject: `${urgency === 'today' ? 'Needed today' : 'New request'}: ${title}`,
              text: `${profile.name} posted a request in a category you list in.\n\n${title}\n${details}`,
            },
          }
        : {},
    ),
  )
  revalidatePath('/requests')
  redirect(`/requests/${id}`)
}

export async function closeRequest(id: string) {
  const { uid, profile } = await me()
  await sql`update requests set status = 'closed' where id = ${id} and (requester_id = ${uid} or ${profile.is_admin})`
  revalidatePath(`/requests/${id}`)
}

export async function postReply(_: Result, f: FormData): Promise<Result> {
  const { uid, profile, lang } = await me()
  const requestId = str(f, 'request_id')
  const body = str(f, 'body', 2000)
  if (!body) return { ok: false, error: t(lang, 'answer_ph') }
  if (!UUID.test(requestId)) return { ok: false, error: t(lang, 'error_generic') }
  const [req] = await sql`select requester_id, title from requests where id = ${requestId}`
  if (!req) return { ok: false, error: t(lang, 'error_generic') }
  const listingId = str(f, 'listing_id')
  const [own] = UUID.test(listingId) ? await sql`select id from listings where id = ${listingId} and owner_id = ${uid}` : []
  const embedding = await embedText(`${req.title}\n${body}`)
  await sql`insert into replies (request_id, author_id, body, listing_id, embedding)
    values (${requestId}, ${uid}, ${body}, ${own?.id ?? null}, ${embedding}::vector)`
  await sql`insert into request_follows (user_id, request_id) values (${uid}, ${requestId}) on conflict do nothing`
  // Followers hear once until they've looked: anyone with an unread alert for this post is skipped.
  // Only the person who posted also gets an email.
  const link = `/requests/${requestId}`
  const followers = (
    await sql<{ user_id: string }>`select f.user_id from request_follows f
      where f.request_id = ${requestId} and f.user_id <> ${uid}
        and not exists (select 1 from notifications n where n.user_id = f.user_id and n.link = ${link} and n.read_at is null)`
  ).map((x) => x.user_id)
  const note = { kind: 'reply', body: `${profile.name} answered: ${req.title}`, link }
  after(async () => {
    await notify(followers.filter((x) => x !== req.requester_id), note)
    if (followers.includes(req.requester_id))
      await notify([req.requester_id], note, { email: { subject: `New answer: ${req.title}`, text: `${profile.name} wrote:\n\n${body}` } })
  })
  revalidatePath(`/requests/${requestId}`)
  return { ok: true }
}

// ───────────── chats (each one is a tracked connection) ─────────────

/** Finds or creates the connection for a listing/request contact. Every contact path goes through here. */
async function ensureConnection(input: { listingId?: string; requestId?: string; helperId?: string }) {
  const { uid, profile } = await me()
  let asker: string, helper: string, category: string, title: string
  if (input.listingId && UUID.test(input.listingId)) {
    const [l] = await sql`select owner_id, category, title from listings where id = ${input.listingId} and is_active`
    if (!l || l.owner_id === uid) return
    ;[asker, helper, category, title] = [uid, l.owner_id, l.category, l.title]
  } else if (input.requestId && UUID.test(input.requestId)) {
    const [r] = await sql`select requester_id, category, title from requests where id = ${input.requestId}`
    if (!r) return
    if (r.requester_id === uid) {
      // The asker replying privately to someone who answered in public.
      if (!input.helperId || input.helperId === uid || !UUID.test(input.helperId)) return
      const [answered] = await sql`select 1 from replies where request_id = ${input.requestId} and author_id = ${input.helperId}`
      if (!answered) return
      ;[asker, helper, category, title] = [uid, input.helperId, r.category, r.title]
    } else [asker, helper, category, title] = [r.requester_id, uid, r.category, r.title]
  } else return

  const listingId = input.listingId ?? null
  const requestId = input.requestId ?? null
  const [existing] = await sql`select id from connections
    where asker_id = ${asker} and helper_id = ${helper}
      and listing_id is not distinct from ${listingId}::uuid and request_id is not distinct from ${requestId}::uuid`
  if (existing) return existing.id as string

  // The database fills referred_by when the asker was referred to this listing in the last 60 days.
  const [{ id, referred_by }] = await sql`insert into connections (asker_id, helper_id, category, listing_id, request_id)
    values (${asker}, ${helper}, ${category}, ${listingId}, ${requestId}) returning id, referred_by`
  const other = uid === asker ? helper : asker
  const body = uid === asker ? `${profile.name} wants to talk about ${title}` : `${profile.name} can help with: ${title}`
  after(async () => {
    if (requestId) await sql`update requests set status = 'matched' where id = ${requestId} and status = 'open' and type = 'need'`
    await notify([other], { kind: 'chat', body, link: `/chats/${id}` }, { email: { subject: body, text: `${body}.\n\nReply in the chat.` } })
    if (referred_by && referred_by !== uid)
      await notify([referred_by], { kind: 'referral', body: `${profile.name} got in touch about ${title}, which you referred`, link: `/l/${listingId}` })
  })
  return id as string
}

export async function startChat(input: { listingId?: string; requestId?: string; helperId?: string }) {
  const id = await ensureConnection(input)
  if (id) redirect(`/chats/${id}`)
}

/** WhatsApp / Call buttons: log the connection first so it still counts, then the browser opens the app. */
export async function logContact(listingId: string) {
  return ensureConnection({ listingId })
}

type Outgoing =
  | { kind: 'text'; body: string }
  | { kind: 'quote'; amount: number; timeline: string; body?: string }
  | { kind: 'file'; path: string; body: string }

export async function sendMessage(connectionId: string, m: Outgoing) {
  const { uid, profile } = await me()
  if (!UUID.test(connectionId)) return { ok: false }
  const [c] = await sql`select asker_id, helper_id, status, asker_read_at, helper_read_at from connections
    where id = ${connectionId} and ${uid} in (asker_id, helper_id)`
  if (!c) return { ok: false }
  const iAmAsker = c.asker_id === uid
  const other: string | null = iAmAsker ? c.helper_id : c.asker_id

  if (m.kind === 'text') {
    const body = m.body.trim().slice(0, 2000)
    if (!body) return { ok: false }
    await sql`insert into messages (connection_id, sender_id, kind, body) values (${connectionId}, ${uid}, 'text', ${body})`
  } else if (m.kind === 'quote') {
    const amount = Math.max(0, Math.min(Math.round(m.amount), 2_000_000_000))
    await sql`insert into messages (connection_id, sender_id, kind, body, quote_amount_inr, quote_timeline)
      values (${connectionId}, ${uid}, 'quote', ${(m.body ?? '').trim().slice(0, 2000)}, ${amount}, ${m.timeline.trim().slice(0, 100) || null})`
  } else {
    // Only files uploaded into this chat's own folder.
    if (!/^(image|video|raw)\/chats\//.test(m.path) || m.path.split('/')[2] !== connectionId) return { ok: false }
    await sql`insert into messages (connection_id, sender_id, kind, body, attachment_path)
      values (${connectionId}, ${uid}, 'file', ${m.body.slice(0, 200)}, ${m.path})`
  }

  const recent = await sql<{ created_at: string; sender_id: string | null }>`
    select created_at, sender_id from messages where connection_id = ${connectionId} order by id desc limit 50`
  const prev = recent[1]
  const otherHasWritten = recent.some((r) => r.sender_id === other)
  const talking = c.status === 'introduced' && otherHasWritten
  if (iAmAsker) await sql`update connections set asker_read_at = now(), status = case when ${talking} then 'talking' else status end where id = ${connectionId}`
  else await sql`update connections set helper_read_at = now(), status = case when ${talking} then 'talking' else status end where id = ${connectionId}`

  // One alert per batch: only when the other person had read everything before this message.
  const otherReadAt = iAmAsker ? c.helper_read_at : c.asker_read_at
  if (other && (!prev || Date.parse(otherReadAt) >= Date.parse(prev.created_at))) {
    const preview = m.kind === 'text' ? m.body.slice(0, 120) : m.kind === 'quote' ? `Quote: ₹${m.amount}` : 'Sent a file'
    after(() =>
      notify(
        [other],
        { kind: 'message', body: `${profile.name}: ${preview}`, link: `/chats/${connectionId}` },
        { bell: false, email: { subject: `${profile.name} messaged you`, text: preview } },
      ),
    )
  }
  return { ok: true }
}

export async function markChatRead(connectionId: string) {
  const { uid } = await me()
  if (!UUID.test(connectionId)) return
  await sql`update connections set
      asker_read_at = case when asker_id = ${uid} then now() else asker_read_at end,
      helper_read_at = case when helper_id = ${uid} then now() else helper_read_at end
    where id = ${connectionId} and ${uid} in (asker_id, helper_id)`
}

export async function acceptQuote(messageId: number) {
  const { uid, profile } = await me()
  // Only the other person in the chat can accept a quote.
  const [m] = await sql`update messages m set quote_accepted_at = now()
    from connections c
    where m.id = ${messageId} and m.kind = 'quote' and m.connection_id = c.id
      and ${uid} in (c.asker_id, c.helper_id) and m.sender_id is distinct from ${uid}
    returning m.connection_id, m.sender_id, m.quote_amount_inr`
  if (m?.sender_id) {
    const body = `${profile.name} accepted your quote of ₹${m.quote_amount_inr}`
    after(() => notify([m.sender_id], { kind: 'quote', body, link: `/chats/${m.connection_id}` }, { email: { subject: body, text: body } }))
    revalidatePath(`/chats/${m.connection_id}`) // the "Deal done" form pre-fills from the accepted quote
    const [c] = await sql<{ request_id: string | null }>`select request_id from connections where id = ${m.connection_id}`
    if (c?.request_id) revalidatePath(`/requests/${c.request_id}`) // the quote comparison panel
  }
}

export async function setOutcome(_: Result, f: FormData): Promise<Result> {
  const { uid, profile, lang } = await me()
  const id = str(f, 'connection_id')
  const status = str(f, 'status')
  if (!['talking', 'closed_won', 'closed_lost'].includes(status) || !UUID.test(id)) return { ok: false, error: t(lang, 'error_generic') }
  const [c] = await sql`select asker_id, helper_id, referred_by, status from connections where id = ${id} and ${uid} in (asker_id, helper_id)`
  if (!c) return { ok: false, error: t(lang, 'error_generic') }
  const won = status === 'closed_won'
  const [value, saved] = won ? [rupees(f, 'value'), rupees(f, 'saved')] : [null, null]
  if (c.asker_id === uid) {
    // Only the person who was helped can recommend.
    await sql`update connections set status = ${status}, value_inr = ${value}, saved_inr = ${saved},
        recommend = ${won && f.get('recommend') === 'on'}, testimonial = ${won ? str(f, 'testimonial', 280) || null : null}
      where id = ${id}`
  } else {
    await sql`update connections set status = ${status}, value_inr = ${value}, saved_inr = ${saved} where id = ${id}`
  }
  const other = c.asker_id === uid ? c.helper_id : c.asker_id
  if (won && other) {
    after(() => notify([other], { kind: 'deal', body: `${profile.name} marked your chat as a deal done`, link: `/chats/${id}` }))
  }
  if (won && c.status !== 'closed_won' && c.referred_by && c.referred_by !== uid) {
    after(() => notify([c.referred_by], { kind: 'referral', body: `Thanks to your referral, ${profile.name} closed a deal`, link: '/impact' }))
  }
  revalidatePath(`/chats/${id}`)
  revalidatePath('/', 'layout')
  return { ok: true }
}

const REPORTABLE = /^\/(?:chats\/([0-9a-f-]{36})|requests\/[0-9a-f-]{36}(#reply-[0-9a-f-]{36})?|rooms\/[a-z0-9-]{2,40}(#m-\d+))$/i

/** Report a chat (only someone in it), a post, an answer or a room message to the concierge. */
export async function reportContent(_: Result, f: FormData): Promise<Result> {
  const { uid, profile, lang } = await me()
  const link = str(f, 'link', 120)
  const reason = str(f, 'reason', 1000)
  if (!reason) return { ok: false, error: t(lang, 'report_ph') }
  const m = REPORTABLE.exec(link)
  if (!m) return { ok: false, error: t(lang, 'error_generic') }
  if (m[1]) {
    const [c] = await sql`select 1 from connections where id = ${m[1]} and ${uid} in (asker_id, helper_id)`
    if (!c) return { ok: false, error: t(lang, 'error_generic') }
  }
  const what = m[1] ? 'a chat' : m[2] ? 'an answer' : m[3] ? 'a room message' : 'a post'
  const admins = await sql<{ id: string }>`select id from profiles where is_admin`
  after(() =>
    notify(
      admins.map((a) => a.id),
      { kind: 'report', body: `${profile.name} reported ${what}: ${reason}`, link, actor: uid },
      { email: { subject: `TSBI Network: ${what} was reported`, text: `${profile.name} wrote:\n\n${reason}` } },
    ),
  )
  return { ok: true }
}

// ───────────── community: follow, Helpful, best answer, ask a colleague ─────────────

export async function toggleFollow(requestId: string, on: boolean) {
  const { uid } = await me()
  if (!UUID.test(requestId)) return
  if (on) await sql`insert into request_follows (user_id, request_id) values (${uid}, ${requestId}) on conflict do nothing`
  else await sql`delete from request_follows where user_id = ${uid} and request_id = ${requestId}`
  revalidatePath(`/requests/${requestId}`)
}

export async function voteReply(replyId: string, on: boolean) {
  const { uid } = await me()
  if (!UUID.test(replyId)) return
  const [x] = await sql`select request_id from replies where id = ${replyId}`
  if (!x) return
  // The database refuses a vote on your own answer.
  if (on) await sql`insert into reply_votes (user_id, reply_id) values (${uid}, ${replyId}) on conflict do nothing`.catch(() => {})
  else await sql`delete from reply_votes where user_id = ${uid} and reply_id = ${replyId}`
  revalidatePath(`/requests/${x.request_id}`)
}

/** The person who posted (or an admin) picks the best answer; the database checks it's on this post. */
export async function setBestReply(requestId: string, replyId: string | null) {
  const { uid, profile } = await me()
  if (!UUID.test(requestId) || (replyId && !UUID.test(replyId))) return
  const [r] = await sql`update requests set best_reply_id = ${replyId}
    where id = ${requestId} and (requester_id = ${uid} or ${profile.is_admin}) returning title`.catch(() => [])
  if (r && replyId) {
    const [a] = await sql`select author_id from replies where id = ${replyId}`
    if (a && a.author_id !== uid)
      after(() => notify([a.author_id], { kind: 'best', body: `${profile.name} picked your answer as the best: ${r.title}`, link: `/requests/${requestId}` }))
  }
  revalidatePath(`/requests/${requestId}`)
}

/** Point a colleague at a question: at most 3 per person per post, and nobody is asked twice. */
export async function askColleague(requestId: string, f: FormData) {
  const { uid, profile } = await me()
  const to = str(f, 'to')
  if (!UUID.test(requestId) || !UUID.test(to) || to === uid) return
  const link = `/requests/${requestId}`
  const [[r], [{ mine, asked }]] = await Promise.all([
    sql`select title from requests where id = ${requestId} and type <> 'need'`,
    sql<{ mine: number; asked: number }>`select count(*) filter (where actor_id = ${uid})::int as mine,
      count(*) filter (where user_id = ${to})::int as asked from notifications where kind = 'ask' and link = ${link}`,
  ])
  if (!r || mine >= 3 || asked) return
  await notify(
    [to],
    { kind: 'ask', body: `${profile.name} asked you to answer: ${r.title}`, link, actor: uid },
    { email: { subject: `${profile.name} would like your answer`, text: `${profile.name} thinks you can help with this:\n\n${r.title}` } },
  )
  revalidatePath(link)
}

// ───────────── alerts and push ─────────────

export async function markAlertsRead() {
  const { uid } = await me()
  await sql`update notifications set read_at = now() where user_id = ${uid} and read_at is null`
}

export async function savePushSubscription(sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  const { uid } = await me()
  if (!sub.endpoint.startsWith('https://')) return
  await sql`insert into push_subscriptions (endpoint, user_id, p256dh, auth) values (${sub.endpoint}, ${uid}, ${sub.keys.p256dh}, ${sub.keys.auth})
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`
}

export async function removePushSubscription(endpoint: string) {
  const { uid } = await me()
  await sql`delete from push_subscriptions where endpoint = ${endpoint} and user_id = ${uid}`
}

// ───────────── admin ─────────────

export async function setChecked(listingId: string, checked: boolean) {
  const { profile } = await me()
  if (!profile.is_admin) return
  await sql`update listings set checked = ${checked} where id = ${listingId}`
  revalidatePath('/admin')
}

export async function removeContent(table: 'listings' | 'requests' | 'replies' | 'room_messages', id: string) {
  const { profile } = await me()
  if (!profile.is_admin) return
  if (table === 'listings') {
    const [gone] = await sql<{ photos: string[]; items: Item[] }>`delete from listings where id = ${id} returning photos, items`
    if (gone && mediaEnabled()) after(() => deleteMedia(listingMedia(gone)))
  } else if (table === 'requests') await sql`delete from requests where id = ${id}`
  else if (table === 'room_messages') {
    const [x] = await sql`update room_messages set deleted_at = now() where id = ${Number(id)} and deleted_at is null returning room`
    if (x) revalidatePath(`/rooms/${x.room}`)
  } else if (table === 'replies') {
    const [x] = await sql`delete from replies where id = ${id} returning request_id`
    if (x) revalidatePath(`/requests/${x.request_id}`)
  }
  revalidatePath('/admin')
}

export async function removePost(id: string) {
  await removeContent('requests', id)
  redirect('/requests')
}

// ───────────── referrals ─────────────

/** Recommend a listing to a colleague: one slip per colleague and listing, never to its owner (the database checks). */
export async function referListing(listingId: string, f: FormData) {
  const { uid, profile } = await me()
  const to = str(f, 'to')
  if (!UUID.test(listingId) || !UUID.test(to) || to === uid) return
  const note = str(f, 'note', 280)
  const [r] = await sql`insert into referrals (referrer_id, to_id, listing_id, note)
    select ${uid}, ${to}, id, ${note} from listings where id = ${listingId} and is_active
    on conflict do nothing returning (select title from listings where id = ${listingId}) as title`.catch(() => [])
  if (r) {
    const body = `${profile.name} recommends ${r.title} for you${note ? `: ${note}` : ''}`
    await notify([to], { kind: 'referral', body, link: `/l/${listingId}`, actor: uid }, { email: { subject: `${profile.name} recommends ${r.title}`, text: body } })
  }
  revalidatePath(`/l/${listingId}`)
}

// ───────────── rooms ─────────────

export async function sendRoomMessage(slug: string, body: string): Promise<Result> {
  const { uid, lang } = await me()
  const text = body.trim().slice(0, 1000)
  if (!text || !/^[a-z0-9-]{2,40}$/.test(slug)) return { ok: false, error: t(lang, 'error_generic') }
  try {
    await sql`insert into room_messages (room, sender_id, body) values (${slug}, ${uid}, ${text})`
    return { ok: true }
  } catch (e) {
    const msg = String((e as Error).message)
    return { ok: false, error: t(lang, msg.includes('slow mode') ? 'room_slow' : msg.includes('archived') ? 'room_archived' : 'error_generic') }
  }
}

export async function addRoom(f: FormData) {
  const { profile } = await me()
  if (!profile.is_admin) return
  const name = str(f, 'name', 60)
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
  if (name.length < 2 || slug.length < 2) return
  await sql`insert into rooms (slug, name, name_hi) values (${slug}, ${name}, ${str(f, 'name_hi', 60)})
    on conflict (slug) do update set archived = false`
  revalidatePath('/rooms')
  revalidatePath('/admin')
}

export async function setRoomArchived(slug: string, archived: boolean) {
  const { profile } = await me()
  if (!profile.is_admin) return
  await sql`update rooms set archived = ${archived} where slug = ${slug}`
  revalidatePath('/rooms')
  revalidatePath('/admin')
}

// ───────────── TSBI Faves ─────────────

/** Vote (or take a vote back) while this year's voting is open. The database caps it at 3 and refuses your own listing. */
export async function voteFave(listingId: string, on: boolean) {
  const { uid } = await me()
  if (!UUID.test(listingId)) return
  const [season] = await sql<{ year: number }>`select year from fave_seasons
    where announced_at is null and now() between opens_at and closes_at order by year desc limit 1`
  if (!season) return
  if (on) await sql`insert into fave_votes (year, user_id, listing_id) values (${season.year}, ${uid}, ${listingId}) on conflict do nothing`.catch(() => {})
  else await sql`delete from fave_votes where year = ${season.year} and user_id = ${uid} and listing_id = ${listingId}`
  revalidatePath('/faves')
  revalidatePath(`/l/${listingId}`)
}

export async function openFaves(f: FormData) {
  const { uid, profile } = await me()
  const closes = str(f, 'closes', 10)
  if (!profile.is_admin || !DATE.test(closes)) return
  // The season is this calendar year (India time); voting ends at midnight after the chosen day.
  const [s] = await sql<{ year: number }>`insert into fave_seasons (year, closes_at)
    values (extract(year from ist_today())::int, (${closes}::date + 1)::timestamp at time zone 'Asia/Kolkata')
    on conflict do nothing returning year`
  if (s) {
    const everyone = await sql<{ id: string }>`select id from profiles where name <> '' and id <> ${uid}`
    after(() => notify(everyone.map((p) => p.id), { kind: 'faves', body: `TSBI Faves ${s.year}: voting is open. Pick up to 3 colleague businesses you love.`, link: '/faves' }))
  }
  revalidatePath('/admin')
  revalidatePath('/', 'layout')
}

export async function announceFaves(year: number) {
  const { profile } = await me()
  if (!profile.is_admin) return
  const [r] = await sql<{ w: string[] | null }>`select announce_faves(${year}) as w`
  const winners = r?.w ?? []
  if (winners.length) {
    const owners = await sql<{ owner_id: string; title: string }>`select owner_id, title from listings where id = any(${winners}::uuid[])`
    const everyone = await sql<{ id: string }>`select id from profiles where name <> ''`
    after(async () => {
      for (const o of owners)
        await notify([o.owner_id], { kind: 'faves', body: `${o.title} is a TSBI Fave ${year}!`, link: '/faves' }, {
          email: { subject: `${o.title} is a TSBI Fave ${year}`, text: `Colleagues voted ${o.title} one of TSBI's favourite businesses this year. Congratulations!` },
        })
      await notify(everyone.map((p) => p.id), { kind: 'faves', body: `TSBI Faves ${year} are out. See which colleague businesses won.`, link: '/faves' })
    })
  }
  revalidatePath('/admin')
  revalidatePath('/', 'layout')
}
