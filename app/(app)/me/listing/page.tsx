import { notFound } from 'next/navigation'
import { me } from '@/lib/session'
import { sql } from '@/lib/db'
import { mediaEnabled, thumbs } from '@/lib/media'
import { aiEnabled } from '@/lib/ai'
import { t } from '@/lib/i18n'
import { ListingForm } from '@/components/listing-form'

export default async function ListingEditor(props: PageProps<'/me/listing'>) {
  const { uid, lang } = await me()
  const id = (await props.searchParams).id
  const editing = typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)
  const [categories, [listing]] = await Promise.all([
    sql<{ slug: string; name: string; name_hi: string }>`select slug, name, name_hi from categories order by name`,
    editing
      ? sql`select id, kind, title, category, description, city, offer, to_char(offer_until, 'YYYY-MM-DD') as offer_until, photos, items,
            hours, service_area, price_note, business_name, website, socials, consent_confirmed, is_active
          from listings where id = ${id} and owner_id = ${uid}`
      : Promise.resolve([]),
  ])
  if (typeof id === 'string' && !listing) notFound()
  const photoUrls = thumbs([...(listing?.photos ?? []), ...(listing?.items ?? []).map((i: { photo: string | null }) => i.photo).filter(Boolean)])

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
        <div className="flex h-40 items-center justify-center bg-accent/50 px-6 pt-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/illustrations/collaboration.svg" alt="" className="h-full w-auto" />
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
