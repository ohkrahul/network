import Link from 'next/link'
import { AwardIcon, HandHelpingIcon, MessageCircleQuestionIcon, MessagesSquareIcon, ReplyIcon, SearchIcon } from 'lucide-react'
import { daysAgo, me, namesFor } from '@/lib/session'
import { sql } from '@/lib/db'
import { thumbs as thumbUrls } from '@/lib/media'
import { embedText } from '@/lib/ai'
import { t, type Lang } from '@/lib/i18n'
import { LISTING_GRID, ListingRow, type ListingLite } from '@/components/listing-row'
import { RequestRow, type RequestLite } from '@/components/request-row'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CategoryPhoto } from '@/lib/category-photo'

type Hit = { kind: string; id: string; title: string; snippet: string; category: string; city: string; parent_id: string | null }

export default async function Home(props: PageProps<'/'>) {
  const { uid, lang } = await me()
  const sp = await props.searchParams
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 200) : ''
  const city = typeof sp.city === 'string' ? sp.city.trim().slice(0, 60) : ''
  const cat = typeof sp.cat === 'string' ? sp.cat : ''
  const filter = sp.f === 'checked' || sp.f === 'offer' ? sp.f : ''
  const sort = sp.sort === 'new' ? 'new' : 'vouched'

  const [categories, cityRows, [{ active, owner }]] = await Promise.all([
    sql<{ slug: string; name: string; name_hi: string; n: number }>`select c.slug, c.name, c.name_hi,
      (select count(*) from listings l where l.category = c.slug and l.is_active)::int as n from categories c order by c.name`,
    sql<{ city: string }>`select distinct city from listings where is_active and city <> '' order by city limit 500`,
    // Newcomers see how it works; business owners (an active listing) see their week instead of "add a listing".
    sql<{ active: boolean; owner: boolean }>`select exists(select 1 from listings where owner_id = ${uid})
      or exists(select 1 from requests where requester_id = ${uid})
      or exists(select 1 from connections where ${uid} in (asker_id, helper_id)) as active,
      exists(select 1 from listings where owner_id = ${uid} and is_active) as owner`,
  ])
  const cities = cityRows.map((r) => r.city)
  const catName = (slug: string) => {
    const c = categories.find((x) => x.slug === slug)
    return c ? (lang === 'hi' ? c.name_hi : c.name) : slug
  }

  return (
    <div className="space-y-10">
      <form action="/" className="rounded-2xl border bg-background px-5 py-6 sm:px-8 sm:py-7">
        <label htmlFor="q" className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {t(lang, 'r_title')}
        </label>
        <p className="mt-1 text-muted-foreground">{t(lang, 'hero_sub')}</p>
        <div className="mt-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_13rem_auto]">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              id="q"
              name="q"
              defaultValue={q}
              placeholder={t(lang, 'search_placeholder')}
              className="h-12 bg-background pl-11 text-base"
              enterKeyHint="search"
            />
          </div>
          <Input
            name="city"
            defaultValue={city}
            list="cities"
            placeholder={t(lang, 'city_placeholder')}
            aria-label={t(lang, 'f_city')}
            className="h-12 bg-background text-base"
          />
          <datalist id="cities">
            {cities.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <Button type="submit" size="lg" className="h-12 px-6">
            {t(lang, 'search_btn')}
          </Button>
        </div>
        {!q && !cat && (
          <p className="mt-4 hidden flex-wrap items-center gap-2 text-sm text-muted-foreground sm:flex">
            <span>{t(lang, 'popular')}</span>
            {['food', 'jewellery', 'insurance', 'property', 'home'].map((slug) => (
              <Link key={slug} href={`/?cat=${slug}`} className="rounded-full border px-3 py-1 text-foreground hover:border-primary hover:text-primary">
                {catName(slug)}
              </Link>
            ))}
          </p>
        )}
      </form>

      {q ? (
        <Results q={q} city={city} lang={lang} catName={catName} />
      ) : cat ? (
        <CategoryView cat={cat} lang={lang} title={catName(cat)} filter={filter} sort={sort} />
      ) : (
        <>
          {!active && (
            <section aria-labelledby="how" className="rounded-2xl border bg-background p-5 sm:p-6">
              <h2 id="how" className="text-lg font-semibold text-ink">
                {t(lang, 'how_title')}
              </h2>
              <ol className="mt-4 grid gap-5 sm:grid-cols-3">
                {(['how_1', 'how_2', 'how_3'] as const).map((k, i) => (
                  <li key={k} className="flex gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                      {i + 1}
                    </span>
                    <p className="text-sm text-muted-foreground">{t(lang, k)}</p>
                  </li>
                ))}
              </ol>
            </section>
          )}
          <section aria-labelledby="cats">
            <h2 id="cats" className="text-lg font-semibold text-ink">
              {t(lang, 'browse_categories')}
            </h2>
            <ul className="mt-4 grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6">
              {categories.map((c) => (
                <li key={c.slug}>
                  <Link href={`/?cat=${c.slug}`} className="group block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                    <span className="relative block aspect-4/3 overflow-hidden rounded-xl bg-muted">
                      <CategoryPhoto
                        slug={c.slug}
                        sizes="(min-width: 1536px) 15vw, (min-width: 1024px) 18vw, (min-width: 640px) 25vw, 33vw"
                        className="transition-transform duration-300 group-hover:scale-105"
                      />
                    </span>
                    <span className="mt-2 block text-sm leading-tight font-medium text-ink group-hover:text-primary sm:text-[0.95rem]">
                      {lang === 'hi' ? c.name_hi : c.name}
                    </span>
                    {c.n > 0 && <span className="mt-0.5 block text-xs text-muted-foreground">{t(lang, 'n_listed', { n: c.n })}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <Landing lang={lang} uid={uid} owner={owner} />
        </>
      )}
    </div>
  )
}

async function Results({ q, city, lang, catName }: { q: string; city: string; lang: Lang; catName: (s: string) => string }) {
  const q_embedding = await embedText(q)
  const hits = await sql<Hit>`select * from search_all(${q}, ${q_embedding}::vector, ${city || null})`
  const listingIds = hits.filter((h) => h.kind === 'listing').map((h) => h.id)
  const rows = listingIds.length
    ? await sql<ListingLite>`select id, title, business_name, kind, city, offer, offer_days_left, checked, photos, owner_id, is_active, category, vouch_count, fave
        from listing_cards where id = any(${listingIds}::uuid[])`
    : []
  const byId = new Map(rows.map((r) => [r.id, r]))
  const listings = listingIds.map((id) => byId.get(id)).filter(Boolean) as ListingLite[]
  const others = hits.filter((h) => h.kind !== 'listing')
  const names = await namesFor(listings.map((l) => l.owner_id))
  const thumbs = thumbUrls(listings.map((l) => l.photos[0]))

  if (!hits.length) {
    return (
      <div className="rounded-xl border border-dashed bg-background p-8 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/illustrations/people-search.svg" alt="" className="mx-auto mb-5 h-36 w-auto" />
        <p className="mx-auto max-w-prose text-muted-foreground">{t(lang, 'no_results', { q })}</p>
        <Button asChild size="lg" className="mt-5">
          <Link href={`/requests?new=${encodeURIComponent(q)}`}>{t(lang, 'post_this')}</Link>
        </Button>
      </div>
    )
  }

  return (
    <Tabs defaultValue={listings.length ? 'people' : 'requests'}>
      <TabsList>
        <TabsTrigger value="people">
          {t(lang, 'tab_people')} ({listings.length})
        </TabsTrigger>
        <TabsTrigger value="requests">
          {t(lang, 'tab_requests')} ({others.length})
        </TabsTrigger>
      </TabsList>
      <TabsContent value="people">
        <ul className={`mt-3 ${LISTING_GRID}`}>
          {listings.map((l) => (
            <ListingRow key={l.id} l={l} lang={lang} owner={names[l.owner_id]?.name} thumb={thumbs[l.photos[0]]} />
          ))}
        </ul>
        <p className="mt-4 text-sm text-muted-foreground">
          <Link href={`/requests?new=${encodeURIComponent(q)}`} className="underline underline-offset-4">
            {t(lang, 'post_this')}
          </Link>
        </p>
      </TabsContent>
      <TabsContent value="requests">
        <ul className="mt-3 divide-y rounded-xl border">
          {others.map((h) => (
            <li key={h.kind + h.id}>
              <Link
                href={`/requests/${h.parent_id ?? h.id}`}
                className="flex gap-3 px-4 py-4 hover:bg-secondary/70"
              >
                {(() => {
                  const Icon = { reply: ReplyIcon, question: MessageCircleQuestionIcon, discussion: MessagesSquareIcon }[h.kind] ?? HandHelpingIcon
                  return <Icon className="mt-1 size-5 shrink-0 text-primary" aria-hidden />
                })()}
                <div className="min-w-0">
                  <p className="font-semibold">{h.title}</p>
                  {h.snippet && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{h.snippet}</p>}
                  <p className="mt-1 text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">{t(lang, `type_${h.kind as 'need' | 'question' | 'discussion' | 'reply'}`)}</span>
                    {', '}
                    {catName(h.category)}
                    {h.city && `, ${h.city}`}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </TabsContent>
    </Tabs>
  )
}

async function CategoryView({ cat, lang, title, filter, sort }: { cat: string; lang: Lang; title: string; filter: string; sort: string }) {
  const since = await daysAgo(30)
  const [ls, rs] = await Promise.all([
    sql<ListingLite>`select id, title, business_name, kind, city, offer, offer_days_left, checked, photos, owner_id, is_active, category, vouch_count, fave from listing_cards
      where category = ${cat} and is_active
        and (${filter}::text <> 'checked' or checked) and (${filter}::text <> 'offer' or offer is not null)
      order by case when ${sort}::text = 'new' then created_at end desc nulls last, checked desc, vouch_count desc, updated_at desc
      limit 100`,
    sql<RequestLite>`select id, title, city, urgency, budget_inr, status, requester_id, created_at, type from requests
      where category = ${cat} and type <> 'discussion' and status <> 'closed' and created_at > ${since} order by created_at desc limit 20`,
  ])
  const names = await namesFor([...ls.map((l) => l.owner_id), ...rs.map((r) => r.requester_id)])
  const thumbs = thumbUrls(ls.map((l) => l.photos[0]))
  return (
    <div className="space-y-8">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{title}</h1>
        <Link href="/" className="text-sm underline underline-offset-4">
          {t(lang, 'back')}
        </Link>
      </div>
      <nav aria-label={title} className="flex flex-wrap items-center gap-2 text-sm">
        {([['', 'filter_all'], ['checked', 'filter_checked'], ['offer', 'filter_offer']] as const).map(([f, k]) => (
          <Link
            key={k}
            href={`/?cat=${cat}${f ? `&f=${f}` : ''}${sort === 'new' ? '&sort=new' : ''}`}
            aria-current={filter === f ? 'true' : undefined}
            className="rounded-full border bg-background px-3 py-1 hover:border-primary aria-[current]:border-primary aria-[current]:bg-accent aria-[current]:text-primary"
          >
            {t(lang, k)}
          </Link>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {([['vouched', 'sort_vouched'], ['new', 'sort_new']] as const).map(([s, k]) => (
          <Link
            key={k}
            href={`/?cat=${cat}${filter ? `&f=${filter}` : ''}${s === 'new' ? '&sort=new' : ''}`}
            aria-current={sort === s ? 'true' : undefined}
            className="rounded-full px-3 py-1 text-muted-foreground hover:text-primary aria-[current]:font-medium aria-[current]:text-ink"
          >
            {t(lang, k)}
          </Link>
        ))}
      </nav>
      {ls.length ? (
        <ul className={`${LISTING_GRID}`}>
          {ls.map((l) => (
            <ListingRow key={l.id} l={l} lang={lang} owner={names[l.owner_id]?.name} thumb={thumbs[l.photos[0]]} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t(lang, 'no_results', { q: title })}</p>
      )}
      {rs.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">{t(lang, 'requests_title')}</h2>
          <ul className="mt-3 divide-y rounded-xl border">
            {rs.map((r) => (
              <RequestRow key={r.id} r={r} lang={lang} who={names[r.requester_id]?.name} />
            ))}
          </ul>
        </section>
      )}
      <Button asChild variant="outline">
        <Link href={`/requests?cat=${cat}`}>{t(lang, 'post_request')}</Link>
      </Button>
    </div>
  )
}

async function Landing({ lang, uid, owner }: { lang: Lang; uid: string; owner: boolean }) {
  const [since, weekAgo, monthAgo] = await Promise.all([daysAgo(3), daysAgo(7), daysAgo(30)])
  const [rs, ls, trending, mine, [week], [faves]] = await Promise.all([
    sql<RequestLite>`select id, title, city, urgency, budget_inr, status, requester_id, created_at from requests
      where type = 'need' and urgency = 'today' and status = 'open' and created_at > ${since} order by created_at desc limit 5`,
    sql<ListingLite>`select c.id, c.title, c.business_name, c.kind, c.city, c.offer, c.offer_days_left, c.checked, c.photos, c.owner_id, c.is_active, c.category, c.vouch_count, c.fave
      from listing_cards c join (select listing_id, sum(views) as v from listing_views where day > ist_today() - 7 group by listing_id) t on t.listing_id = c.id
      where c.is_active order by t.v desc limit 4`,
    sql<ListingLite>`select id, title, business_name, kind, city, offer, offer_days_left, checked, photos, owner_id, is_active, category, vouch_count, fave from listing_cards
      where is_active order by created_at desc limit 8`,
    // Open requests (30 days) in the categories this person lists in, not their own.
    owner
      ? sql<RequestLite>`select id, title, city, urgency, budget_inr, status, requester_id, created_at, type from requests
          where status = 'open' and type <> 'discussion' and requester_id <> ${uid} and created_at > ${monthAgo}
            and category in (select category from listings where owner_id = ${uid} and is_active)
          order by created_at desc`
      : [],
    owner
      ? sql<{ views: number; chats: number }>`select
          coalesce((select sum(v.views) from listing_views v join listings l on l.id = v.listing_id
            where l.owner_id = ${uid} and v.day > ist_today() - 7), 0)::int as views,
          (select count(*) from connections c join listings l on l.id = c.listing_id
            where l.owner_id = ${uid} and c.created_at > ${weekAgo})::int as chats`
      : [undefined],
    sql<{ year: number; open: boolean; winners: string[]; closes_label: string }>`select year, winners,
        (announced_at is null and now() between opens_at and closes_at) as open,
        to_char((closes_at - interval '1 second') at time zone 'Asia/Kolkata', 'FMDD Mon YYYY') as closes_label
      from fave_seasons
      where (announced_at is null and now() between opens_at and closes_at) or announced_at > now() - interval '60 days'
      order by year desc limit 1`,
  ])
  const winners = faves && !faves.open && faves.winners.length
    ? await sql<ListingLite>`select id, title, business_name, kind, city, offer, offer_days_left, checked, photos, owner_id, is_active, category, vouch_count, fave
        from listing_cards where id = any(${faves.winners}::uuid[]) and is_active order by array_position(${faves.winners}::uuid[], id)`
    : []
  const names = await namesFor([...[...ls, ...trending, ...winners].map((l) => l.owner_id), ...[...rs, ...mine].map((r) => r.requester_id)])
  const thumbs = thumbUrls([...ls, ...trending, ...winners].map((l) => l.photos[0]))
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <div className="min-w-0 space-y-10">
      {faves?.open && (
        <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-marigold/40 bg-marigold/10 p-5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-marigold text-[#3d2800]">
            <AwardIcon className="size-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-ink">{t(lang, 'faves_title', { year: faves.year })}</h2>
            <p className="text-sm text-muted-foreground">{t(lang, 'faves_open', { date: faves.closes_label })}</p>
          </div>
          <Button asChild>
            <Link href="/faves">{t(lang, 'faves_cta')}</Link>
          </Button>
        </section>
      )}
      {winners.length > 0 && (
        <section aria-labelledby="faves">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="faves" className="flex items-center gap-2 text-lg font-semibold text-ink">
              <AwardIcon className="size-5 text-marigold" aria-hidden /> {t(lang, 'faves_title', { year: faves!.year })}
            </h2>
            <Link href="/faves" className="text-sm underline underline-offset-4">
              {t(lang, 'faves_see_all')}
            </Link>
          </div>
          <ul className={`mt-3 ${LISTING_GRID}`}>
            {winners.slice(0, 4).map((l) => (
              <ListingRow key={l.id} l={l} lang={lang} owner={names[l.owner_id]?.name} thumb={thumbs[l.photos[0]]} />
            ))}
          </ul>
        </section>
      )}
      {mine.length > 0 && (
        <section aria-labelledby="for-me">
          <h2 id="for-me" className="text-lg font-semibold text-ink">
            {t(lang, 'biz_requests_title')}
          </h2>
          <ul className="mt-3 divide-y rounded-xl border bg-background">
            {mine.slice(0, 5).map((r) => (
              <RequestRow key={r.id} r={r} lang={lang} who={names[r.requester_id]?.name} />
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="urgent">
        <h2 id="urgent" className="text-lg font-semibold text-ink">
          {t(lang, 'urgent_now')}
        </h2>
        {rs.length ? (
          <ul className="mt-3 divide-y rounded-xl border bg-background">
            {rs.map((r) => (
              <RequestRow key={r.id} r={r} lang={lang} who={names[r.requester_id]?.name} />
            ))}
          </ul>
        ) : (
          <div className="mt-3 flex items-center gap-5 rounded-xl border border-dashed bg-background p-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/illustrations/people-search.svg" alt="" className="hidden h-24 w-auto sm:block" />
            <div>
              <p className="text-muted-foreground">{t(lang, 'no_requests_today')}</p>
              <Button asChild variant="outline" className="mt-3">
                <Link href="/requests">{t(lang, 'post_request')}</Link>
              </Button>
            </div>
          </div>
        )}
      </section>
      {trending.length > 0 && (
        <section aria-labelledby="trending">
          <h2 id="trending" className="text-lg font-semibold text-ink">
            {t(lang, 'trending')}
          </h2>
          <ul className={`mt-3 ${LISTING_GRID}`}>
            {trending.map((l) => (
              <ListingRow key={l.id} l={l} lang={lang} owner={names[l.owner_id]?.name} thumb={thumbs[l.photos[0]]} />
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="recent">
        <h2 id="recent" className="text-lg font-semibold text-ink">
          {t(lang, 'recent_listings')}
        </h2>
        {ls.length ? (
          <ul className={`mt-3 ${LISTING_GRID}`}>
            {ls.map((l) => (
              <ListingRow key={l.id} l={l} lang={lang} owner={names[l.owner_id]?.name} thumb={thumbs[l.photos[0]]} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-muted-foreground">
            <Link href="/me/listing" className="underline underline-offset-4">
              {t(lang, 'new_listing')}
            </Link>
          </p>
        )}
      </section>
      </div>
      {week ? (
        <aside aria-labelledby="biz-week" className="rounded-2xl border bg-background p-5 lg:sticky lg:top-8">
          <h2 id="biz-week" className="text-lg font-semibold text-ink">
            {t(lang, 'biz_week_title')}
          </h2>
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            {([[week.views, 'ins_views'], [week.chats, 'biz_chats'], [mine.length, 'biz_requests']] as const).map(([n, k]) => (
              <div key={k} className="flex flex-col-reverse rounded-xl bg-accent/50 px-2 py-3">
                <dt className="mt-0.5 text-xs leading-tight text-muted-foreground">{t(lang, k)}</dt>
                <dd className="text-2xl font-semibold text-ink tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
          <Button asChild variant="outline" className="mt-4 w-full">
            <Link href="/me#insights">{t(lang, 'biz_see_insights')}</Link>
          </Button>
          <Link href="/me/listing" className="mt-3 block text-center text-sm text-muted-foreground underline underline-offset-4 hover:text-primary">
            {t(lang, 'biz_add_another')}
          </Link>
        </aside>
      ) : (
      <aside className="overflow-hidden rounded-2xl border bg-background lg:sticky lg:top-8">
        <div className="flex h-44 items-center justify-center bg-accent/50 px-6 pt-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/illustrations/connecting-teams.svg" alt="" className="h-full w-auto" />
        </div>
        <div className="p-5">
          <h2 className="text-lg font-semibold text-ink">{t(lang, 'cta_title')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t(lang, 'cta_body')}</p>
          <Button asChild className="mt-4 w-full">
            <Link href="/me/listing">{t(lang, 'new_listing')}</Link>
          </Button>
        </div>
      </aside>
      )}
    </div>
  )
}
