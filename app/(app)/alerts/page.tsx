import Link from 'next/link'
import { me } from '@/lib/session'
import { sql } from '@/lib/db'
import { t } from '@/lib/i18n'
import { markAlertsRead } from '@/app/actions'
import { cn } from '@/lib/utils'

export default async function AlertsPage() {
  const { uid, lang } = await me()
  const data = await sql<{ id: number; body: string; link: string; read_at: string | null; created_at: string }>`
    select id, body, link, read_at, created_at from notifications where user_id = ${uid} order by id desc limit 100`
  // Opening the list counts as reading it; the rows below still show which ones were new.
  if (data.some((n) => !n.read_at)) await markAlertsRead()

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{t(lang, 'notifications')}</h1>
      {data?.length ? (
        <ul className="mt-6 divide-y rounded-xl border">
          {data.map((n) => (
            <li key={n.id}>
              <Link href={n.link} className="flex items-start gap-3 px-4 py-4 hover:bg-secondary/70">
                <span className={cn('mt-2 size-2.5 shrink-0 rounded-full', n.read_at ? 'bg-transparent' : 'bg-primary')} />
                <div className="min-w-0 flex-1">
                  <p className={cn(!n.read_at && 'font-semibold')}>{n.body}</p>
                  <time dateTime={n.created_at} className="text-sm text-muted-foreground">
                    {new Date(n.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                  </time>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-8 rounded-xl border border-dashed bg-background p-8 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/illustrations/my-notifications.svg" alt="" className="mx-auto mb-5 h-36 w-auto" />
          <p className="mx-auto max-w-prose text-muted-foreground">{t(lang, 'no_notifications')}</p>
        </div>
      )}
    </div>
  )
}
