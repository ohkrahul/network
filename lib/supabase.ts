import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { io } from 'next/cache'
import { redirect } from 'next/navigation'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { asLang } from './i18n'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!

/** Supabase as the signed-in user (RLS applies). */
export async function db() {
  const store = await cookies()
  // supabase-js reads the clock (token expiry); io() keeps that out of the prerendered shell.
  await io()
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        // Server Components can't write cookies; proxy.ts refreshes the session instead.
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options))
        } catch {}
      },
    },
  })
}

/** Service role: bypasses RLS. Only for alerts fan-out, the digest and account deletion. */
export function adminDb() {
  return createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } })
}

export type Profile = {
  id: string
  email: string
  name: string
  department: string
  whatsapp: string | null
  lang: 'en' | 'hi'
  digest_opt_out: boolean
  show_on_leaderboard: boolean
  is_admin: boolean
}

/** The signed-in person. Redirects to /login, or to /welcome until the profile has a name. */
export const me = cache(async (opts?: { allowIncomplete?: boolean }) => {
  const supabase = await db()
  const { data } = await supabase.auth.getClaims()
  const uid = data?.claims?.sub
  if (!uid) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', uid).single<Profile>()
  if (!profile) redirect('/login')
  if (!profile.name && !opts?.allowIncomplete) redirect('/welcome')
  return { supabase, uid, profile, lang: asLang(profile.lang) }
})

/** Language for pages that may render before sign-in. */
export async function cookieLang() {
  return asLang((await cookies()).get('lang')?.value)
}

/** Names for a set of profile ids, in one query. */
export async function namesFor(ids: (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter(Boolean))] as string[]
  if (!unique.length) return {} as Record<string, { name: string; department: string }>
  const { data } = await (await db()).from('profiles').select('id, name, department').in('id', unique)
  return Object.fromEntries((data ?? []).map((p) => [p.id, p]))
}

/** Signed URLs for private storage paths (listing photos, chat files). */
export async function signed(bucket: 'listing-photos' | 'chat-files', paths: string[]) {
  if (!paths.length) return {} as Record<string, string>
  const { data } = await (await db()).storage.from(bucket).createSignedUrls(paths, 60 * 60)
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path!, d.signedUrl as string]))
}

/** ISO timestamp n days back. `io()` keeps the clock read out of the prerendered shell (Cache Components). */
export async function daysAgo(n: number) {
  await io()
  return new Date(Date.now() - n * 864e5).toISOString()
}
