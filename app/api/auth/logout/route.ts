import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { revokeAllSessions, SESSION_COOKIE_NAME } from '@/lib/auth-session'

export const runtime = 'nodejs'

export async function POST() {
  revokeAllSessions(db)
  const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  })
  return response
}
