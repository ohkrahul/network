import { me, namesFor } from '@/lib/session'
import { sql } from '@/lib/db'
import { thumbs as thumbUrls } from '@/lib/media'
import { t } from '@/lib/i18n'
import { ListingRow, type ListingLite } from '@/components/listing-row'

export default async function OffersPage() {
  const { lang } = await me()
  const ls = await sql<ListingLite>`select id, title, kind, city, offer, checked, photos, owner_id, is_active from listings
    where is_active and coalesce(offer, '') <> '' order by updated_at desc limit 200`
  const names = await namesFor(ls.map((l) => l.owner_id))
  const thumbs = thumbUrls(ls.map((l) => l.photos[0]))
  return (
    <div className="max-w-3xl">
      <h1 className="font-heading text-3xl text-primary">{t(lang, 'offers_title')}</h1>
      {ls.length ? (
        <ul className="mt-6 divide-y rounded-xl border">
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
