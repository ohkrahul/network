import 'server-only'
import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import { io } from 'next/cache'
import { redirect } from 'next/navigation'
import { auth } from './auth'
import { sql } from './db'
import { asLang } from './i18n'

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

/** The signed-in person, or null. */
export const session = cache(async () => {
  const h = await headers()
  await io() // the session check reads the clock; keep it out of the prerendered shell
  const s = await auth.api.getSession({ headers: h })
  if (!s) return null
  const [profile] = await sql<Profile>`select * from profiles where id = ${s.user.id}`
  return profile ? { uid: profile.id, profile, lang: asLang(profile.lang) } : null
})

/** The signed-in person. Redirects to /login, or to /welcome until the profile has a name. */
export async function me(opts?: { allowIncomplete?: boolean }) {
  const s = await session()
  if (!s) redirect('/login')
  if (!s.profile.name && !opts?.allowIncomplete) redirect('/welcome')
  return s
}

/** Language for pages that may render before sign-in. */
export async function cookieLang() {
  return asLang((await cookies()).get('lang')?.value)
}

/** Names for a set of profile ids, in one query. */
export async function namesFor(ids: (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter(Boolean))] as string[]
  if (!unique.length) return {} as Record<string, { name: string; department: string }>
  const rows = await sql<{ id: string; name: string; department: string }>`
    select id, name, department from profiles where id = any(${unique}::uuid[])`
  return Object.fromEntries(rows.map((p) => [p.id, p]))
}

/** ISO timestamp n days back. `io()` keeps the clock read out of the prerendered shell (Cache Components). */
export async function daysAgo(n: number) {
  await io()
  return new Date(Date.now() - n * 864e5).toISOString()
}
