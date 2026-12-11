import Link from 'next/link'
import { notFound } from 'next/navigation'
import { me } from '@/lib/session'
import { sql } from '@/lib/db'
import { thumbs as thumbUrls } from '@/lib/media'
import { t } from '@/lib/i18n'
import { LISTING_GRID, ListingRow, type ListingLite } from '@/components/listing-row'
import { BadgeList } from '@/components/badge-list'

export default async function PersonPage(props: PageProps<'/u/[id]'>) {
  const { lang } = await me()
  const { id } = await props.params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const [person] = await sql<{ id: string; name: string; department: string }>`select id, name, department from profiles where id = ${id}`
  if (!person) notFound()
  const [ls, replies, [{ badges }]] = await Promise.all([
    sql<ListingLite>`select id, title, business_name, kind, city, offer, offer_days_left, checked, photos, owner_id, is_active, category, vouch_count, fave from listing_cards
      where owner_id = ${id} and is_active order by created_at desc`,
    sql<{ id: string; body: string; request_id: string }>`select id, body, request_id from replies
      where author_id = ${id} order by created_at desc limit 10`,
    sql<{ badges: string[] }>`select user_badges(${id}) as badges`,
  ])
  const thumbs = thumbUrls(ls.map((l) => l.photos[0]))

  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{person.name || t(lang, 'someone')}</h1>
        {person.department && <p className="text-muted-foreground">{person.department}</p>}
        <BadgeList badges={badges} lang={lang} />
      </header>
      {ls.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t(lang, 'tab_people')}</h2>
          <ul className={`${LISTING_GRID}`}>
            {ls.map((l) => (
              <ListingRow key={l.id} l={l} lang={lang} thumb={thumbs[l.photos[0]]} />
            ))}
          </ul>
        </section>
      )}
      {replies.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t(lang, 'answers')}</h2>
          <ul className="space-y-4">
            {replies.map((r) => (
              <li key={r.id} className="border-l-2 pl-4">
                <Link href={`/requests/${r.request_id}`} className="line-clamp-3 hover:underline">
                  {r.body}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
