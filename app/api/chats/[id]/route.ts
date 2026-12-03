import { sql } from '@/lib/db'
import { media } from '@/lib/media'
import { session } from '@/lib/session'

// Polled by an open chat every few seconds: messages after `after`, which quotes are accepted,
// and viewable URLs for new attachments. Only the two people in the chat get an answer.
export async function GET(req: Request, ctx: RouteContext<'/api/chats/[id]'>) {
  const s = await session()
  if (!s) return new Response(null, { status: 401 })
  const { id } = await ctx.params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 })
  const [c] = await sql`select 1 from connections where id = ${id} and ${s.uid} in (asker_id, helper_id)`
  if (!c) return new Response(null, { status: 404 })
  const after = Number(new URL(req.url).searchParams.get('after')) || 0
  const [messages, accepted] = await Promise.all([
    sql`select id, connection_id, sender_id, kind, body, quote_amount_inr, quote_timeline, quote_accepted_at, attachment_path, created_at
      from messages where connection_id = ${id} and id > ${after} order by id limit 200`,
    sql<{ id: number }>`select id from messages where connection_id = ${id} and kind = 'quote' and quote_accepted_at is not null`,
  ])
  return Response.json({
    messages,
    accepted: accepted.map((a) => a.id),
    urls: media(messages.map((m) => m.attachment_path).filter(Boolean)),
  })
}
