import { notFound } from 'next/navigation'
import { me } from '@/lib/session'
import { sql } from '@/lib/db'
import { mediaEnabled, thumbs } from '@/lib/media'
import { aiEnabled } from '@/lib/ai'
import { t } from '@/lib/i18n'
import { ListingForm } from '@/components/listing-form'
import { NetworkMosaic } from '@/components/network-mosaic'

export default async function ListingEditor(props: PageProps<'/me/listing'>) {
  const { uid, lang } = await me()
  const id = (await props.searchParams).id
  const editing = typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)
  const [categories, [listing]] = await Promise.all([
    sql<{ slug: string; name: string; name_hi: string }>`select slug, name, name_hi from categories order by name`,
    editing
      ? sql`select id, kind, title, category, description, city, offer, photos, consent_confirmed, is_active
          from listings where id = ${id} and owner_id = ${uid}`
      : Promise.resolve([]),
  ])
  if (typeof id === 'string' && !listing) notFound()
  const photoUrls = thumbs(listing?.photos ?? [])

  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,42rem)_20rem] xl:items-start xl:gap-14">
      <div>
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{t(lang, listing ? 'edit_listing' : 'new_listing')}</h1>
      <ListingForm
        lang={lang}
        ai={aiEnabled()}
        uploads={mediaEnabled()}
        listing={listing}
        photoUrls={photoUrls}
        categories={categories.map((c) => ({ slug: c.slug, name: lang === 'hi' ? c.name_hi : c.name }))}
      />
      </div>
      <aside className="hidden overflow-hidden rounded-2xl border bg-background xl:sticky xl:top-8 xl:block">
        <div className="relative h-32 overflow-hidden bg-accent/40 p-4">
          <NetworkMosaic cols={6} rows={3} tone="light" />
          <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-background to-transparent" />
        </div>
        <div className="p-5">
          <h2 className="font-semibold text-ink">{t(lang, 'tips_title')}</h2>
          <ul className="mt-3 space-y-2.5 text-sm text-muted-foreground">
            {(['tip_1', 'tip_2', 'tip_3', 'tip_4'] as const).map((k) => (
              <li key={k} className="flex gap-2">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                {t(lang, k)}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  )
}
