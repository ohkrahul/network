import { me } from '@/lib/session'
import { sql } from '@/lib/db'
import { inr, t, type Key, type Lang } from '@/lib/i18n'

type Summary = {
  totals: Record<'people_listed' | 'listings' | 'requests' | 'questions' | 'answers' | 'referrals' | 'referred_deals' | 'connections' | 'deals' | 'value_inr' | 'saved_inr', number>
  monthly: { month: string; connections: number; deals: number; value_inr: number }[]
  categories: { category: string; category_hi: string; connections: number; deals: number; value_inr: number }[]
  top_helpers: { id: string; name: string; helped: number }[]
}

// Series colours (validated for colour-blind separation): connections = ledger red, deals = marigold.
const C1 = 'var(--chart-1)'
const C2 = 'var(--chart-2)'

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })

export default async function ImpactPage() {
  const { lang } = await me()
  const [{ s }] = await sql<{ s: Summary }>`select impact_summary() as s`
  const months = s.monthly.slice(-12)
  const counts: [Key, number][] = [
    ['t_people_listed', s.totals.people_listed],
    ['t_listings', s.totals.listings],
    ['t_requests', s.totals.requests],
    ['t_questions', s.totals.questions ?? 0],
    ['t_answers', s.totals.answers],
    ['t_connections', s.totals.connections],
    ['t_deals', s.totals.deals],
    ['t_referrals', s.totals.referrals ?? 0],
    ['t_referred_deals', s.totals.referred_deals ?? 0],
  ]

  return (
    <div className="space-y-14">
      <div className="grid gap-14 xl:grid-cols-2 xl:items-start">
      <header className="space-y-6">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{t(lang, 'impact_title')}</h1>
        <div className="grid gap-6 sm:grid-cols-2">
          <Figure value={inr(s.totals.value_inr)} label={t(lang, 't_value')} />
          <Figure value={inr(s.totals.saved_inr)} label={t(lang, 't_saved')} />
        </div>
        {/* A ledger, like a bahi-khata page: label, dotted leader, figure. */}
        <dl className="grid gap-x-10 sm:grid-cols-2">
          {counts.map(([k, v]) => (
            <div key={k} className="flex items-baseline gap-2 py-2">
              <dt className="text-muted-foreground">{t(lang, k)}</dt>
              <span className="flex-1 border-b-2 border-dotted border-border" aria-hidden />
              <dd className="text-xl font-semibold tabular-nums">{v.toLocaleString('en-IN')}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted-foreground">{t(lang, 'self_reported')}</p>
      </header>

      {months.length > 0 && <Monthly months={months} lang={lang} />}
      </div>

      <div className="grid gap-14 xl:grid-cols-[3fr_2fr] xl:items-start">

      {s.categories.length > 0 && (
        <section aria-labelledby="cats" className="space-y-4">
          <h2 id="cats" className="text-xl font-semibold">
            {t(lang, 'by_category')}
          </h2>
          <ul className="space-y-3">
            {s.categories.slice(0, 12).map((c) => {
              const max = s.categories[0].connections || 1
              return (
                <li key={c.category} className="grid grid-cols-[minmax(7rem,12rem)_1fr] items-center gap-3 sm:grid-cols-[14rem_1fr_9rem]">
                  <span className="truncate">{lang === 'hi' ? c.category_hi : c.category}</span>
                  <div className="flex items-center gap-2">
                    <div
                      className="h-5 rounded-r-[4px]"
                      style={{ width: `${(c.connections / max) * 100}%`, minWidth: 4, background: C1 }}
                      role="img"
                      aria-label={`${t(lang, 't_connections')}: ${c.connections}`}
                    />
                    <span className="text-sm tabular-nums">{c.connections}</span>
                  </div>
                  <span className="col-start-2 text-sm text-muted-foreground tabular-nums sm:col-start-auto sm:text-right">
                    {t(lang, 't_deals')}: {c.deals}
                    {c.value_inr > 0 && `, ${inr(c.value_inr)}`}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {s.top_helpers.length > 0 && (
        <section aria-labelledby="helpers" className="space-y-4">
          <h2 id="helpers" className="text-xl font-semibold">
            {t(lang, 'top_helpers')}
          </h2>
          <ol className="grid gap-x-10 sm:grid-cols-2 xl:grid-cols-1">
            {s.top_helpers.map((h, i) => (
              <li key={h.id} className="flex items-baseline gap-3 border-b py-3">
                <span className="w-6 font-heading text-lg font-semibold text-primary">{i + 1}</span>
                <span className="flex-1 font-medium">{h.name}</span>
                <span className="text-sm text-muted-foreground">{t(lang, 'helped_n', { n: h.helped })}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      </div>
    </div>
  )
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div className="border-l-4 border-primary pl-4">
      <p className="font-heading text-3xl font-semibold leading-none tracking-tight text-ink tabular-nums sm:text-4xl">{value}</p>
      <p className="mt-2 text-muted-foreground">{label}</p>
    </div>
  )
}

function Monthly({ months, lang }: { months: Summary['monthly']; lang: Lang }) {
  const max = Math.max(1, ...months.map((m) => m.connections))
  const last = months[months.length - 1]
  const Bar = ({ v, color, label }: { v: number; color: string; label: string }) => (
    <div
      tabIndex={0}
      aria-label={label}
      className="group relative flex h-full flex-1 items-end outline-none"
    >
      <div className="w-full rounded-t-[4px]" style={{ height: `${(v / max) * 100}%`, minHeight: v ? 4 : 0, background: color }} />
      <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md bg-foreground px-2 py-1 text-xs whitespace-nowrap text-background group-hover:block group-focus-visible:block">
        {label}
      </span>
    </div>
  )

  return (
    <section aria-labelledby="monthly" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="monthly" className="text-xl font-semibold">
          {t(lang, 'by_month')}
        </h2>
        <div className="flex gap-4 text-sm">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded-sm" style={{ background: C1 }} /> {t(lang, 't_connections')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded-sm" style={{ background: C2 }} /> {t(lang, 't_deals')}
          </span>
        </div>
      </div>
      <div className="border-b">
        <div className="flex h-48 items-end gap-3 sm:gap-5">
          {months.map((m) => (
            <div key={m.month} className="flex h-full max-w-24 flex-1 items-end gap-0.5">
              <Bar v={m.connections} color={C1} label={`${monthLabel(m.month)}, ${t(lang, 't_connections')}: ${m.connections}`} />
              <Bar v={m.deals} color={C2} label={`${monthLabel(m.month)}, ${t(lang, 't_deals')}: ${m.deals}, ${inr(m.value_inr)}`} />
            </div>
          ))}
        </div>
      </div>
      <div className="flex gap-3 text-xs text-muted-foreground sm:gap-5">
        {months.map((m) => (
          <span key={m.month} className="max-w-24 flex-1 text-center">
            {monthLabel(m.month)}
          </span>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {monthLabel(last.month)}: {t(lang, 't_connections')} {last.connections}, {t(lang, 't_deals')} {last.deals}, {inr(last.value_inr)}
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer text-primary underline-offset-4 hover:underline">{t(lang, 'table')}</summary>
        <table className="mt-3 w-full text-left tabular-nums">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 font-medium">{t(lang, 'month')}</th>
              <th className="py-1 font-medium">{t(lang, 't_connections')}</th>
              <th className="py-1 font-medium">{t(lang, 't_deals')}</th>
              <th className="py-1 font-medium">{t(lang, 'value')}</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month} className="border-t">
                <td className="py-1">{monthLabel(m.month)}</td>
                <td className="py-1">{m.connections}</td>
                <td className="py-1">{m.deals}</td>
                <td className="py-1">{inr(m.value_inr)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}
