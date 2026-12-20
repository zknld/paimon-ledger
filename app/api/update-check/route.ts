import { NextResponse } from 'next/server'
import { isUpdateAvailable, parseLatestRelease } from '@/lib/release-check'

const RELEASES_FEED_URL = 'https://git.sparklebox.net/sparkle/paimon-ledger/-/releases.atom'

export async function GET(request: Request) {
  const currentVersion = new URL(request.url).searchParams.get('current') ?? ''

  try {
    const response = await fetch(RELEASES_FEED_URL, {
      headers: { Accept: 'application/atom+xml' },
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 3600 },
    })
    if (!response.ok) return NextResponse.json({ updateAvailable: false })

    const latestRelease = parseLatestRelease(await response.text())
    if (!latestRelease) return NextResponse.json({ updateAvailable: false })

    return NextResponse.json({
      updateAvailable: isUpdateAvailable(currentVersion, latestRelease.version),
      version: latestRelease.version,
      url: latestRelease.url,
    })
  } catch {
    return NextResponse.json({ updateAvailable: false })
  }
}