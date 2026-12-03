'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { adminDb, me } from '@/lib/supabase'
import { draftDescription, embedText, suggestCategory } from '@/lib/ai'
import { notify } from '@/lib/notify'
import { t } from '@/lib/i18n'

export type Result = { ok: boolean; error?: string } | null

const str = (f: FormData, k: string, max = 2000) => String(f.get(k) ?? '').trim().slice(0, max)
const rupees = (f: FormData, k: string) => {
  const v = str(f, k, 12).replace(/[^\d]/g, '')
  return v ? Math.min(Number(v), 2_000_000_000) : null
}
const KINDS = ['business', 'family', 'connect', 'expertise']
const URGENCY = ['today', 'week', 'anytime']

async function setLangCookie(lang: string) {
  ;(await cookies()).set('lang', lang === 'hi' ? 'hi' : 'en', { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
}

// ───────────── profile ─────────────

export async function saveProfile(_: Result, f: FormData): Promise<Result> {
  const { supabase, uid, lang: current } = await me({ allowIncomplete: true })
  const name = str(f, 'name', 80)
  const whatsapp = str(f, 'whatsapp', 20) || null
  const lang = str(f, 'lang') === 'hi' ? 'hi' : 'en'
  if (name.length < 2) return { ok: false, error: t(current, 'name') }
  if (whatsapp && !/^\+?[0-9 ]{8,16}$/.test(whatsapp)) return { ok: false, error: t(current, 'whatsapp') }
  const { error } = await supabase
    .from('profiles')
    .update({ name, department: str(f, 'department', 80), whatsapp, lang })
    .eq('id', uid)
  if (error) return { ok: false, error: t(current, 'error_generic') }
  await setLangCookie(lang)
  revalidatePath('/', 'layout')
  const next = str(f, 'next')
  if (next.startsWith('/') && !next.startsWith('//')) redirect(next)
  return { ok: true }
}

export async function setLang(lang: 'en' | 'hi') {
  const { supabase, uid } = await me()
  await supabase.from('profiles').update({ lang }).eq('id', uid)
  await setLangCookie(lang)
  revalidatePath('/', 'layout')
}

export async function setPref(key: 'digest_opt_out' | 'show_on_leaderboard', value: boolean) {
  const { supabase, uid } = await me()
  await supabase.from('profiles').update({ [key]: value }).eq('id', uid)
  revalidatePath('/me')
}

export async function signOut() {
  const { supabase } = await me({ allowIncomplete: true })
  await supabase.auth.signOut()
  redirect('/login')
}

export async function deleteAccount(_: Result, f: FormData): Promise<Result> {
  const { supabase, uid, lang } = await me({ allowIncomplete: true })
  if (str(f, 'confirm') !== 'DELETE') return { ok: false, error: t(lang, 'delete_confirm') }
  const admin = adminDb()
  const { data: files } = await admin.storage.from('listing-photos').list(uid)
  if (files?.length) await admin.storage.from('listing-photos').remove(files.map((x) => `${uid}/${x.name}`))
  await supabase.auth.signOut()
  // Cascades: profile, listings, requests, replies, saves, alerts. Connections keep their totals, names removed.
  const { error } = await admin.auth.admin.deleteUser(uid)
  if (error) return { ok: false, error: t(lang, 'error_generic') }
  redirect('/login')
}

// ───────────── listings ─────────────

export async function saveListing(_: Result, f: FormData): Promise<Result> {
  const { supabase, uid, lang } = await me()
  const id = str(f, 'id') || null
  const kind = str(f, 'kind')
  const title = str(f, 'title', 120)
  const description = str(f, 'description', 2000)
  const offer = str(f, 'offer', 200) || null
  let photos: string[] = []
  try {
    photos = JSON.parse(str(f, 'photos', 2000) || '[]')
  } catch {}
  photos = photos.filter((p) => typeof p === 'string' && p.startsWith(`${uid}/`)).slice(0, 3)

  if (!KINDS.includes(kind) || title.length < 3) return { ok: false, error: t(lang, 'f_title') }
  if (!id && f.get('rules') !== 'on') return { ok: false, error: t(lang, 'f_rules') }
  const consent = f.get('consent') === 'on'
  if ((kind === 'family' || kind === 'connect') && !consent) return { ok: false, error: t(lang, 'f_consent') }

  const embedding = await embedText(`${title}\n${description}\n${offer ?? ''}`)
  const row = {
    kind,
    title,
    category: str(f, 'category', 40),
    description,
    city: str(f, 'city', 60),
    offer,
    photos,
    consent_confirmed: consent,
    is_active: id ? f.get('is_active') === 'on' : true,
    ...(embedding ? { embedding } : {}),
  }
  const { data, error } = id
    ? await supabase.from('listings').update(row).eq('id', id).select('id').single()
    : await supabase.from('listings').insert({ ...row, owner_id: uid }).select('id').single()
  if (error || !data) return { ok: false, error: t(lang, 'error_generic') }
  revalidatePath('/me')
  redirect(`/l/${data.id}`)
}

export async function deleteListing(id: string) {
  const { supabase } = await me()
  const { data } = await supabase.from('listings').delete().eq('id', id).select('photos').single()
  if (data?.photos?.length) await supabase.storage.from('listing-photos').remove(data.photos)
  revalidatePath('/me')
  redirect('/me')
}

export async function draftDescriptionAction(input: { title: string; kind: string; category: string; notes: string }) {
  await me()
  return draftDescription(input)
}

export async function suggestCategoryAction(text: string) {
  const { supabase } = await me()
  const { data } = await supabase.from('categories').select('slug, name')
  return suggestCategory(text, data ?? [])
}

export async function toggleSave(listingId: string, save: boolean) {
  const { supabase } = await me()
  if (save) await supabase.from('saves').insert({ listing_id: listingId })
  else await supabase.from('saves').delete().eq('listing_id', listingId)
  revalidatePath('/me')
}

// ───────────── requests and public answers ─────────────

export async function postRequest(_: Result, f: FormData): Promise<Result> {
  const { supabase, uid, profile, lang } = await me()
  const title = str(f, 'title', 120)
  const details = str(f, 'details', 2000)
  const category = str(f, 'category', 40)
  const urgency = URGENCY.includes(str(f, 'urgency')) ? str(f, 'urgency') : 'anytime'
  if (title.length < 3 || !category) return { ok: false, error: t(lang, 'r_title') }

  const embedding = await embedText(`${title}\n${details}`)
  const { data, error } = await supabase
    .from('requests')
    .insert({
      requester_id: uid,
      title,
      details,
      category,
      city: str(f, 'city', 60),
      urgency,
      budget_inr: rupees(f, 'budget'),
      ...(embedding ? { embedding } : {}),
    })
    .select('id')
    .single()
  if (error || !data) return { ok: false, error: t(lang, 'error_generic') }

  // Like Justdial's "Best Deal": everyone who lists in this category hears about it.
  const { data: listers } = await supabase
    .from('listings')
    .select('owner_id')
    .eq('category', category)
    .eq('is_active', true)
  const ids = (listers ?? []).map((l) => l.owner_id).filter((id) => id !== uid)
  after(() =>
    notify(
      ids,
      { kind: 'request', body: `${profile.name} needs: ${title}`, link: `/requests/${data.id}` },
      {
        email: {
          subject: `${urgency === 'today' ? 'Needed today' : 'New request'}: ${title}`,
          text: `${profile.name} posted a request in a category you list in.\n\n${title}\n${details}`,
        },
      },
    ),
  )
  revalidatePath('/requests')
  redirect(`/requests/${data.id}`)
}

export async function closeRequest(id: string) {
  const { supabase } = await me()
  await supabase.from('requests').update({ status: 'closed' }).eq('id', id)
  revalidatePath(`/requests/${id}`)
}

export async function postReply(_: Result, f: FormData): Promise<Result> {
  const { supabase, uid, profile, lang } = await me()
  const requestId = str(f, 'request_id')
  const body = str(f, 'body', 2000)
  if (!body) return { ok: false, error: t(lang, 'answer_ph') }
  const { data: req } = await supabase.from('requests').select('requester_id, title').eq('id', requestId).single()
  if (!req) return { ok: false, error: t(lang, 'error_generic') }
  const embedding = await embedText(`${req.title}\n${body}`)
  const { error } = await supabase.from('replies').insert({
    request_id: requestId,
    author_id: uid,
    body,
    listing_id: str(f, 'listing_id') || null,
    ...(embedding ? { embedding } : {}),
  })
  if (error) return { ok: false, error: t(lang, 'error_generic') }
  if (req.requester_id !== uid) {
    after(() =>
      notify(
        [req.requester_id],
        { kind: 'reply', body: `${profile.name} answered: ${req.title}`, link: `/requests/${requestId}` },
        { email: { subject: `New answer: ${req.title}`, text: `${profile.name} wrote:\n\n${body}` } },
      ),
    )
  }
  revalidatePath(`/requests/${requestId}`)
  return { ok: true }
}

// ───────────── chats (each one is a tracked connection) ─────────────

/** Finds or creates the connection for a listing/request contact. Every contact path goes through here. */
async function ensureConnection(input: {
  listingId?: string
  requestId?: string
  helperId?: string
}): Promise<string | undefined> {
  const { supabase, uid, profile } = await me()
  let asker: string, helper: string, category: string, title: string
  if (input.listingId) {
    const { data: l } = await supabase.from('listings').select('owner_id, category, title').eq('id', input.listingId).single()
    if (!l || l.owner_id === uid) return
    ;[asker, helper, category, title] = [uid, l.owner_id, l.category, l.title]
  } else if (input.requestId) {
    const { data: r } = await supabase.from('requests').select('requester_id, category, title').eq('id', input.requestId).single()
    if (!r) return
    if (r.requester_id === uid) {
      // The asker replying privately to someone who answered in public.
      if (!input.helperId || input.helperId === uid) return
      ;[asker, helper, category, title] = [uid, input.helperId, r.category, r.title]
    } else [asker, helper, category, title] = [r.requester_id, uid, r.category, r.title]
  } else return

  let q = supabase.from('connections').select('id').eq('asker_id', asker).eq('helper_id', helper)
  q = input.listingId ? q.eq('listing_id', input.listingId) : q.is('listing_id', null)
  q = input.requestId ? q.eq('request_id', input.requestId) : q.is('request_id', null)
  const { data: existing } = await q.maybeSingle()
  let id = existing?.id as string | undefined

  if (!id) {
    const { data, error } = await supabase
      .from('connections')
      .insert({
        asker_id: asker,
        helper_id: helper,
        category,
        listing_id: input.listingId ?? null,
        request_id: input.requestId ?? null,
      })
      .select('id')
      .single()
    if (error || !data) return
    id = data.id as string
    const other = uid === asker ? helper : asker
    const body =
      uid === asker ? `${profile.name} wants to talk about ${title}` : `${profile.name} can help with: ${title}`
    const link = `/chats/${id}`
    after(async () => {
      if (input.requestId) await adminDb().from('requests').update({ status: 'matched' }).eq('id', input.requestId).eq('status', 'open')
      await notify([other], { kind: 'chat', body, link }, { email: { subject: body, text: `${body}.\n\nReply in the chat.` } })
    })
  }
  return id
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
  const { supabase, uid, profile } = await me()
  const { data: c } = await supabase
    .from('connections')
    .select('asker_id, helper_id, status, asker_read_at, helper_read_at')
    .eq('id', connectionId)
    .single()
  if (!c || ![c.asker_id, c.helper_id].includes(uid)) return { ok: false }
  const iAmAsker = c.asker_id === uid
  const other = iAmAsker ? c.helper_id : c.asker_id

  const row =
    m.kind === 'text'
      ? { body: m.body.trim().slice(0, 2000) }
      : m.kind === 'quote'
        ? {
            body: (m.body ?? '').trim().slice(0, 2000),
            quote_amount_inr: Math.max(0, Math.min(Math.round(m.amount), 2_000_000_000)),
            quote_timeline: m.timeline.trim().slice(0, 100) || null,
          }
        : { body: m.body.slice(0, 200), attachment_path: m.path }
  if (m.kind === 'text' && !row.body) return { ok: false }
  if (m.kind === 'file' && !m.path.startsWith(`${connectionId}/`)) return { ok: false }

  const { error } = await supabase
    .from('messages')
    .insert({ connection_id: connectionId, sender_id: uid, kind: m.kind, ...row })
  if (error) return { ok: false }

  const now = new Date().toISOString()
  const { data: recent } = await supabase
    .from('messages')
    .select('created_at, sender_id')
    .eq('connection_id', connectionId)
    .order('created_at', { ascending: false })
    .limit(50)
  const prev = recent?.[1]
  const otherHasWritten = recent?.some((r) => r.sender_id === other)
  await supabase
    .from('connections')
    .update({
      [iAmAsker ? 'asker_read_at' : 'helper_read_at']: now,
      ...(c.status === 'introduced' && otherHasWritten ? { status: 'talking' } : {}),
    })
    .eq('id', connectionId)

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
  const { supabase, uid } = await me()
  const { data: c } = await supabase.from('connections').select('asker_id').eq('id', connectionId).single()
  if (!c) return
  await supabase
    .from('connections')
    .update({ [c.asker_id === uid ? 'asker_read_at' : 'helper_read_at']: new Date().toISOString() })
    .eq('id', connectionId)
}

export async function acceptQuote(messageId: number) {
  const { supabase, profile } = await me()
  const { data } = await supabase
    .from('messages')
    .update({ quote_accepted_at: new Date().toISOString() })
    .eq('id', messageId)
    .select('connection_id, sender_id, quote_amount_inr')
    .single()
  if (data?.sender_id) {
    const body = `${profile.name} accepted your quote of ₹${data.quote_amount_inr}`
    after(() =>
      notify([data.sender_id], { kind: 'quote', body, link: `/chats/${data.connection_id}` }, {
        email: { subject: body, text: body },
      }),
    )
  }
}

export async function setOutcome(_: Result, f: FormData): Promise<Result> {
  const { supabase, uid, profile, lang } = await me()
  const id = str(f, 'connection_id')
  const status = str(f, 'status')
  if (!['talking', 'closed_won', 'closed_lost'].includes(status)) return { ok: false, error: t(lang, 'error_generic') }
  const { data: c } = await supabase.from('connections').select('asker_id, helper_id').eq('id', id).single()
  if (!c) return { ok: false, error: t(lang, 'error_generic') }
  const won = status === 'closed_won'
  const isAsker = c.asker_id === uid
  const { error } = await supabase
    .from('connections')
    .update({
      status,
      value_inr: won ? rupees(f, 'value') : null,
      saved_inr: won ? rupees(f, 'saved') : null,
      ...(isAsker
        ? { recommend: won && f.get('recommend') === 'on', testimonial: won ? str(f, 'testimonial', 280) || null : null }
        : {}),
    })
    .eq('id', id)
  if (error) return { ok: false, error: t(lang, 'error_generic') }
  const other = isAsker ? c.helper_id : c.asker_id
  if (won && other) {
    after(() =>
      notify([other], { kind: 'deal', body: `${profile.name} marked your chat as a deal done`, link: `/chats/${id}` }),
    )
  }
  revalidatePath(`/chats/${id}`)
  revalidatePath('/', 'layout')
  return { ok: true }
}

export async function reportChat(_: Result, f: FormData): Promise<Result> {
  const { supabase, profile, lang } = await me()
  const id = str(f, 'connection_id')
  const reason = str(f, 'reason', 1000)
  if (!reason) return { ok: false, error: t(lang, 'report_ph') }
  const { data: c } = await supabase.from('connections').select('id').eq('id', id).single()
  if (!c) return { ok: false, error: t(lang, 'error_generic') }
  const { data: admins } = await adminDb().from('profiles').select('id').eq('is_admin', true)
  after(() =>
    notify(
      (admins ?? []).map((a) => a.id),
      { kind: 'report', body: `${profile.name} reported chat ${id.slice(0, 8)}: ${reason}`, link: '/admin' },
      { email: { subject: 'TSBI Network: a chat was reported', text: `${profile.name} wrote:\n\n${reason}\n\nChat id: ${id}` } },
    ),
  )
  return { ok: true }
}

// ───────────── alerts and push ─────────────

export async function markAlertsRead() {
  const { supabase } = await me()
  await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null)
}

export async function savePushSubscription(sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  const { supabase } = await me()
  await supabase
    .from('push_subscriptions')
    .upsert({ endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth })
}

export async function removePushSubscription(endpoint: string) {
  const { supabase } = await me()
  await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
}

// ───────────── admin (RLS and the listing trigger enforce these too) ─────────────

export async function setChecked(listingId: string, checked: boolean) {
  const { supabase, profile } = await me()
  if (!profile.is_admin) return
  await supabase.from('listings').update({ checked }).eq('id', listingId)
  revalidatePath('/admin')
}

export async function removeContent(table: 'listings' | 'requests' | 'replies', id: string) {
  const { supabase, profile } = await me()
  if (!profile.is_admin || !['listings', 'requests', 'replies'].includes(table)) return
  await supabase.from(table).delete().eq('id', id)
  revalidatePath('/admin')
}
