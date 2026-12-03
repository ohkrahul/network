import type { Metadata, Viewport } from 'next'
import { Suspense } from 'react'
import { Mukta, Yatra_One } from 'next/font/google'
import { Toaster } from '@/components/ui/sonner'
import './globals.css'

const mukta = Mukta({
  variable: '--font-mukta',
  weight: ['400', '500', '600', '700'],
  subsets: ['latin', 'devanagari'],
})
const yatra = Yatra_One({ variable: '--font-yatra', weight: '400', subsets: ['latin', 'devanagari'] })

// Link previews (WhatsApp etc.) only ever show this, never what's inside a listing.
export const metadata: Metadata = {
  title: 'TSBI Network',
  description: "Colleagues' businesses, skills and contacts",
  appleWebApp: { capable: true, title: 'TSBI Network', statusBarStyle: 'default' },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = { themeColor: '#a4161a' }

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${mukta.variable} ${yatra.variable} h-full antialiased`}>
      <body className="min-h-dvh bg-background">
        <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>{children}</Suspense>
        <Toaster position="top-center" />
      </body>
    </html>
  )
}
