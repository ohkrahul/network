import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'TSBI Network',
    short_name: 'TSBI Network',
    description: 'Find colleagues who run a business, know someone, or know a lot about something.',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#170075',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
