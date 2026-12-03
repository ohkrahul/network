import Link from 'next/link'
import { notFound } from 'next/navigation'
import { DownloadIcon } from 'lucide-react'
import { daysAgo, me, namesFor } from '@/lib/session'
import { sql } from '@/lib/db'
import { addRoom, announceFaves, openFaves, removeContent, setChecked, setRoomArchived } from '@/app/actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

// The concierge's weekly queue. English only: one or two people use it.
function Block({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
  <section className="space-y-3">
    <div>
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{hint}</p>
    </div>
    {children}
  </section>
)
}

function Empty() {
  return <p className="text-muted-foreground">Nothing here.</p>
}

export default async function AdminPage() {
  const { uid, profile } = await me()
  if (!profile.is_admin) notFound()

  const [twoDays, twoWeeks] = [await daysAgo(2), await daysAgo(14)]
  const [unchecked, unanswered, stale, reports, rooms, [faves]] = await Promise.all([
    sql`select id, title, owner_id, kind, created_at from listings where not checked and is_active order by created_at limit 50`,
    sql`select r.id, r.title, r.requester_id, r.created_at from requests r
      where r.status = 'open' and r.type <> 'discussion' and r.created_at < ${twoDays}
        and not exists (select 1 from replies x where x.request_id = r.id)
      order by r.created_at limit 50`,
    sql`select id, asker_id, helper_id, category, status, created_at, updated_at from connections
      where status in ('introduced', 'talking') and updated_at < ${twoWeeks} order by updated_at limit 50`,
    sql`select id, body, link, created_at, read_at from notifications where user_id = ${uid} and kind = 'report' order by id desc limit 20`,
    sql<{ slug: string; name: string; archived: boolean; n: number }>`select r.slug, r.name, r.archived,
      (select count(*) from room_messages m where m.room = r.slug and m.deleted_at is null)::int as n from rooms r order by r.archived, r.name`,
    // This year's Faves: how many people have voted (never who for what), and the winners once announced.
    sql<{ this_year: number; year: number | null; open: boolean; announced: boolean; closes_label: string | null; voters: number; winners: string[] | null }>`
      select extract(year from ist_today())::int as this_year, s.year, coalesce(s.announced_at is null and now() < s.closes_at, false) as open,
        s.announced_at is not null as announced,
        to_char((s.closes_at - interval '1 second') at time zone 'Asia/Kolkata', 'FMDD Mon YYYY') as closes_label,
        (select count(distinct user_id) from fave_votes v where v.year = s.year)::int as voters,
        (select array_agg(l.title order by array_position(s.winners, l.id)) from listings l where l.id = any(s.winners)) as winners
      from (select 1) x left join fave_seasons s on s.year = extract(year from ist_today())::int`,
  ])
  const people = await namesFor([
    ...unchecked.map((x) => x.owner_id),
    ...unanswered.map((x) => x.requester_id),
    ...stale.flatMap((x) => [x.asker_id, x.helper_id]),
  ])
  const emails = await sql<{ id: string; email: string }>`select id, email from profiles where id = any(${Object.keys(people)}::uuid[])`
  const email = Object.fromEntries(emails.map((e) => [e.id, e.email]))
  const who = (id: string | null) => (id ? `${people[id]?.name || 'Someone'} (${email[id] ?? ''})` : 'Former colleague')
  const date = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })


  return (
    <div className="space-y-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Concierge</h1>
        <Button asChild variant="outline">
          <a href="/admin/export">
            <DownloadIcon /> Export connections (CSV)
          </a>
        </Button>
      </header>

      <Block title="Reports" hint="From chats, posts and answers. You can't read chats: contact the person who reported. Posts and answers open where they are, with Remove.">
        {reports.length ? (
          <ul className="divide-y rounded-xl border">
            {reports.map((r) => (
              <li key={r.id} className="px-4 py-3">
                {r.link.startsWith('/requests/') || r.link.startsWith('/rooms/') ? (
                  <Link href={r.link} className={`hover:underline ${r.read_at ? '' : 'font-semibold'}`}>
                    {r.body}
                  </Link>
                ) : (
                  <p className={r.read_at ? '' : 'font-semibold'}>{r.body}</p>
                )}
                <p className="text-sm text-muted-foreground">{date(r.created_at)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <Empty />
        )}
      </Block>

      <Block title="TSBI Faves" hint="Once a year colleagues vote for up to 3 colleague businesses. You see how many voted, never who voted for what.">
        {!faves?.year ? (
          <form action={openFaves} className="flex flex-wrap items-end gap-3 rounded-xl border p-4">
            <label className="grid gap-1 text-sm">
              Voting closes after
              <Input type="date" name="closes" required className="w-44" />
            </label>
            <Button type="submit">Open voting for {faves?.this_year}</Button>
            <p className="w-full text-sm text-muted-foreground">Everyone gets an alert. The top 5 by votes (then vouches) win when you announce.</p>
          </form>
        ) : faves.announced ? (
          <p className="rounded-xl border p-4">
            {faves.year} winners: {faves.winners?.join(', ') || 'none (nobody voted)'}
          </p>
        ) : (
          <form action={announceFaves.bind(null, faves.year)} className="flex flex-wrap items-center gap-3 rounded-xl border p-4">
            <p className="min-w-0 flex-1">
              {faves.open ? `Voting is open until ${faves.closes_label}.` : `Voting closed on ${faves.closes_label}.`} {faves.voters} people have voted.
            </p>
            <Button type="submit">Close voting and announce the top 5</Button>
          </form>
        )}
      </Block>

      <Block title="Rooms" hint="Live group chats. Remove a message from inside the room. Archiving keeps the history but stops new messages.">
        <ul className="divide-y rounded-xl border">
          {rooms.map((r) => (
            <li key={r.slug} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Link href={`/rooms/${r.slug}`} className={`min-w-0 flex-1 font-semibold hover:underline ${r.archived ? 'text-muted-foreground' : ''}`}>
                #{r.name} <span className="font-normal text-muted-foreground">({r.n} messages{r.archived ? ', archived' : ''})</span>
              </Link>
              <form action={setRoomArchived.bind(null, r.slug, !r.archived)}>
                <Button variant="ghost" size="sm">
                  {r.archived ? 'Restore' : 'Archive'}
                </Button>
              </form>
            </li>
          ))}
        </ul>
        <form action={addRoom} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">
            New room name
            <Input name="name" required minLength={2} maxLength={60} placeholder="e.g. Weekend plans" className="w-56" />
          </label>
          <label className="grid gap-1 text-sm">
            Hindi name (optional)
            <Input name="name_hi" maxLength={60} className="w-56" />
          </label>
          <Button type="submit" variant="outline">
            Add room
          </Button>
        </form>
      </Block>

      <Block title="Unanswered needs and questions" hint="Open for over 48 hours with no public answer. Find someone and reply, or ask a category champion.">
        {unanswered.length ? (
          <ul className="divide-y rounded-xl border">
            {unanswered.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/requests/${r.id}`} className="font-semibold hover:underline">
                    {r.title}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {who(r.requester_id)}, {date(r.created_at)}
                  </p>
                </div>
                <form action={removeContent.bind(null, 'requests', r.id)}>
                  <Button variant="ghost" size="sm">
                    Remove
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <Empty />
        )}
      </Block>

      <Block title="Listings to check" hint="Give the Checked badge once you've confirmed the listing is genuine and the details are right.">
        {unchecked.length ? (
          <ul className="divide-y rounded-xl border">
            {unchecked.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/l/${l.id}`} className="font-semibold hover:underline">
                    {l.title}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {who(l.owner_id)}, {l.kind}, {date(l.created_at)}
                  </p>
                </div>
                <form action={setChecked.bind(null, l.id, true)}>
                  <Button size="sm">Mark checked</Button>
                </form>
                <form action={removeContent.bind(null, 'listings', l.id)}>
                  <Button variant="ghost" size="sm">
                    Remove
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <Empty />
        )}
      </Block>

      <Block title="Connections to nudge" hint="No update for 14 days. Ask either person how it went (they can update it from the chat).">
        {stale.length ? (
          <ul className="divide-y rounded-xl border">
            {stale.map((c) => (
              <li key={c.id} className="px-4 py-3">
                <p className="font-semibold">
                  {who(c.asker_id)} with {who(c.helper_id)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {c.category}, {c.status}, started {date(c.created_at)}, last update {date(c.updated_at)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <Empty />
        )}
      </Block>
    </div>
  )
}
