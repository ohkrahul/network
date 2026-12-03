import Link from 'next/link'
import { me, namesFor } from '@/lib/supabase'
import { t, type Key } from '@/lib/i18n'
import { Badge } from '@/components/ui/badge'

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
  const { supabase, lang } = await me()
  const { data } = await supabase.rpc('my_chats')
  const chats = (data ?? []) as Chat[]
  const listingIds = chats.map((c) => c.listing_id).filter(Boolean) as string[]
  const requestIds = chats.map((c) => c.request_id).filter(Boolean) as string[]
  const [names, { data: ls }, { data: rs }] = await Promise.all([
    namesFor(chats.map((c) => c.other_id)),
    listingIds.length ? supabase.from('listings').select('id, title').in('id', listingIds) : Promise.resolve({ data: [] }),
    requestIds.length ? supabase.from('requests').select('id, title').in('id', requestIds) : Promise.resolve({ data: [] }),
  ])
  const titles = Object.fromEntries([...(ls ?? []), ...(rs ?? [])].map((x) => [x.id, x.title]))

  return (
    <div className="max-w-3xl">
      <h1 className="font-heading text-3xl text-primary">{t(lang, 'chats_title')}</h1>
      {chats.length ? (
        <ul className="mt-6 divide-y rounded-xl border">
          {chats.map((c) => {
            const about = titles[c.listing_id ?? ''] ?? titles[c.request_id ?? '']
            const preview =
              c.last_kind === 'quote' ? t(lang, 'quote') : c.last_kind === 'file' ? t(lang, 'attach') : c.last_body
            return (
              <li key={c.id}>
                <Link href={`/chats/${c.id}`} className="flex items-start gap-3 px-4 py-4 hover:bg-secondary/70">
                  <span
                    className={`mt-2 size-2.5 shrink-0 rounded-full ${c.unread ? 'bg-primary' : 'bg-transparent'}`}
                    aria-label={c.unread ? 'unread' : undefined}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className={`truncate ${c.unread ? 'font-bold' : 'font-semibold'}`}>
                        {(c.other_id && names[c.other_id]?.name) || t(lang, 'deleted_user')}
                      </p>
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
        <p className="mt-6 max-w-prose text-muted-foreground">{t(lang, 'no_chats')}</p>
      )}
    </div>
  )
}
