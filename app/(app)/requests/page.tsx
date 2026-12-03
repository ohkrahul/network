import { daysAgo, me, namesFor } from '@/lib/session'
import { sql } from '@/lib/db'
import { aiEnabled } from '@/lib/ai'
import { t } from '@/lib/i18n'
import { RequestRow, type RequestLite } from '@/components/request-row'
import { RequestForm } from '@/components/request-form'

const ORDER = { today: 0, week: 1, anytime: 2 }

export default async function RequestsPage(props: PageProps<'/requests'>) {
  const { lang } = await me()
  const sp = await props.searchParams
  const since = await daysAgo(30)
  const [categories, data] = await Promise.all([
    sql<{ slug: string; name: string; name_hi: string }>`select slug, name, name_hi from categories order by name`,
    sql<RequestLite>`select id, title, city, urgency, budget_inr, status, requester_id, created_at from requests
      where status <> 'closed' and created_at > ${since} order by created_at desc limit 200`,
  ])
  // Urgent first, then newest. Requests drop off the board after 30 days (they stay searchable).
  const requests = data.sort(
    (a, b) => ORDER[a.urgency] - ORDER[b.urgency] || Date.parse(b.created_at) - Date.parse(a.created_at),
  )
  const names = await namesFor(requests.map((r) => r.requester_id))

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem] lg:items-start">
      <section>
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{t(lang, 'requests_title')}</h1>
        {requests.length ? (
          <ul className="mt-6 divide-y rounded-xl border">
            {requests.map((r) => (
              <RequestRow key={r.id} r={r} lang={lang} who={names[r.requester_id]?.name} />
            ))}
          </ul>
        ) : (
          <p className="mt-6 text-muted-foreground">{t(lang, 'no_requests')}</p>
        )}
      </section>
      <aside className="rounded-xl border bg-secondary/50 p-5 lg:sticky lg:top-8">
        <h2 className="text-lg font-semibold">{t(lang, 'post_request')}</h2>
        <RequestForm
          lang={lang}
          ai={aiEnabled()}
          initialTitle={typeof sp.new === 'string' ? sp.new.slice(0, 120) : ''}
          initialCategory={typeof sp.cat === 'string' ? sp.cat : ''}
          categories={(categories ?? []).map((c) => ({ slug: c.slug, name: lang === 'hi' ? c.name_hi : c.name }))}
        />
      </aside>
    </div>
  )
}
