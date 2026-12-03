import Link from 'next/link'
import { notFound } from 'next/navigation'
import { me, signed } from '@/lib/supabase'
import { t } from '@/lib/i18n'
import { ListingRow, LISTING_COLUMNS, type ListingLite } from '@/components/listing-row'
import { BadgeList } from '@/components/badge-list'

export default async function PersonPage(props: PageProps<'/u/[id]'>) {
  const { supabase, lang } = await me()
  const { id } = await props.params
  const { data: person } = await supabase.from('profiles').select('id, name, department').eq('id', id).maybeSingle()
  if (!person) notFound()
  const [{ data: listings }, { data: replies }, { data: badges }] = await Promise.all([
    supabase.from('listings').select(LISTING_COLUMNS).eq('owner_id', id).eq('is_active', true).order('created_at', { ascending: false }),
    supabase.from('replies').select('id, body, request_id, created_at').eq('author_id', id).order('created_at', { ascending: false }).limit(10),
    supabase.rpc('user_badges', { uid: id }),
  ])
  const ls = (listings ?? []) as ListingLite[]
  const thumbs = await signed('listing-photos', ls.map((l) => l.photos[0]).filter(Boolean))

  return (
    <div className="max-w-3xl space-y-10">
      <header className="space-y-3">
        <h1 className="font-heading text-3xl text-primary">{person.name || t(lang, 'someone')}</h1>
        {person.department && <p className="text-muted-foreground">{person.department}</p>}
        <BadgeList badges={badges ?? []} lang={lang} />
      </header>
      {ls.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t(lang, 'tab_people')}</h2>
          <ul className="divide-y rounded-xl border">
            {ls.map((l) => (
              <ListingRow key={l.id} l={l} lang={lang} thumb={thumbs[l.photos[0]]} />
            ))}
          </ul>
        </section>
      )}
      {(replies ?? []).length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t(lang, 'answers')}</h2>
          <ul className="space-y-4">
            {replies!.map((r) => (
              <li key={r.id} className="border-l-2 pl-4">
                <Link href={`/requests/${r.request_id}`} className="line-clamp-3 hover:underline">
                  {r.body}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
