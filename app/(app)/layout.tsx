import Link from 'next/link'
import { daysAgo, me } from '@/lib/session'
import { sql } from '@/lib/db'
import { t } from '@/lib/i18n'
import { Nav } from '@/components/nav'

// The signed-in frame needs the person (language, admin, unread counts) before it can draw, and it's
// entered once per visit. Pages inside it still navigate instantly behind (app)/loading.tsx.
export const instant = false

export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const { uid, profile, lang } = await me()
  const [[{ alerts }], chats] = await Promise.all([
    sql<{ alerts: number }>`select count(*) as alerts from notifications where user_id = ${uid} and read_at is null`,
    sql<{ id: string; status: string; created_at: string; updated_at: string; unread: boolean }>`
      select id, status, created_at, updated_at, unread from my_chats(${uid})`,
  ])
  const weekAgo = Date.parse(await daysAgo(7))
  const stale = chats.filter(
    (c) =>
      ['introduced', 'talking'].includes(c.status) &&
      Date.parse(c.created_at) < weekAgo &&
      Date.parse(c.updated_at) < weekAgo,
  )

  const labels = {
    search: t(lang, 'nav_search'),
    requests: t(lang, 'nav_requests'),
    rooms: t(lang, 'nav_rooms'),
    offers: t(lang, 'nav_offers'),
    chats: t(lang, 'nav_chats'),
    impact: t(lang, 'nav_impact'),
    me: t(lang, 'nav_me'),
    admin: t(lang, 'nav_admin'),
    rules: t(lang, 'nav_rules'),
    alerts: t(lang, 'alerts'),
    tagline: t(lang, 'tagline'),
    more: t(lang, 'nav_more'),
    new_message: t(lang, 'new_message'),
    sign_out: t(lang, 'sign_out'),
  }

  return (
    <div lang={lang} className="bg-[#fbfafd] lg:grid lg:min-h-dvh lg:grid-cols-[16rem_minmax(0,1fr)]">
      <Nav
        isAdmin={profile.is_admin}
        labels={labels}
        initialAlerts={alerts ?? 0}
        initialUnread={chats.filter((c) => c.unread).map((c) => c.id)}
      />
      <main className="mx-auto w-full max-w-[1440px] min-w-0 px-4 pt-4 pb-28 sm:px-6 lg:px-10 lg:pt-8 lg:pb-12 2xl:px-14">
        {stale.length > 0 && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-accent px-4 py-3 text-accent-foreground">
            <p>{t(lang, 'pending_banner', { n: stale.length })}</p>
            <Link href={`/chats/${stale[0].id}`} className="font-semibold underline underline-offset-4">
              {t(lang, 'update_now')}
            </Link>
          </div>
        )}
        {children}
      </main>
    </div>
  )
}
