import { me, namesFor } from '@/lib/session'
import { sql } from '@/lib/db'

// CSV of every connection for the monthly report. Admins only (RLS also limits rows to admins/parties).
export async function GET() {
  const { profile } = await me()
  if (!profile.is_admin) return new Response('Not found', { status: 404 })
  const rows = await sql`select c.id, c.created_at, c.closed_at, c.category, c.status, c.asker_id, c.helper_id,
      c.value_inr, c.saved_inr, c.recommend, coalesce(l.title, r.title, '') as about
    from connections c left join listings l on l.id = c.listing_id left join requests r on r.id = c.request_id
    order by c.created_at`
  const names = await namesFor(rows.flatMap((r) => [r.asker_id, r.helper_id]))
  const cell = (v: unknown) => {
    const s = v == null ? '' : String(v)
    // Quote everything; neutralise spreadsheet formulas.
    return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`
  }
  const head = ['id', 'created_at', 'closed_at', 'category', 'status', 'asked_by', 'helped_by', 'about', 'value_inr', 'saved_inr', 'recommended']
  const lines = rows.map((r) =>
    [
      r.id,
      r.created_at,
      r.closed_at,
      r.category,
      r.status,
      r.asker_id ? names[r.asker_id]?.name : 'Former colleague',
      r.helper_id ? names[r.helper_id]?.name : 'Former colleague',
      r.about,
      r.value_inr,
      r.saved_inr,
      r.recommend,
    ]
      .map(cell)
      .join(','),
  )
  return new Response([head.join(','), ...lines].join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="tsbi-network-connections-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  })
}
