import Link from 'next/link'
import { notFound } from 'next/navigation'
import { LockIcon } from 'lucide-react'
import { me } from '@/lib/session'
import { sql } from '@/lib/db'
import { media } from '@/lib/media'
import { t, type Key } from '@/lib/i18n'
import { Thread, type Message } from './thread'
import { Outcome } from './outcome'
import { ReportDialog } from '@/components/report-dialog'

export default async function ChatPage(props: PageProps<'/chats/[id]'>) {
  const { uid, lang } = await me()
  const { id } = await props.params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  // Admins can see a connection's status on /admin, but the chat itself is only for the two people in it.
  const [c] = await sql`select * from connections where id = ${id} and ${uid} in (asker_id, helper_id)`
  if (!c) notFound()

  const otherId: string | null = c.asker_id === uid ? c.helper_id : c.asker_id
  const [msgs, [other], [about]] = await Promise.all([
    sql<Message>`select id, connection_id, sender_id, kind, body, quote_amount_inr, quote_timeline, quote_accepted_at, attachment_path, created_at
      from (select * from messages where connection_id = ${id} order by id desc limit 500) m order by id`,
    otherId ? sql`select id, name, department, whatsapp from profiles where id = ${otherId}` : Promise.resolve([]),
    c.listing_id
      ? sql`select id, title from listings where id = ${c.listing_id}`
      : c.request_id
        ? sql`select id, title from requests where id = ${c.request_id}`
        : Promise.resolve([]),
  ])
  const fileUrls = media(msgs.map((m) => m.attachment_path!).filter(Boolean))
  const acceptedQuote = [...msgs].reverse().find((m) => m.kind === 'quote' && m.quote_accepted_at)
  const otherName = other?.name || t(lang, 'deleted_user')
  const wa = other?.whatsapp?.replace(/[^\d]/g, '').replace(/^(?=\d{10}$)/, '91')

  const labels = Object.fromEntries(
    (
      [
        'type_message', 'send', 'send_quote', 'quote', 'uploading', 'q_amount', 'q_timeline', 'accept_quote', 'accepted', 'attach',
        'file_too_big', 'error_generic', 'cancel', 'how_did_it_go', 'deal_done', 'didnt_happen', 'still_talking',
        'deal_value', 'saved_amount', 'testimonial_ph', 'rough_ok', 'save', 'report', 'report_ph', 'reported',
        'status_introduced', 'status_talking', 'status_closed_won', 'status_closed_lost',
      ] as Key[]
    ).map((k) => [k, t(lang, k)]),
  ) as Record<Key, string>

  return (
    <div className="mx-auto flex max-w-3xl flex-col">
      <header className="space-y-3 border-b pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold">
              {other ? (
                <Link href={`/u/${other.id}`} className="underline-offset-4 hover:underline">
                  {otherName}
                </Link>
              ) : (
                otherName
              )}
            </h1>
            {about && (
              <Link
                href={c.listing_id ? `/l/${about.id}` : `/requests/${about.id}`}
                className="text-sm text-primary underline-offset-4 hover:underline"
              >
                {t(lang, 'about_listing', { title: about.title })}
              </Link>
            )}
          </div>
          <div className="flex gap-2">
            {wa && (
              <a
                href={`https://wa.me/${wa}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center rounded-lg border px-3 text-sm font-medium hover:bg-muted"
              >
                {t(lang, 'continue_whatsapp')}
              </a>
            )}
            <ReportDialog link={`/chats/${id}`} labels={labels} />
          </div>
        </div>
        <Outcome
          key={acceptedQuote?.id ?? 'no-quote'}
          connectionId={id}
          status={c.status}
          iAmAsker={c.asker_id === uid}
          otherName={otherName}
          recommendLabel={t(lang, 'recommend', { name: otherName })}
          defaults={{
            value: c.value_inr ?? acceptedQuote?.quote_amount_inr ?? null,
            saved: c.saved_inr,
            recommend: c.recommend,
            testimonial: c.testimonial,
          }}
          labels={labels}
        />
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <LockIcon className="size-3.5" aria-hidden /> {t(lang, 'private_note')}
        </p>
      </header>
      <Thread connectionId={id} uid={uid} initial={msgs} fileUrls={fileUrls} labels={labels} />
    </div>
  )
}
