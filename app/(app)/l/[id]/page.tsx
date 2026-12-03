import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BadgeCheckIcon, MapPinIcon, PencilIcon, TagIcon } from 'lucide-react'
import { me, signed } from '@/lib/supabase'
import { t, type Key } from '@/lib/i18n'
import { deleteListing } from '@/app/actions'
import { ListingActions } from '@/components/listing-actions'
import { BadgeList } from '@/components/badge-list'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

type Recs = { used_by: number; recs: { asker_id: string; name: string; testimonial: string | null; at: string }[] }

export default async function ListingPage(props: PageProps<'/l/[id]'>) {
  const { supabase, uid, lang } = await me()
  const { id } = await props.params
  const { data: l } = await supabase.from('listings').select('*').eq('id', id).maybeSingle()
  if (!l) notFound()

  const [{ data: owner }, { data: cat }, { data: recs }, { data: badges }, { count: saved }, photos] = await Promise.all([
    supabase.from('profiles').select('id, name, department, whatsapp').eq('id', l.owner_id).single(),
    supabase.from('categories').select('name, name_hi').eq('slug', l.category).single(),
    supabase.rpc('listing_recommendations', { lid: id }),
    supabase.rpc('user_badges', { uid: l.owner_id }),
    supabase.from('saves').select('listing_id', { count: 'exact', head: true }).eq('listing_id', id),
    signed('listing-photos', l.photos),
  ])
  const r = (recs ?? { used_by: 0, recs: [] }) as Recs
  const mine = l.owner_id === uid

  return (
    <article className="max-w-3xl space-y-8">
      {l.photos.length > 0 && (
        <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0">
          {l.photos.map((p: string) =>
            photos[p] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p} src={photos[p]} alt="" className="aspect-4/3 w-4/5 shrink-0 snap-start rounded-lg object-cover sm:w-full" />
            ) : null,
          )}
        </div>
      )}

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/?cat=${l.category}`} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
            {lang === 'hi' ? cat?.name_hi : cat?.name}
          </Link>
          {l.checked && (
            <Badge variant="outline" className="border-leaf/30 text-leaf" title={t(lang, 'checked_hint')}>
              <BadgeCheckIcon /> {t(lang, 'checked')}
            </Badge>
          )}
          {r.used_by > 0 && (
            <Badge variant="secondary">
              {r.used_by === 1 ? t(lang, 'used_by_one') : t(lang, 'used_by', { n: r.used_by })}
            </Badge>
          )}
        </div>
        <h1 className="font-heading text-3xl leading-tight text-foreground sm:text-4xl">{l.title}</h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
          <span>{t(lang, `kind_${l.kind}` as Key)}</span>
          {owner && (
            <Link href={`/u/${owner.id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
              {t(lang, 'listed_by', { name: owner.name || t(lang, 'someone') })}
              {owner.department && <span className="font-normal text-muted-foreground">, {owner.department}</span>}
            </Link>
          )}
          {l.city && (
            <span className="inline-flex items-center gap-1">
              <MapPinIcon className="size-4" aria-hidden /> {l.city}
            </span>
          )}
        </div>
        <BadgeList badges={badges ?? []} lang={lang} />
      </header>

      {l.offer && (
        <p className="flex items-start gap-3 rounded-lg bg-accent px-4 py-3 text-accent-foreground">
          <TagIcon className="mt-1 size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-semibold">{t(lang, 'tsbi_offer')}: </span>
            {l.offer}
          </span>
        </p>
      )}

      {l.description && <p className="max-w-prose text-lg leading-relaxed whitespace-pre-line">{l.description}</p>}

      {mine ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border p-4">
          <p className="flex-1 text-muted-foreground">{t(lang, 'your_listing')}</p>
          <Button asChild variant="outline">
            <Link href={`/me/listing?id=${l.id}`}>
              <PencilIcon /> {t(lang, 'edit')}
            </Link>
          </Button>
          <form action={deleteListing.bind(null, l.id)}>
            <Button variant="destructive">{t(lang, 'delete')}</Button>
          </form>
        </div>
      ) : (
        <ListingActions
          listingId={l.id}
          title={l.title}
          whatsapp={owner?.whatsapp ?? null}
          saved={Boolean(saved)}
          labels={{
            chat: t(lang, 'chat'),
            call: t(lang, 'call'),
            whatsapp: t(lang, 'whatsapp_btn'),
            save: t(lang, 'save_listing'),
            saved: t(lang, 'saved'),
            share: t(lang, 'share'),
            copied: t(lang, 'link_copied'),
          }}
        />
      )}

      {r.recs.length > 0 && (
        <section aria-labelledby="recs" className="space-y-4">
          <h2 id="recs" className="text-lg font-semibold">
            {t(lang, 'recommendations')}
          </h2>
          <ul className="space-y-4">
            {r.recs.map((x) => (
              <li key={x.asker_id + x.at} className="border-l-4 border-marigold pl-4">
                {x.testimonial && <p className="text-lg">“{x.testimonial}”</p>}
                <p className="mt-1 text-sm text-muted-foreground">{x.name}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  )
}
