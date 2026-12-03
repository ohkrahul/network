// Browser side of a media upload: the file goes straight to Cloudinary with a ticket the
// server signed for one folder, so it never passes through our functions.
export type Ticket = { url: string; fields: Record<string, string | number> }

/** Cloudinary free-plan limits: 10 MB for images and files, 100 MB for video. */
export const tooBig = (f: File) => f.size > (f.type.startsWith('video/') ? 100 : 10) * 1024 * 1024

/** Uploads one file and returns the stored ref "<image|video|raw>/<public_id>". */
export async function upload(file: File, ticket: Ticket) {
  const body = new FormData()
  for (const [k, v] of Object.entries(ticket.fields)) body.append(k, String(v))
  body.append('file', file)
  // PDFs go up as plain files: Cloudinary files them as images otherwise, and blocks PDF delivery by default.
  const url = file.type.startsWith('image/') || file.type.startsWith('video/') ? ticket.url : ticket.url.replace('/auto/upload', '/raw/upload')
  const res = await fetch(url, { method: 'POST', body })
  if (!res.ok) throw new Error(`upload failed: ${res.status}`)
  const r: { resource_type: string; public_id: string } = await res.json()
  return `${r.resource_type}/${r.public_id}`
}
