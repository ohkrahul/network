import Link from 'next/link'
import { BadgeCheckIcon, MapPinIcon, StoreIcon } from 'lucide-react'
import { t, type Key, type Lang } from '@/lib/i18n'
import { Badge } from '@/components/ui/badge'

export type ListingLite = {
  id: string
  title: string
  kind: string
  city: string
  offer: string | null
  checked: boolean
  photos: string[]
  owner_id: string
  is_active?: boolean
}

/** One directory entry, like a line in a phone book with a shop photo. */
export function ListingRow({
  l,
  owner,
  thumb,
  lang,
}: {
  l: ListingLite
  owner?: string
  thumb?: string
  lang: Lang
}) {
  return (
    <li>
      <Link href={`/l/${l.id}`} className="flex gap-4 px-4 py-4 hover:bg-secondary/70 focus-visible:bg-secondary/70">
        <div className="size-16 shrink-0 overflow-hidden rounded-md bg-secondary">
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" className="size-full object-cover" />
          ) : (
            <StoreIcon className="m-auto mt-5 size-6 text-muted-foreground" aria-hidden />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <p className="text-base leading-snug font-semibold">{l.title}</p>
            {l.checked && (
              <Badge variant="outline" className="shrink-0 border-leaf/30 text-leaf">
                <BadgeCheckIcon /> {t(lang, 'checked')}
              </Badge>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>{t(lang, `kind_${l.kind}` as Key)}</span>
            {owner && <span>{t(lang, 'listed_by', { name: owner })}</span>}
            {l.city && (
              <span className="inline-flex items-center gap-1">
                <MapPinIcon className="size-3.5" aria-hidden />
                {l.city}
              </span>
            )}
            {l.is_active === false && <Badge variant="secondary">{t(lang, 'hidden')}</Badge>}
          </div>
          {l.offer && (
            <p className="mt-2 inline-block rounded bg-accent px-2 py-0.5 text-sm text-accent-foreground">{l.offer}</p>
          )}
        </div>
      </Link>
    </li>
  )
}

export const LISTING_COLUMNS = 'id, title, kind, city, offer, checked, photos, owner_id, is_active'
