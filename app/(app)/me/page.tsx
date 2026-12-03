import Link from 'next/link'
import { PlusIcon } from 'lucide-react'
import { me, namesFor } from '@/lib/session'
import { sql } from '@/lib/db'
import { thumbs as thumbUrls } from '@/lib/media'
import { t } from '@/lib/i18n'
import { signOut } from '@/app/actions'
import { ProfileForm } from '@/components/profile-form'
import { LISTING_GRID, ListingRow, type ListingLite } from '@/components/listing-row'
import { RequestRow, type RequestLite } from '@/components/request-row'
import { BadgeList } from '@/components/badge-list'
import { DeleteAccount, InstallApp, PrefSwitch, PushToggle } from '@/components/app-controls'
import { Button } from '@/components/ui/button'

export default async function MePage() {
  const { uid, profile, lang } = await me()
  const [mine, requests, saved, [{ badges }]] = await Promise.all([
    sql<ListingLite>`select id, title, kind, city, offer, checked, photos, owner_id, is_active, category from listings where owner_id = ${uid} order by created_at desc`,
    sql<RequestLite>`select id, title, city, urgency, budget_inr, status, requester_id, created_at from requests where requester_id = ${uid} order by created_at desc limit 20`,
    sql<ListingLite>`select l.id, l.title, l.kind, l.city, l.offer, l.checked, l.photos, l.owner_id, l.is_active, l.category
      from saves s join listings l on l.id = s.listing_id where s.user_id = ${uid} and l.is_active order by s.created_at desc`,
    sql<{ badges: string[] }>`select user_badges(${uid}) as badges`,
  ])
  const names = await namesFor(saved.map((l) => l.owner_id))
  const thumbs = thumbUrls([...mine, ...saved].map((l) => l.photos[0]))

  const Section = ({ id, title, children, action }: { id: string; title: string; children: React.ReactNode; action?: React.ReactNode }) => (
    <section aria-labelledby={id} className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="text-xl font-semibold">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )

  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_20rem] lg:items-start">
      <div className="space-y-12">
        <header className="space-y-3">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{profile.name}</h1>
          <p className="text-muted-foreground">
            {profile.department}
            {profile.department && ', '}
            {profile.email}
          </p>
          <BadgeList badges={badges ?? []} lang={lang} />
        </header>

        <Section
          id="listings"
          title={t(lang, 'my_listings')}
          action={
            <Button asChild>
              <Link href="/me/listing">
                <PlusIcon /> {t(lang, 'new_listing')}
              </Link>
            </Button>
          }
        >
          {mine.length ? (
            <ul className={`${LISTING_GRID}`}>
              {mine.map((l) => (
                <ListingRow key={l.id} l={l} lang={lang} thumb={thumbs[l.photos[0]]} />
              ))}
            </ul>
          ) : (
            <p className="max-w-prose rounded-xl border border-dashed p-6 text-muted-foreground">{t(lang, 'no_listings')}</p>
          )}
        </Section>

        {(requests ?? []).length > 0 && (
          <Section id="requests" title={t(lang, 'my_requests')}>
            <ul className="divide-y rounded-xl border">
              {(requests as RequestLite[]).map((r) => (
                <RequestRow key={r.id} r={r} lang={lang} />
              ))}
            </ul>
          </Section>
        )}

        {saved.length > 0 && (
          <Section id="saved" title={t(lang, 'saved_listings')}>
            <ul className={`${LISTING_GRID}`}>
              {saved.map((l) => (
                <ListingRow key={l.id} l={l} lang={lang} owner={names[l.owner_id]?.name} thumb={thumbs[l.photos[0]]} />
              ))}
            </ul>
          </Section>
        )}
      </div>

      <aside className="space-y-10">
        <Section id="profile" title={t(lang, 'me_title')}>
          <ProfileForm profile={profile} lang={lang} submit={t(lang, 'save')} />
        </Section>

        <Section id="app" title={t(lang, 'app_alerts')}>
          <div className="grid gap-3">
            <InstallApp label={t(lang, 'install_app')} iosHint={t(lang, 'install_ios')} installedLabel={t(lang, 'installed')} />
            <PushToggle on={t(lang, 'push_on')} off={t(lang, 'push_off')} unsupported={t(lang, 'push_unsupported')} />
            <PrefSwitch pref="digest_opt_out" checked={!profile.digest_opt_out} label={t(lang, 'digest_label')} />
            <PrefSwitch pref="show_on_leaderboard" checked={profile.show_on_leaderboard} label={t(lang, 'leaderboard_label')} />
          </div>
        </Section>

        <div className="space-y-6 border-t pt-6">
          <form action={signOut}>
            <Button variant="outline">{t(lang, 'sign_out')}</Button>
          </form>
          <DeleteAccount label={t(lang, 'delete_account')} hint={t(lang, 'delete_account_hint')} confirm={t(lang, 'delete_confirm')} />
        </div>
      </aside>
    </div>
  )
}
