import Link from 'next/link'
import { BadgeCheckIcon, MapPinIcon } from 'lucide-react'
import { t, type Key, type Lang } from '@/lib/i18n'
import { categoryIcon } from '@/lib/category-icons'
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
  category?: string
  is_active?: boolean
}

/** Grid class for a list of listing cards: one column on phones, more as the screen widens. */
export const LISTING_GRID = 'grid gap-3 sm:grid-cols-2 2xl:grid-cols-3'

/** One directory entry: shop photo (or its category's icon), name, who and where, any TSBI offer. */
export function ListingRow({ l, owner, thumb, lang }: { l: ListingLite; owner?: string; thumb?: string; lang: Lang }) {
  const Icon = categoryIcon(l.category)
  return (
    <li>
      <Link
        href={`/l/${l.id}`}
        className="group flex h-full gap-4 rounded-xl border bg-card p-3.5 transition-colors hover:border-primary/40 hover:bg-accent/25 focus-visible:border-primary"
      >
        <div className="size-20 shrink-0 overflow-hidden rounded-lg">
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center bg-accent text-primary">
              <Icon className="size-8" strokeWidth={1.6} aria-hidden />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="leading-snug font-semibold text-ink group-hover:text-primary">{l.title}</p>
            {l.checked && (
              <Badge variant="outline" className="shrink-0 border-leaf/30 text-leaf">
                <BadgeCheckIcon /> {t(lang, 'checked')}
              </Badge>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
            <span>{t(lang, `kind_${l.kind}` as Key)}</span>
            {l.city && (
              <span className="inline-flex items-center gap-1">
                <MapPinIcon className="size-3.5" aria-hidden />
                {l.city}
              </span>
            )}
            {l.is_active === false && <Badge variant="secondary">{t(lang, 'hidden')}</Badge>}
          </div>
          {owner && <p className="mt-0.5 truncate text-sm text-muted-foreground">{t(lang, 'listed_by', { name: owner })}</p>}
          {l.offer && (
            <p className="mt-2 inline-block rounded-md bg-accent px-2 py-0.5 text-sm font-medium text-accent-foreground">{l.offer}</p>
          )}
        </div>
      </Link>
    </li>
  )
}
