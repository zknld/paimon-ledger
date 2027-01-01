import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { getConfiguredAppPassword, getSessionVersion, SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/auth-session'

const PUBLIC_PATHS = new Set([
  '/login',
  '/api/auth/login',
  '/api/health',
  '/favicon.ico',
  '/favicon.svg',
  '/favicon-96x96.png',
  '/apple-touch-icon.png',
  '/site.webmanifest',
  '/web-app-manifest-192x192.png',
  '/web-app-manifest-512x512.png',
])

function isPublicAsset(pathname: string) {
  return PUBLIC_PATHS.has(pathname) || pathname.startsWith('/_next/') || pathname.startsWith('/assets/')
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (isPublicAsset(pathname)) return NextResponse.next()

  if (process.env.NODE_ENV !== 'production' && !process.env.APP_PASSWORD) {
    return NextResponse.next()
  }

  if (!getConfiguredAppPassword()) {
    return new NextResponse('Authentication is not configured. Set a non-empty APP_PASSWORD value.', { status: 503 })
  }

  const session = request.cookies.get(SESSION_COOKIE_NAME)?.value
  if (session && verifySessionToken(session, getSessionVersion(db))) return NextResponse.next()

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  }

  return NextResponse.redirect(new URL('/login', request.url))
}

export const config = {
  matcher: ['/:path*'],
}
