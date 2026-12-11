import { me, namesFor } from '@/lib/session'
import { sql } from '@/lib/db'
import { thumbs as thumbUrls } from '@/lib/media'
import { t } from '@/lib/i18n'
import { LISTING_GRID, ListingRow, type ListingLite } from '@/components/listing-row'

export default async function OffersPage() {
  const { lang } = await me()
  const ls = await sql<ListingLite>`select id, title, business_name, kind, city, offer, offer_days_left, checked, photos, owner_id, is_active, category, vouch_count, fave from listing_cards
    where is_active and coalesce(offer, '') <> '' order by offer_days_left asc nulls last, offer_set_at desc nulls last limit 200`
  const names = await namesFor(ls.map((l) => l.owner_id))
  const thumbs = thumbUrls(ls.map((l) => l.photos[0]))
  return (
    <div>
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{t(lang, 'offers_title')}</h1>
      {ls.length ? (
        <ul className={`mt-6 ${LISTING_GRID}`}>
          {ls.map((l) => (
            <ListingRow key={l.id} l={l} lang={lang} owner={names[l.owner_id]?.name} thumb={thumbs[l.photos[0]]} />
          ))}
        </ul>
      ) : (
        <p className="mt-6 text-muted-foreground">{t(lang, 'no_offers')}</p>
      )}
    </div>
  )
}
