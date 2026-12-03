import Link from 'next/link'
import { me, namesFor } from '@/lib/session'
import { sql } from '@/lib/db'
import { t, type Key } from '@/lib/i18n'
import { IndianRupeeIcon, PaperclipIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Initials } from '@/components/initials'

type Chat = {
  id: string
  other_id: string | null
  listing_id: string | null
  request_id: string | null
  status: string
  last_body: string | null
  last_kind: string | null
  last_at: string
  unread: boolean
}

export default async function ChatsPage() {
  const { uid, lang } = await me()
  const chats = await sql<Chat>`select * from my_chats(${uid})`
  const listingIds = chats.map((c) => c.listing_id).filter(Boolean) as string[]
  const requestIds = chats.map((c) => c.request_id).filter(Boolean) as string[]
  const [names, about] = await Promise.all([
    namesFor(chats.map((c) => c.other_id)),
    sql<{ id: string; title: string }>`select id, title from listings where id = any(${listingIds}::uuid[])
      union all select id, title from requests where id = any(${requestIds}::uuid[])`,
  ])
  const titles = Object.fromEntries(about.map((x) => [x.id, x.title]))

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{t(lang, 'chats_title')}</h1>
      {chats.length ? (
        <ul className="mt-6 divide-y rounded-xl border">
          {chats.map((c) => {
            const about = titles[c.listing_id ?? ''] ?? titles[c.request_id ?? '']
            const name = (c.other_id && names[c.other_id]?.name) || t(lang, 'deleted_user')
            const preview =
              c.last_kind === 'quote' ? (
                <><IndianRupeeIcon className="inline size-3.5" aria-hidden /> {t(lang, 'quote')}</>
              ) : c.last_kind === 'file' ? (
                <><PaperclipIcon className="inline size-3.5" aria-hidden /> {c.last_body}</>
              ) : (
                c.last_body
              )
            return (
              <li key={c.id}>
                <Link href={`/chats/${c.id}`} className="flex items-start gap-3 px-4 py-4 hover:bg-secondary/70">
                  <span className="relative">
                    <Initials name={name} />
                    {c.unread && <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-background bg-primary" aria-label="unread" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className={`truncate ${c.unread ? 'font-bold' : 'font-semibold'}`}>{name}</p>
                      <time dateTime={c.last_at} className="shrink-0 text-sm text-muted-foreground">
                        {new Date(c.last_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                      </time>
                    </div>
                    {about && <p className="truncate text-sm text-primary">{about}</p>}
                    <div className="mt-1 flex items-center gap-2">
                      <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{preview}</p>
                      {c.status !== 'introduced' && (
                        <Badge variant="secondary" className={c.status === 'closed_won' ? 'text-leaf' : ''}>
                          {t(lang, `status_${c.status}` as Key)}
                        </Badge>
                      )}
                    </div>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="mt-8 rounded-xl border border-dashed bg-background p-8 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/illustrations/begin-chat.svg" alt="" className="mx-auto mb-5 h-36 w-auto" />
          <p className="mx-auto max-w-prose text-muted-foreground">{t(lang, 'no_chats')}</p>
        </div>
      )}
    </div>
  )
}
