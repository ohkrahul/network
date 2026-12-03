import { ImageResponse } from 'next/og'

// One mark for every size: a ledger-red tile with a white "T" and a marigold dot (the "network" knot).
// Full-bleed so it also works as a maskable icon; the glyph stays inside the 80% safe zone.
export function generateImageMetadata() {
  return [32, 192, 512].map((n) => ({ id: String(n), size: { width: n, height: n }, contentType: 'image/png' }))
}

export function mark(n: number) {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#a4161a', position: 'relative' }}>
        <div style={{ color: '#fff', fontSize: n * 0.56, fontWeight: 700, lineHeight: 1, marginTop: -n * 0.04 }}>T</div>
        <div style={{ position: 'absolute', width: n * 0.14, height: n * 0.14, borderRadius: n, background: '#f2a007', right: n * 0.22, bottom: n * 0.22 }} />
      </div>
    ),
    { width: n, height: n },
  )
}

export default async function Icon({ id }: { id: Promise<string> }) {
  return mark(Number(await id))
}
