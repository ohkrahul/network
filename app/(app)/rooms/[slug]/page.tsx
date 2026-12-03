import Link from 'next/link'
import { notFound } from 'next/navigation'
import { HashIcon } from 'lucide-react'
import { me } from '@/lib/session'
import { sql } from '@/lib/db'
import { t } from '@/lib/i18n'
import { Room, type RoomMessage } from '@/components/room'

export default async function RoomPage(props: PageProps<'/rooms/[slug]'>) {
  const { uid, profile, lang } = await me()
  const { slug } = await props.params
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) notFound()
  const [[room], latest] = await Promise.all([
    sql<{ slug: string; name: string; name_hi: string; archived: boolean }>`select slug, name, name_hi, archived from rooms where slug = ${slug}`,
    sql<RoomMessage>`select m.id, m.sender_id, p.name, m.body, m.created_at from room_messages m join profiles p on p.id = m.sender_id
      where m.room = ${slug} and m.deleted_at is null order by m.id desc limit 100`,
  ])
  if (!room) notFound()
  const name = lang === 'hi' && room.name_hi ? room.name_hi : room.name

  return (
    <div className="max-w-3xl">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h1 className="flex items-center gap-1 font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            <HashIcon className="size-6 text-primary" aria-hidden /> {name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t(lang, room.archived ? 'room_archived' : 'room_rules')}</p>
        </div>
        <Link href="/rooms" className="text-sm underline underline-offset-4">
          {t(lang, 'all_rooms')}
        </Link>
      </header>
      <Room
        key={slug}
        slug={slug}
        uid={uid}
        isAdmin={profile.is_admin}
        archived={room.archived}
        initial={latest.reverse()}
        labels={{
          report: t(lang, 'report'),
          report_ph: t(lang, 'report_ph'),
          reported: t(lang, 'reported'),
          placeholder: t(lang, 'room_ph', { room: name }),
          send: t(lang, 'send'),
          empty: t(lang, 'room_empty'),
          remove: t(lang, 'remove'),
        }}
      />
    </div>
  )
}
