import type { Metadata, Viewport } from 'next'
import { Suspense } from 'react'
import { Poppins } from 'next/font/google'
import { Toaster } from '@/components/ui/sonner'
import './globals.css'

// TSBI's brand typeface (tsbi.in); it also covers Hindi (Devanagari).
const poppins = Poppins({
  variable: '--font-poppins',
  weight: ['400', '500', '600', '700'],
  subsets: ['latin', 'devanagari'],
})

// Link previews (WhatsApp etc.) only ever show this, never what's inside a listing.
export const metadata: Metadata = {
  title: 'TSBI Network',
  description: "Colleagues' businesses, skills and contacts",
  appleWebApp: { capable: true, title: 'TSBI Network', statusBarStyle: 'default' },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = { themeColor: '#ffffff' }

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${poppins.variable} h-full antialiased`}>
      <body className="min-h-dvh bg-background">
        <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>{children}</Suspense>
        <Toaster position="top-center" />
      </body>
    </html>
  )
}
