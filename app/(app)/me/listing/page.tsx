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
      ? sql`select id, kind, title, category, description, city, offer, photos, consent_confirmed, is_active
          from listings where id = ${id} and owner_id = ${uid}`
      : Promise.resolve([]),
  ])
  if (typeof id === 'string' && !listing) notFound()
  const photoUrls = thumbs(listing?.photos ?? [])

  return (
    <div className="max-w-2xl">
      <h1 className="font-heading text-3xl text-primary">{t(lang, listing ? 'edit_listing' : 'new_listing')}</h1>
      <ListingForm
        lang={lang}
        ai={aiEnabled()}
        uploads={mediaEnabled()}
        listing={listing}
        photoUrls={photoUrls}
        categories={categories.map((c) => ({ slug: c.slug, name: lang === 'hi' ? c.name_hi : c.name }))}
      />
    </div>
  )
}
