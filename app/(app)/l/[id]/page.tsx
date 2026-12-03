import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BadgeCheckIcon, ClockIcon, HeartHandshakeIcon, IndianRupeeIcon, MapIcon, MapPinIcon, PencilIcon, TagIcon } from 'lucide-react'
import { me, namesFor } from '@/lib/session'
import { sql } from '@/lib/db'
import { media, thumbs as thumbUrls } from '@/lib/media'
import { CategoryIcon } from '@/lib/category-icons'
import { inr, t, type Key } from '@/lib/i18n'
import { deleteListing } from '@/app/actions'
import { ConfirmDelete } from '@/components/confirm-delete'
import { ListingActions } from '@/components/listing-actions'
import { endsLabel, LISTING_GRID, ListingRow, type ListingLite } from '@/components/listing-row'
import { BadgeList } from '@/components/badge-list'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

type Recs = { used_by: number; recs: { asker_id: string; name: string; testimonial: string | null; at: string }[] }

export default async function ListingPage(props: PageProps<'/l/[id]'>) {
  const { uid, profile, lang } = await me()
  const { id } = await props.params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  // Hidden listings are visible only to their owner and admins.
  const [l] = await sql`select l.id, l.owner_id, l.kind, l.title, l.category, l.description, l.city, l.photos, l.items,
      l.hours, l.service_area, l.price_note, l.checked, l.is_active, c.offer, c.offer_days_left, c.vouch_count
    from listings l join listing_cards c on c.id = l.id
    where l.id = ${id} and (l.is_active or l.owner_id = ${uid} or ${profile.is_admin})`
  if (!l) notFound()
  const items = l.items as { name: string; price_inr: number | null; note: string; photo: string | null }[]

  const [[owner], [cat], [{ r }], [{ badges }], [{ saved }], vouchers, similar] = await Promise.all([
    sql`select id, name, department, whatsapp from profiles where id = ${l.owner_id}`,
    sql`select name, name_hi from categories where slug = ${l.category}`,
    sql<{ r: Recs }>`select listing_recommendations(${id}) as r`,
    sql<{ badges: string[] }>`select user_badges(${l.owner_id}) as badges`,
    sql<{ saved: number }>`select count(*) as saved from saves where listing_id = ${id} and user_id = ${uid}`,
    sql<{ user_id: string; name: string }>`select v.user_id, p.name from vouches v join profiles p on p.id = v.user_id
      where v.listing_id = ${id} order by v.created_at limit 20`,
    sql<ListingLite>`select id, title, kind, city, offer, offer_days_left, checked, photos, owner_id, is_active, category, vouch_count
      from listing_cards where category = ${l.category} and is_active and id <> ${id}
      order by checked desc, vouch_count desc, updated_at desc limit 4`,
  ])
  const photos = media(l.photos)
  const itemPhotos = thumbUrls(items.map((i) => i.photo).filter((p): p is string => Boolean(p)))
  const similarNames = await namesFor(similar.map((s) => s.owner_id))
  const similarThumbs = thumbUrls(similar.map((s) => s.photos[0]))
  const iVouched = vouchers.some((v) => v.user_id === uid)
  const details = [
    l.hours && { icon: ClockIcon, label: t(lang, 'biz_hours'), value: l.hours },
    l.service_area && { icon: MapIcon, label: t(lang, 'biz_area'), value: l.service_area },
    l.price_note && { icon: IndianRupeeIcon, label: t(lang, 'biz_price'), value: l.price_note },
  ].filter(Boolean) as { icon: typeof ClockIcon; label: string; value: string }[]
  const mine = l.owner_id === uid

  return (
    <article className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start xl:gap-12">
      <div className="min-w-0 space-y-8">
      {l.photos.length === 0 && (
        <div className="flex h-40 items-center justify-center rounded-xl bg-accent/60 text-primary">
          <CategoryIcon slug={l.category} className="size-12" strokeWidth={1.4} aria-hidden />
        </div>
      )}
      {l.photos.length > 0 && (
        <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0">
          {l.photos.map((p: string) =>
            !photos[p] ? null : p.startsWith('video/') ? (
              <video key={p} src={photos[p]} controls preload="metadata" playsInline className="aspect-4/3 w-4/5 shrink-0 snap-start rounded-lg bg-foreground object-cover sm:w-full" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p} src={photos[p]} alt="" className="aspect-4/3 w-4/5 shrink-0 snap-start rounded-lg object-cover sm:w-full" />
            ),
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
        <h1 className="font-heading text-2xl font-semibold leading-tight tracking-tight text-ink sm:text-3xl">{l.title}</h1>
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
        {vouchers.length > 0 && (
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <HeartHandshakeIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span>
              <span className="font-medium text-ink">{t(lang, 'vouched_by_n', { n: l.vouch_count })}</span>
              {': '}
              {vouchers.map((v) => v.name || t(lang, 'someone')).join(', ')}
            </span>
          </p>
        )}
      </header>

      {details.length > 0 && (
        <dl className="grid gap-3 rounded-xl border bg-background p-4 sm:grid-cols-3">
          {details.map((d) => (
            <div key={d.label} className="flex gap-3">
              <d.icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <div className="min-w-0">
                <dt className="text-sm text-muted-foreground">{d.label}</dt>
                <dd className="font-medium">{d.value}</dd>
              </div>
            </div>
          ))}
        </dl>
      )}

      {l.offer && (
        <p className="flex items-start gap-3 rounded-lg bg-accent px-4 py-3 text-accent-foreground">
          <TagIcon className="mt-1 size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-semibold">{t(lang, 'tsbi_offer')}: </span>
            {l.offer}
            {l.offer_days_left != null && <span className="ml-2 text-sm opacity-80">({endsLabel(l.offer_days_left, lang)})</span>}
          </span>
        </p>
      )}

      {l.description && <p className="max-w-prose text-lg leading-relaxed whitespace-pre-line">{l.description}</p>}

      {items.length > 0 && (
        <section aria-labelledby="items" className="space-y-3">
          <h2 id="items" className="text-lg font-semibold text-ink">
            {t(lang, 'items_title').replace(/ \(.*\)$/, '')}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {items.map((i) => (
              <li key={i.name} className="flex gap-3 rounded-xl border bg-background p-3">
                {i.photo && itemPhotos[i.photo] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={itemPhotos[i.photo]} alt="" className="size-16 shrink-0 rounded-lg object-cover" />
                ) : (
                  <div className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                    <CategoryIcon slug={l.category} className="size-6" strokeWidth={1.6} aria-hidden />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-medium">{i.name}</p>
                  <p className="text-sm font-semibold text-primary">{i.price_inr != null ? inr(i.price_inr) : t(lang, 'price_on_request')}</p>
                  {i.note && <p className="mt-0.5 text-sm text-muted-foreground">{i.note}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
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

      {similar.length > 0 && (
        <section aria-labelledby="similar" className="space-y-3">
          <h2 id="similar" className="text-lg font-semibold text-ink">
            {t(lang, 'similar')}
          </h2>
          <ul className={LISTING_GRID}>
            {similar.map((s) => (
              <ListingRow key={s.id} l={s} lang={lang} owner={similarNames[s.owner_id]?.name} thumb={similarThumbs[s.photos[0]]} />
            ))}
          </ul>
        </section>
      )}
      </div>
      <aside className="lg:sticky lg:top-8">
        <div className="space-y-4 rounded-xl border bg-background p-5">
          <p className="text-sm font-medium text-muted-foreground">{t(lang, mine ? 'manage' : 'get_in_touch')}</p>
          {mine ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="w-full text-muted-foreground">{t(lang, 'your_listing')}</p>
              <Button asChild variant="outline">
                <Link href={`/me/listing?id=${l.id}`}>
                  <PencilIcon /> {t(lang, 'edit')}
                </Link>
              </Button>
              <ConfirmDelete
                action={deleteListing.bind(null, l.id)}
                labels={{ delete: t(lang, 'delete'), title: t(lang, 'delete_listing_title'), body: t(lang, 'delete_listing_body'), cancel: t(lang, 'cancel') }}
              />
            </div>
          ) : (
            <ListingActions
              listingId={l.id}
              title={l.title}
              whatsapp={owner?.whatsapp ?? null}
              saved={Boolean(saved)}
              vouched={iVouched}
              labels={{
                vouch: t(lang, 'vouch'),
                vouched: t(lang, 'vouched'),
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
        </div>
      </aside>
    </article>
  )
}
