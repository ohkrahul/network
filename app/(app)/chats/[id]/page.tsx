import Link from 'next/link'
import { notFound } from 'next/navigation'
import { LockIcon } from 'lucide-react'
import { me, signed } from '@/lib/supabase'
import { t, type Key } from '@/lib/i18n'
import { Thread, type Message } from './thread'
import { Outcome, ReportDialog } from './outcome'

export default async function ChatPage(props: PageProps<'/chats/[id]'>) {
  const { supabase, uid, lang } = await me()
  const { id } = await props.params
  const { data: c } = await supabase.from('connections').select('*').eq('id', id).maybeSingle()
  // Admins can see a connection's status, but the chat itself is only for the two people in it.
  if (!c || ![c.asker_id, c.helper_id].includes(uid)) notFound()

  const otherId = c.asker_id === uid ? c.helper_id : c.asker_id
  const [{ data: messages }, { data: other }, { data: about }] = await Promise.all([
    supabase.from('messages').select('*').eq('connection_id', id).order('created_at').limit(500),
    otherId
      ? supabase.from('profiles').select('id, name, department, whatsapp').eq('id', otherId).single()
      : Promise.resolve({ data: null }),
    c.listing_id
      ? supabase.from('listings').select('id, title').eq('id', c.listing_id).maybeSingle()
      : c.request_id
        ? supabase.from('requests').select('id, title').eq('id', c.request_id).maybeSingle()
        : Promise.resolve({ data: null }),
  ])
  const msgs = (messages ?? []) as Message[]
  const fileUrls = await signed('chat-files', msgs.filter((m) => m.attachment_path).map((m) => m.attachment_path!))
  const acceptedQuote = [...msgs].reverse().find((m) => m.kind === 'quote' && m.quote_accepted_at)
  const otherName = other?.name || t(lang, 'deleted_user')
  const wa = other?.whatsapp?.replace(/[^\d]/g, '').replace(/^(?=\d{10}$)/, '91')

  const labels = Object.fromEntries(
    (
      [
        'type_message', 'send', 'send_quote', 'quote', 'q_amount', 'q_timeline', 'accept_quote', 'accepted', 'attach',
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
            <ReportDialog connectionId={id} labels={labels} />
          </div>
        </div>
        <Outcome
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
