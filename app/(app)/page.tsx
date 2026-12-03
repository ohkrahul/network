import Link from 'next/link'
import { MessageCircleQuestionIcon, ReplyIcon, SearchIcon } from 'lucide-react'
import { daysAgo, me, namesFor, signed } from '@/lib/supabase'
import { embedText } from '@/lib/ai'
import { t, type Lang } from '@/lib/i18n'
import { ListingRow, LISTING_COLUMNS, type ListingLite } from '@/components/listing-row'
import { RequestRow, REQUEST_COLUMNS, type RequestLite } from '@/components/request-row'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

type Hit = { kind: string; id: string; title: string; snippet: string; category: string; city: string; parent_id: string | null }

export default async function Home(props: PageProps<'/'>) {
  const { supabase, lang } = await me()
  const sp = await props.searchParams
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 200) : ''
  const city = typeof sp.city === 'string' ? sp.city.trim().slice(0, 60) : ''
  const cat = typeof sp.cat === 'string' ? sp.cat : ''

  const [{ data: categories }, { data: cityRows }] = await Promise.all([
    supabase.from('categories').select('slug, name, name_hi').order('name'),
    supabase.from('listings').select('city').eq('is_active', true).neq('city', '').limit(500),
  ])
  const cities = [...new Set((cityRows ?? []).map((r) => r.city))].sort()
  const catName = (slug: string) => {
    const c = categories?.find((x) => x.slug === slug)
    return c ? (lang === 'hi' ? c.name_hi : c.name) : slug
  }

  return (
    <div className="space-y-10">
      <form action="/" className="rounded-xl bg-primary p-4 sm:p-6">
        <label htmlFor="q" className="font-heading text-2xl text-primary-foreground sm:text-3xl">
          {t(lang, 'r_title')}
        </label>
        <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_12rem_auto]">
          <Input
            id="q"
            name="q"
            defaultValue={q}
            placeholder={t(lang, 'search_placeholder')}
            className="h-12 bg-background text-base"
            enterKeyHint="search"
          />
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
          <Button type="submit" size="lg" variant="secondary" className="h-12">
            <SearchIcon /> {t(lang, 'search_btn')}
          </Button>
        </div>
      </form>

      {q ? (
        <Results q={q} city={city} lang={lang} catName={catName} />
      ) : cat ? (
        <CategoryView cat={cat} lang={lang} title={catName(cat)} />
      ) : (
        <>
          <section aria-labelledby="cats">
            <h2 id="cats" className="text-lg font-semibold">
              {t(lang, 'browse_categories')}
            </h2>
            <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {(categories ?? []).map((c) => (
                <li key={c.slug}>
                  <Link
                    href={`/?cat=${c.slug}`}
                    className="flex h-full min-h-16 items-center rounded-lg border-2 border-primary/15 px-4 py-3 font-heading text-lg leading-tight text-primary hover:border-primary hover:bg-primary hover:text-primary-foreground"
                  >
                    {lang === 'hi' ? c.name_hi : c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <Landing lang={lang} />
        </>
      )}
    </div>
  )
}

async function Results({ q, city, lang, catName }: { q: string; city: string; lang: Lang; catName: (s: string) => string }) {
  const { supabase } = await me()
  const q_embedding = await embedText(q)
  const { data } = await supabase.rpc('search_all', { q, q_embedding, city_filter: city || null })
  const hits = (data ?? []) as Hit[]
  const listingIds = hits.filter((h) => h.kind === 'listing').map((h) => h.id)
  const { data: rows } = listingIds.length
    ? await supabase.from('listings').select(LISTING_COLUMNS).in('id', listingIds)
    : { data: [] }
  const byId = new Map((rows ?? []).map((r) => [r.id, r as ListingLite]))
  const listings = listingIds.map((id) => byId.get(id)).filter(Boolean) as ListingLite[]
  const others = hits.filter((h) => h.kind !== 'listing')
  const [names, thumbs] = await Promise.all([
    namesFor(listings.map((l) => l.owner_id)),
    signed('listing-photos', listings.map((l) => l.photos[0]).filter(Boolean)),
  ])

  if (!hits.length) {
    return (
      <div className="rounded-xl border border-dashed p-8 text-center">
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
        <ul className="mt-3 divide-y rounded-xl border">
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
                {h.kind === 'reply' ? (
                  <ReplyIcon className="mt-1 size-5 shrink-0 text-muted-foreground" aria-label={t(lang, 'answer')} />
                ) : (
                  <MessageCircleQuestionIcon className="mt-1 size-5 shrink-0 text-primary" aria-label={t(lang, 'request')} />
                )}
                <div className="min-w-0">
                  <p className="font-semibold">{h.title}</p>
                  {h.snippet && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{h.snippet}</p>}
                  <p className="mt-1 text-sm text-muted-foreground">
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

async function CategoryView({ cat, lang, title }: { cat: string; lang: Lang; title: string }) {
  const { supabase } = await me()
  const [{ data: listings }, { data: requests }] = await Promise.all([
    supabase
      .from('listings')
      .select(LISTING_COLUMNS)
      .eq('category', cat)
      .eq('is_active', true)
      .order('checked', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(100),
    supabase
      .from('requests')
      .select(REQUEST_COLUMNS)
      .eq('category', cat)
      .neq('status', 'closed')
      .gt('created_at', await daysAgo(30))
      .order('created_at', { ascending: false })
      .limit(20),
  ])
  const ls = (listings ?? []) as ListingLite[]
  const rs = (requests ?? []) as RequestLite[]
  const [names, thumbs] = await Promise.all([
    namesFor([...ls.map((l) => l.owner_id), ...rs.map((r) => r.requester_id)]),
    signed('listing-photos', ls.map((l) => l.photos[0]).filter(Boolean)),
  ])
  return (
    <div className="space-y-8">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="font-heading text-3xl text-primary">{title}</h1>
        <Link href="/" className="text-sm underline underline-offset-4">
          {t(lang, 'back')}
        </Link>
      </div>
      {ls.length ? (
        <ul className="divide-y rounded-xl border">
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

async function Landing({ lang }: { lang: Lang }) {
  const { supabase } = await me()
  const [{ data: urgent }, { data: recent }] = await Promise.all([
    supabase
      .from('requests')
      .select(REQUEST_COLUMNS)
      .eq('urgency', 'today')
      .eq('status', 'open')
      .gt('created_at', await daysAgo(3))
      .order('created_at', { ascending: false })
      .limit(5),
    supabase.from('listings').select(LISTING_COLUMNS).eq('is_active', true).order('created_at', { ascending: false }).limit(8),
  ])
  const rs = (urgent ?? []) as RequestLite[]
  const ls = (recent ?? []) as ListingLite[]
  const [names, thumbs] = await Promise.all([
    namesFor([...ls.map((l) => l.owner_id), ...rs.map((r) => r.requester_id)]),
    signed('listing-photos', ls.map((l) => l.photos[0]).filter(Boolean)),
  ])
  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <section aria-labelledby="urgent">
        <h2 id="urgent" className="text-lg font-semibold">
          {t(lang, 'urgent_now')}
        </h2>
        {rs.length ? (
          <ul className="mt-3 divide-y rounded-xl border">
            {rs.map((r) => (
              <RequestRow key={r.id} r={r} lang={lang} who={names[r.requester_id]?.name} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-muted-foreground">
            <Link href="/requests" className="underline underline-offset-4">
              {t(lang, 'no_requests')}
            </Link>
          </p>
        )}
      </section>
      <section aria-labelledby="recent">
        <h2 id="recent" className="text-lg font-semibold">
          {t(lang, 'recent_listings')}
        </h2>
        {ls.length ? (
          <ul className="mt-3 divide-y rounded-xl border">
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
  )
}
