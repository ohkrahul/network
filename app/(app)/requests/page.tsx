import { daysAgo, me, namesFor } from '@/lib/supabase'
import { aiEnabled } from '@/lib/ai'
import { t } from '@/lib/i18n'
import { RequestRow, REQUEST_COLUMNS, type RequestLite } from '@/components/request-row'
import { RequestForm } from '@/components/request-form'

const ORDER = { today: 0, week: 1, anytime: 2 }

export default async function RequestsPage(props: PageProps<'/requests'>) {
  const { supabase, lang } = await me()
  const sp = await props.searchParams
  const [{ data: categories }, { data }] = await Promise.all([
    supabase.from('categories').select('slug, name, name_hi').order('name'),
    supabase
      .from('requests')
      .select(REQUEST_COLUMNS)
      .neq('status', 'closed')
      .gt('created_at', await daysAgo(30))
      .order('created_at', { ascending: false })
      .limit(200),
  ])
  // Urgent first, then newest. Requests drop off the board after 30 days (they stay searchable).
  const requests = ((data ?? []) as RequestLite[]).sort(
    (a, b) => ORDER[a.urgency] - ORDER[b.urgency] || Date.parse(b.created_at) - Date.parse(a.created_at),
  )
  const names = await namesFor(requests.map((r) => r.requester_id))

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem] lg:items-start">
      <section>
        <h1 className="font-heading text-3xl text-primary">{t(lang, 'requests_title')}</h1>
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
