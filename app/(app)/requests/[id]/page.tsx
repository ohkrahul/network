import Link from 'next/link'
import { notFound } from 'next/navigation'
import { LockIcon, MapPinIcon, CheckIcon } from 'lucide-react'
import { me, namesFor } from '@/lib/session'
import { sql } from '@/lib/db'
import { thumbs as thumbUrls } from '@/lib/media'
import { inr, t } from '@/lib/i18n'
import { acceptQuote, closeRequest, startChat } from '@/app/actions'
import { ListingRow, type ListingLite } from '@/components/listing-row'
import { StatusBadge, UrgencyBadge } from '@/components/request-row'
import { ReplyForm } from '@/components/reply-form'
import { ShareButton } from '@/components/listing-actions'
import { Button } from '@/components/ui/button'

export default async function RequestPage(props: PageProps<'/requests/[id]'>) {
  const { uid, lang } = await me()
  const { id } = await props.params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const [r] = await sql`select id, requester_id, title, category, details, city, urgency, budget_inr, status, created_at
    from requests where id = ${id}`
  if (!r) notFound()

  const [replies, ls, myListings] = await Promise.all([
    sql<{ id: string; author_id: string; body: string; listing_id: string | null; created_at: string }>`
      select id, author_id, body, listing_id, created_at from replies where request_id = ${id} order by created_at`,
    sql<ListingLite>`select id, title, kind, city, offer, offer_days_left, checked, photos, owner_id, is_active, category, vouch_count from listing_cards
      where category = ${r.category} and is_active and owner_id <> ${r.requester_id} order by checked desc limit 6`,
    sql<{ id: string; title: string }>`select id, title from listings where owner_id = ${uid} and is_active`,
  ])
  const attached = [...new Set(replies.map((x) => x.listing_id).filter(Boolean))] as string[]
  const attachedRows = attached.length
    ? await sql<{ id: string; title: string }>`select id, title from listings where id = any(${attached}::uuid[])`
    : []
  const listingTitle = Object.fromEntries(attachedRows.map((x) => [x.id, x.title]))
  const names = await namesFor([r.requester_id, ...replies.map((x) => x.author_id), ...ls.map((l) => l.owner_id)])
  const thumbs = thumbUrls(ls.map((l) => l.photos[0]))
  const mine = r.requester_id === uid
  // Compare quotes (Thumbtack-style): only the person who asked, and only quotes helpers sent in their chats.
  // A newer quote in the same chat is a revision, so each helper shows only their latest.
  const quotes = mine
    ? await sql<{ id: number; quote_amount_inr: number; quote_timeline: string | null; quote_accepted_at: string | null; connection_id: string; helper_id: string | null }>`
        select * from (
          select distinct on (c.id) m.id, m.quote_amount_inr, m.quote_timeline, m.quote_accepted_at, c.id as connection_id, c.helper_id
          from messages m join connections c on c.id = m.connection_id
          where c.request_id = ${id} and c.asker_id = ${uid} and m.kind = 'quote' and m.sender_id = c.helper_id
          order by c.id, m.created_at desc, m.id desc
        ) q order by quote_amount_inr, id`
    : []
  const quoteNames = await namesFor(quotes.map((q) => q.helper_id))
  const fmt = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
      <article className="space-y-8">
        <header className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <UrgencyBadge urgency={r.urgency} lang={lang} />
            <StatusBadge status={r.status} lang={lang} />
          </div>
          <h1 className="font-heading text-2xl font-semibold leading-tight tracking-tight text-ink sm:text-3xl">{r.title}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
            <Link href={`/u/${r.requester_id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
              {t(lang, 'r_posted_by', { name: names[r.requester_id]?.name || t(lang, 'someone') })}
            </Link>
            {r.city && (
              <span className="inline-flex items-center gap-1">
                <MapPinIcon className="size-4" aria-hidden /> {r.city}
              </span>
            )}
            {r.budget_inr != null && (
              <span>
                {t(lang, 'budget')} {inr(r.budget_inr)}
              </span>
            )}
            <time dateTime={r.created_at}>{fmt(r.created_at)}</time>
          </div>
          {r.details && <p className="max-w-prose text-lg leading-relaxed whitespace-pre-line">{r.details}</p>}
        </header>

        <div className="flex flex-wrap items-center gap-2">
          {mine ? (
            <>
              <p className="mr-auto text-muted-foreground">{t(lang, 'your_request')}</p>
              {r.status !== 'closed' && (
                <form action={closeRequest.bind(null, r.id)}>
                  <Button variant="outline">{t(lang, 'mark_closed')}</Button>
                </form>
              )}
            </>
          ) : (
            <form action={startChat.bind(null, { requestId: r.id })}>
              <Button size="lg">
                <LockIcon /> {t(lang, 'reply_private')}
              </Button>
            </form>
          )}
          <ShareButton title={r.title} label={t(lang, 'share')} copied={t(lang, 'link_copied')} />
        </div>

        {quotes.length > 0 && (
          <section aria-labelledby="quotes" className="rounded-xl border bg-background p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="quotes" className="text-lg font-semibold text-ink">
                {t(lang, 'quotes_title')} ({quotes.length})
              </h2>
              <p className="text-sm text-muted-foreground">{t(lang, 'quotes_hint')}</p>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm tabular-nums">
                <thead className="text-muted-foreground">
                  <tr className="border-b">
                    <th className="py-2 pr-3 font-medium">{t(lang, 'quote_from')}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t(lang, 'q_amount')}</th>
                    <th className="py-2 pr-3 font-medium">{t(lang, 'quote_timeline')}</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {quotes.map((q) => (
                    <tr key={q.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-3 font-medium">{(q.helper_id && quoteNames[q.helper_id]?.name) || t(lang, 'deleted_user')}</td>
                      <td className="py-2.5 pr-3 text-right font-semibold">{inr(q.quote_amount_inr)}</td>
                      <td className="py-2.5 pr-3 text-muted-foreground">{q.quote_timeline ?? ''}</td>
                      <td className="py-2.5">
                        <div className="flex justify-end gap-2">
                          {q.quote_accepted_at ? (
                            <span className="inline-flex items-center gap-1 font-medium text-leaf">
                              <CheckIcon className="size-4" aria-hidden /> {t(lang, 'accepted')}
                            </span>
                          ) : (
                            <form action={acceptQuote.bind(null, q.id)}>
                              <Button size="sm">{t(lang, 'quote_accept')}</Button>
                            </form>
                          )}
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/chats/${q.connection_id}`}>{t(lang, 'open_chat')}</Link>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section aria-labelledby="answers" className="space-y-4">
          <h2 id="answers" className="text-lg font-semibold">
            {t(lang, 'answers')} ({replies?.length ?? 0})
          </h2>
          {replies?.length ? (
            <ol className="space-y-5">
              {replies.map((a) => (
                <li key={a.id} className="border-l-2 pl-4">
                  <div className="flex flex-wrap items-baseline gap-x-3 text-sm text-muted-foreground">
                    <Link href={`/u/${a.author_id}`} className="font-semibold text-foreground underline-offset-4 hover:underline">
                      {names[a.author_id]?.name || t(lang, 'someone')}
                    </Link>
                    <time dateTime={a.created_at}>{fmt(a.created_at)}</time>
                  </div>
                  <p className="mt-1 max-w-prose whitespace-pre-line">{a.body}</p>
                  <div className="mt-2 flex flex-wrap gap-3 text-sm">
                    {a.listing_id && listingTitle[a.listing_id] && (
                      <Link href={`/l/${a.listing_id}`} className="text-primary underline underline-offset-4">
                        {listingTitle[a.listing_id]}
                      </Link>
                    )}
                    {mine && a.author_id !== uid && (
                      <form action={startChat.bind(null, { requestId: r.id, helperId: a.author_id })}>
                        <button className="inline-flex items-center gap-1 text-primary underline underline-offset-4">
                          <LockIcon className="size-3.5" /> {t(lang, 'reply_private')}
                        </button>
                      </form>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted-foreground">{t(lang, 'no_answers')}</p>
          )}
          <ReplyForm requestId={r.id} lang={lang} myListings={myListings ?? []} />
        </section>
      </article>

      {ls.length > 0 && (
        <aside aria-labelledby="matching" className="lg:sticky lg:top-8">
          <h2 id="matching" className="text-lg font-semibold">
            {t(lang, 'matching')}
          </h2>
          <ul className="mt-3 grid gap-3">
            {ls.map((l) => (
              <ListingRow key={l.id} l={l} lang={lang} owner={names[l.owner_id]?.name} thumb={thumbs[l.photos[0]]} />
            ))}
          </ul>
        </aside>
      )}
    </div>
  )
}
