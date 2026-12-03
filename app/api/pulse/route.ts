import { sql } from '@/lib/db'
import { session } from '@/lib/session'

// Polled by the nav while the tab is visible: unread alert count, chats with unread messages,
// and alerts newer than `after` (shown as toasts).
export async function GET(req: Request) {
  const s = await session()
  if (!s) return new Response(null, { status: 401 })
  const after = Number(new URL(req.url).searchParams.get('after')) || 0
  const [[{ alerts, last }], chats, fresh] = await Promise.all([
    sql<{ alerts: number; last: number }>`select count(*) filter (where read_at is null) as alerts, coalesce(max(id), 0) as last
      from notifications where user_id = ${s.uid}`,
    sql<{ id: string }>`select id from my_chats(${s.uid}) where unread`,
    after
      ? sql`select id, body, link from notifications where user_id = ${s.uid} and id > ${after} order by id limit 5`
      : Promise.resolve([]),
  ])
  return Response.json({ alerts, last, unread: chats.map((c) => c.id), fresh })
}
