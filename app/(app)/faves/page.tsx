import { AwardIcon } from 'lucide-react'
import { me, namesFor } from '@/lib/session'
import { sql } from '@/lib/db'
import { thumbs as thumbUrls } from '@/lib/media'
import { t } from '@/lib/i18n'
import { voteFave } from '@/app/actions'
import { LISTING_GRID, ListingRow, type ListingLite } from '@/components/listing-row'
import { Button } from '@/components/ui/button'

type Season = { year: number; open: boolean; announced: boolean; winners: string[]; closes_label: string }

/** TSBI Faves: vote while it's open (counts stay secret), then the year's winners. */
export default async function FavesPage() {
  const { uid, lang } = await me()
  const [season] = await sql<Season>`select year, winners, announced_at is not null as announced,
      (announced_at is null and now() between opens_at and closes_at) as open,
      to_char((closes_at - interval '1 second') at time zone 'Asia/Kolkata', 'FMDD Mon YYYY') as closes_label
    from fave_seasons order by year desc limit 1`

  if (!season || (!season.open && !season.announced)) {
    return (
      <div className="max-w-2xl">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">TSBI Faves</h1>
        <p className="mt-2 text-muted-foreground">{t(lang, season ? 'faves_counting' : 'faves_none')}</p>
      </div>
    )
  }

  // Open: every active colleague business except mine. Announced: the winners, in their order.
  const [listings, mine] = await Promise.all([
    season.open
      ? sql<ListingLite>`select id, title, business_name, kind, city, offer, offer_days_left, checked, photos, owner_id, is_active, category, vouch_count, fave
          from listing_cards where is_active and owner_id <> ${uid} order by category, title`
      : sql<ListingLite>`select id, title, business_name, kind, city, offer, offer_days_left, checked, photos, owner_id, is_active, category, vouch_count, fave
          from listing_cards where id = any(${season.winners}::uuid[]) order by array_position(${season.winners}::uuid[], id)`,
    season.open ? sql<{ listing_id: string }>`select listing_id from fave_votes where year = ${season.year} and user_id = ${uid}` : [],
  ])
  const voted = new Set(mine.map((v) => v.listing_id))
  const names = await namesFor(listings.map((l) => l.owner_id))
  const thumbs = thumbUrls(listings.map((l) => l.photos[0]))

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start gap-4 rounded-2xl border border-marigold/40 bg-marigold/10 p-5 sm:p-6">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-marigold text-[#3d2800]">
          <AwardIcon className="size-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{t(lang, 'faves_title', { year: season.year })}</h1>
          <p className="mt-1 text-muted-foreground">
            {season.open ? t(lang, 'faves_open', { date: season.closes_label }) : t(lang, 'faves_winners')}
          </p>
          {season.open && <p className="mt-1 text-sm text-muted-foreground">{t(lang, 'faves_secret')}</p>}
        </div>
        {season.open && (
          <p className="rounded-full bg-background px-3 py-1 text-sm font-medium text-ink">{t(lang, 'faves_left', { n: 3 - voted.size })}</p>
        )}
      </header>
      <ul className={LISTING_GRID}>
        {listings.map((l) => (
          <ListingRow
            key={l.id}
            l={l}
            lang={lang}
            owner={names[l.owner_id]?.name}
            thumb={thumbs[l.photos[0]]}
            footer={
              season.open && (
                <form action={voteFave.bind(null, l.id, !voted.has(l.id))}>
                  <Button
                    type="submit"
                    size="sm"
                    variant={voted.has(l.id) ? 'default' : 'outline'}
                    aria-pressed={voted.has(l.id)}
                    disabled={!voted.has(l.id) && voted.size >= 3}
                    className="w-full"
                  >
                    <AwardIcon /> {t(lang, voted.has(l.id) ? 'faves_voted' : 'faves_vote')}
                  </Button>
                </form>
              )
            }
          />
        ))}
      </ul>
    </div>
  )
}
