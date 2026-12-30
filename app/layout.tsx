import type { Metadata, Viewport } from 'next'
import { Montserrat } from 'next/font/google'
import { AppShell } from '@/components/sidebar'
import { LanguageProvider } from '@/lib/i18n/context'
import './globals.css'

const montserrat = Montserrat({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-montserrat',
})

export const metadata: Metadata = {
  applicationName: "Paimon's Ledger",
  title: "Paimon's Ledger",
  description: 'Plan your savings, track pity, and get ready for upcoming Genshin Impact banners.',
  manifest: '/site.webmanifest',
  icons: {
    icon: '/assets/wish.png',
    apple: '/assets/wish.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#211f27',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${montserrat.variable} antialiased`}>
        <LanguageProvider>
          <AppShell>{children}</AppShell>
        </LanguageProvider>
      </body>
    </html>
  )
}
