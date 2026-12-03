import Link from 'next/link'
import { daysAgo, me, namesFor } from '@/lib/session'
import { sql } from '@/lib/db'
import { aiEnabled } from '@/lib/ai'
import { t, type Key } from '@/lib/i18n'
import { RequestRow, type RequestLite } from '@/components/request-row'
import { RequestForm } from '@/components/request-form'
import { AutoSelect } from '@/components/auto-select'

const TYPES = ['need', 'question', 'discussion'] as const
const SORTS = ['new', 'top', 'unanswered', 'following'] as const
const SORT_LABEL: Record<(typeof SORTS)[number], Key> = { new: 'sort_new', top: 'sort_top', unanswered: 'sort_unanswered', following: 'sort_following' }

/** Community: needs, questions and discussions on one board (the URL stays /requests). */
export default async function CommunityPage(props: PageProps<'/requests'>) {
  const { uid, lang } = await me()
  const sp = await props.searchParams
  const type = TYPES.find((x) => x === sp.type) ?? ''
  const sort = SORTS.find((x) => x === sp.sort) ?? 'new'
  const topic = typeof sp.topic === 'string' ? sp.topic.slice(0, 40) : ''
  const since = await daysAgo(30)
  const [categories, posts] = await Promise.all([
    sql<{ slug: string; name: string; name_hi: string }>`select slug, name, name_hi from categories order by name`,
    // New: needed-today first, then newest. Top: Helpful votes count double, then answers.
    // A need leaves the board after 30 days (it stays searchable); questions and discussions stay.
    sql<RequestLite>`select * from (
        select r.id, r.title, r.city, r.urgency, r.budget_inr, r.status, r.requester_id, r.created_at, r.type,
          (select count(*) from replies x where x.request_id = r.id)::int as answers,
          (select count(*) from reply_votes v join replies x on x.id = v.reply_id where x.request_id = r.id)::int as votes
        from requests r
        where r.status <> 'closed' and (r.type <> 'need' or r.created_at > ${since})
          and (${type}::text = '' or r.type = ${type}) and (${topic}::text = '' or r.category = ${topic})
          and (${sort}::text <> 'following'
               or exists (select 1 from request_follows f where f.request_id = r.id and f.user_id = ${uid}))
      ) p
      where ${sort}::text <> 'unanswered' or p.answers = 0
      order by case when ${sort}::text = 'top' then p.votes * 2 + p.answers end desc nulls last,
        case when ${sort}::text <> 'top' then (case p.urgency when 'today' then 0 when 'week' then 1 else 2 end) end,
        p.created_at desc
      limit 200`,
  ])
  const names = await namesFor(posts.map((r) => r.requester_id))
  const href = (o: { type?: string; sort?: string }) => {
    const q = new URLSearchParams()
    const ty = o.type ?? type
    const so = o.sort ?? sort
    if (ty) q.set('type', ty)
    if (topic) q.set('topic', topic)
    if (so !== 'new') q.set('sort', so)
    const s = q.toString()
    return s ? `/requests?${s}` : '/requests'
  }
  const chip = 'rounded-full border bg-background px-3 py-1 hover:border-primary aria-[current]:border-primary aria-[current]:bg-accent aria-[current]:text-primary'

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <section className="min-w-0">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{t(lang, 'requests_title')}</h1>
        <p className="mt-1 text-muted-foreground">
          {t(lang, 'community_sub')}{' '}
          <Link href="/rooms" className="font-medium text-primary underline underline-offset-4">
            {t(lang, 'live_rooms')}
          </Link>
        </p>
        <a href="#post" className="mt-4 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground lg:hidden">
          {t(lang, 'post_community')}
        </a>

        <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
          {(['', ...TYPES] as const).map((k) => (
            <Link key={k || 'all'} href={href({ type: k })} aria-current={type === k ? 'true' : undefined} className={chip}>
              {t(lang, k ? `type_${k}` : 'filter_all')}
            </Link>
          ))}
          <form action="/requests" className="ml-auto">
            {type && <input type="hidden" name="type" value={type} />}
            {sort !== 'new' && <input type="hidden" name="sort" value={sort} />}
            <AutoSelect
              name="topic"
              defaultValue={topic}
              aria-label={t(lang, 'topic_label')}
              className="h-9 max-w-52 rounded-lg border border-input bg-background px-2 text-sm"
            >
              <option value="">{t(lang, 'topic_all')}</option>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {lang === 'hi' ? c.name_hi : c.name}
                </option>
              ))}
            </AutoSelect>
          </form>
        </div>
        <nav aria-label={t(lang, 'sort_label')} className="mt-3 flex flex-wrap gap-1 border-b text-sm">
          {SORTS.map((k) => (
            <Link
              key={k}
              href={href({ sort: k })}
              aria-current={sort === k ? 'page' : undefined}
              className="-mb-px border-b-2 border-transparent px-3 py-2 text-muted-foreground hover:text-ink aria-[current]:border-primary aria-[current]:font-medium aria-[current]:text-ink"
            >
              {t(lang, SORT_LABEL[k])}
            </Link>
          ))}
        </nav>

        {posts.length ? (
          <ul className="mt-4 divide-y rounded-xl border bg-background">
            {posts.map((r) => (
              <RequestRow key={r.id} r={r} lang={lang} who={names[r.requester_id]?.name} />
            ))}
          </ul>
        ) : (
          <p className="mt-6 text-muted-foreground">{t(lang, 'no_posts')}</p>
        )}
      </section>
      <aside id="post" className="scroll-mt-6 rounded-xl border bg-secondary/50 p-5 lg:sticky lg:top-8">
        <h2 className="text-lg font-semibold">{t(lang, 'post_community')}</h2>
        <RequestForm
          lang={lang}
          ai={aiEnabled()}
          initialTitle={typeof sp.new === 'string' ? sp.new.slice(0, 120) : ''}
          initialCategory={typeof sp.cat === 'string' ? sp.cat : ''}
          initialType={type}
          categories={categories.map((c) => ({ slug: c.slug, name: lang === 'hi' ? c.name_hi : c.name }))}
        />
      </aside>
    </div>
  )
}
