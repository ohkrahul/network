import Link from 'next/link'
import { HashIcon } from 'lucide-react'
import { me } from '@/lib/session'
import { sql } from '@/lib/db'
import { t } from '@/lib/i18n'
import { NewInRoom } from '@/components/room'

type RoomRow = {
  slug: string
  name: string
  name_hi: string
  last_id: number | null
  last_at: string | null
  last_body: string | null
  last_name: string | null
  today: number
}

export default async function RoomsPage() {
  const { lang } = await me()
  // Busiest-recently first: each room with its latest message and how many in the last 24 hours.
  const rooms = await sql<RoomRow>`select r.slug, r.name, r.name_hi, m.id as last_id, m.created_at as last_at,
      m.body as last_body, p.name as last_name,
      (select count(*) from room_messages x where x.room = r.slug and x.deleted_at is null
        and x.created_at > now() - interval '24 hours')::int as today
    from rooms r
    left join lateral (select id, created_at, body, sender_id from room_messages
      where room = r.slug and deleted_at is null order by id desc limit 1) m on true
    left join profiles p on p.id = m.sender_id
    where not r.archived
    order by m.id desc nulls last, r.created_at`
  const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

  return (
    <div className="max-w-3xl">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{t(lang, 'rooms_title')}</h1>
      <p className="mt-1 text-muted-foreground">{t(lang, 'rooms_sub')}</p>
      <ul className="mt-6 divide-y rounded-xl border bg-background">
        {rooms.map((r) => (
          <li key={r.slug}>
            <Link href={`/rooms/${r.slug}`} className="flex gap-4 px-4 py-4 hover:bg-secondary/70">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                <HashIcon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="font-semibold text-ink">{lang === 'hi' && r.name_hi ? r.name_hi : r.name}</span>
                  <NewInRoom slug={r.slug} lastId={r.last_id} label={t(lang, 'room_new')} />
                  {r.last_at && <time className="ml-auto shrink-0 text-xs text-muted-foreground">{when(r.last_at)}</time>}
                </span>
                <span className="mt-0.5 block truncate text-sm text-muted-foreground">
                  {r.last_body ? `${r.last_name}: ${r.last_body}` : t(lang, 'room_empty')}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
