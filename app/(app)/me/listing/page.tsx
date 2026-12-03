import { notFound } from 'next/navigation'
import { me, signed } from '@/lib/supabase'
import { aiEnabled } from '@/lib/ai'
import { t } from '@/lib/i18n'
import { ListingForm } from '@/components/listing-form'

export default async function ListingEditor(props: PageProps<'/me/listing'>) {
  const { supabase, uid, lang } = await me()
  const id = (await props.searchParams).id
  const [{ data: categories }, { data: listing }] = await Promise.all([
    supabase.from('categories').select('slug, name, name_hi').order('name'),
    typeof id === 'string'
      ? supabase.from('listings').select('*').eq('id', id).eq('owner_id', uid).single()
      : Promise.resolve({ data: null }),
  ])
  if (typeof id === 'string' && !listing) notFound()
  const photoUrls = await signed('listing-photos', listing?.photos ?? [])

  return (
    <div className="max-w-2xl">
      <h1 className="font-heading text-3xl text-primary">{t(lang, listing ? 'edit_listing' : 'new_listing')}</h1>
      <ListingForm
        uid={uid}
        lang={lang}
        ai={aiEnabled()}
        listing={listing}
        photoUrls={photoUrls}
        categories={(categories ?? []).map((c) => ({ slug: c.slug, name: lang === 'hi' ? c.name_hi : c.name }))}
      />
    </div>
  )
}
