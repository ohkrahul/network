import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'TSBI Network',
    short_name: 'TSBI Network',
    description: 'Find colleagues who run a business, know someone, or know a lot about something.',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#a4161a',
    icons: [
      { src: '/icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon/512', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
