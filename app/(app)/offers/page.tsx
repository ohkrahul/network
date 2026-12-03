import { me, namesFor, signed } from '@/lib/supabase'
import { t } from '@/lib/i18n'
import { ListingRow, LISTING_COLUMNS, type ListingLite } from '@/components/listing-row'

export default async function OffersPage() {
  const { supabase, lang } = await me()
  const { data } = await supabase
    .from('listings')
    .select(LISTING_COLUMNS)
    .eq('is_active', true)
    .not('offer', 'is', null)
    .neq('offer', '')
    .order('updated_at', { ascending: false })
    .limit(200)
  const ls = (data ?? []) as ListingLite[]
  const [names, thumbs] = await Promise.all([
    namesFor(ls.map((l) => l.owner_id)),
    signed('listing-photos', ls.map((l) => l.photos[0]).filter(Boolean)),
  ])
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
