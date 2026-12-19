import type { Metadata, Viewport } from 'next'
import { appearanceBootScript } from '@/lib/boss-appearance'
import { chromeBootScript } from '@/lib/boss-chrome-boot'
import './globals.css'

export const metadata: Metadata = {
  title: 'RestroidBOSS',
  description: 'Restoran sahibi için operasyonel kontrol paneli',
  generator: 'v0.app',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#F4F5F8',
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="tr" className="bg-background" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: chromeBootScript() + appearanceBootScript() }} />
      </head>
      <body className="antialiased font-sans">
        {children}
      </body>
    </html>
  )
}
