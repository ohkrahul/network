import { sql } from '@/lib/db'
import { session } from '@/lib/session'

// Polled by an open room: up to 100 messages after `after` (with sender names),
// plus ids removed by an admin in the last 10 minutes so open screens drop them too.
export async function GET(req: Request, ctx: RouteContext<'/api/rooms/[slug]'>) {
  const s = await session()
  if (!s) return new Response(null, { status: 401 })
  const { slug } = await ctx.params
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) return new Response(null, { status: 404 })
  const after = Number(new URL(req.url).searchParams.get('after')) || 0
  const [messages, deleted] = await Promise.all([
    sql`select m.id, m.sender_id, p.name, m.body, m.created_at from room_messages m join profiles p on p.id = m.sender_id
      where m.room = ${slug} and m.id > ${after} and m.deleted_at is null order by m.id limit 100`,
    sql<{ id: number }>`select id from room_messages where room = ${slug} and deleted_at > now() - interval '10 minutes'`,
  ])
  return Response.json({ messages, deleted: deleted.map((d) => d.id) })
}
