import { me, namesFor } from '@/lib/supabase'

// CSV of every connection for the monthly report. Admins only (RLS also limits rows to admins/parties).
export async function GET() {
  const { supabase, profile } = await me()
  if (!profile.is_admin) return new Response('Not found', { status: 404 })
  const { data } = await supabase
    .from('connections')
    .select('id, created_at, closed_at, category, status, asker_id, helper_id, value_inr, saved_inr, recommend, listings(title), requests(title)')
    .order('created_at')
  const rows = data ?? []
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
      (r.listings as unknown as { title: string } | null)?.title ?? (r.requests as unknown as { title: string } | null)?.title ?? '',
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
