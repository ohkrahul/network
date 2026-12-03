import 'server-only'
import { v2 as cloudinary } from 'cloudinary'

// Photos, videos and chat files live in Cloudinary as private ("authenticated") assets.
// CLOUDINARY_URL=cloudinary://<key>:<secret>@<cloud> configures the SDK on its own.
// A stored ref is "<image|video|raw>/<public_id>"; only signed URLs can show it.

export const mediaEnabled = () => Boolean(process.env.CLOUDINARY_URL)

/** Signed parameters for one direct upload from the browser into `folder`. */
export function uploadTicket(folder: string) {
  const c = cloudinary.config()
  const params = { folder, timestamp: Math.round(Date.now() / 1000), type: 'authenticated' }
  return {
    url: `https://api.cloudinary.com/v1_1/${c.cloud_name}/auto/upload`,
    fields: { ...params, api_key: c.api_key!, signature: cloudinary.utils.api_sign_request(params, c.api_secret!) },
  }
}

const split = (ref: string) => {
  const [resource_type, ...rest] = ref.split('/')
  return { resource_type, id: rest.join('/') }
}
const signedUrl = (ref: string, opts: Record<string, unknown>) => {
  const { resource_type, id } = split(ref)
  return cloudinary.url(id, { resource_type, type: 'authenticated', sign_url: true, secure: true, ...opts })
}

/** Full-size URLs: images capped at 1600px and auto format; videos as uploaded; files (PDFs)
 *  through a download link that expires in an hour (Cloudinary's CDN won't serve PDFs by default). */
export function media(refs: string[]) {
  if (!mediaEnabled()) return {} as Record<string, string>
  const expires_at = Math.round(Date.now() / 1000) + 3600
  return Object.fromEntries(
    refs.filter(Boolean).map((r) => {
      if (r.startsWith('raw/')) return [r, cloudinary.utils.private_download_url(split(r).id, '', { resource_type: 'raw', type: 'authenticated', expires_at })]
      return [r, signedUrl(r, r.startsWith('image/') ? { transformation: [{ width: 1600, crop: 'limit', quality: 'auto', fetch_format: 'auto' }] } : {})]
    }),
  ) as Record<string, string>
}

/** Small square images for lists; a video shows its first frame. */
export function thumbs(refs: string[]) {
  if (!mediaEnabled()) return {} as Record<string, string>
  return Object.fromEntries(
    refs
      .filter((r) => r && !r.startsWith('raw/'))
      .map((r) => [r, signedUrl(r, { format: 'jpg', transformation: [{ width: 240, height: 240, crop: 'fill', quality: 'auto' }] })]),
  ) as Record<string, string>
}

export async function deleteMedia(refs: string[]) {
  for (const r of refs) {
    const { resource_type, id } = split(r)
    await cloudinary.uploader.destroy(id, { resource_type, type: 'authenticated', invalidate: true }).catch(() => {})
  }
}

export async function deleteFolder(prefix: string) {
  for (const resource_type of ['image', 'video', 'raw'])
    await cloudinary.api.delete_resources_by_prefix(prefix, { resource_type, type: 'authenticated' }).catch(() => {})
}
