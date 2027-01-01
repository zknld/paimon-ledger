import { NextResponse } from 'next/server'
import db from '@/lib/db'
import {
  createSessionToken,
  getConfiguredAppPassword,
  getSessionVersion,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  verifyAppPassword,
} from '@/lib/auth-session'
import {
  clearClientLoginAttempts,
  getClientRateLimitKey,
  getLoginRateLimit,
  recordFailedLogin,
} from '@/lib/login-rate-limit'

export const runtime = 'nodejs'

function rateLimitedResponse(retryAfterSeconds: number) {
  return NextResponse.json(
    { error: 'Too many attempts. Try again later.' },
    { status: 429, headers: { 'Retry-After': String(retryAfterSeconds), 'Cache-Control': 'no-store' } },
  )
}

export async function POST(request: Request) {
  const configuredPassword = getConfiguredAppPassword()
  if (!configuredPassword) {
    return NextResponse.json({ error: 'Authentication is not configured.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }

  const clientKey = getClientRateLimitKey(request)
  const rateLimit = getLoginRateLimit(clientKey)
  if (rateLimit.limited) return rateLimitedResponse(rateLimit.retryAfterSeconds)

  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > 2048) {
    const failedAttempt = recordFailedLogin(clientKey)
    return failedAttempt.limited
      ? rateLimitedResponse(failedAttempt.retryAfterSeconds)
      : NextResponse.json({ error: 'Invalid password.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }

  let rawBody = ''
  let bodyTooLarge = false
  if (request.body) {
    const reader = request.body.getReader()
    const chunks: Uint8Array[] = []
    let totalBytes = 0

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        totalBytes += value.byteLength
        if (totalBytes > 2048) {
          bodyTooLarge = true
          await reader.cancel()
          break
        }
        chunks.push(value)
      }

      if (!bodyTooLarge) {
        const bytes = new Uint8Array(totalBytes)
        let offset = 0
        for (const chunk of chunks) {
          bytes.set(chunk, offset)
          offset += chunk.byteLength
        }
        rawBody = new TextDecoder().decode(bytes)
      }
    } catch {
      rawBody = ''
    } finally {
      reader.releaseLock()
    }
  }

  if (bodyTooLarge) {
    const failedAttempt = recordFailedLogin(clientKey)
    return failedAttempt.limited
      ? rateLimitedResponse(failedAttempt.retryAfterSeconds)
      : NextResponse.json({ error: 'Invalid password.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }

  let body: { password?: unknown } | null = null
  try {
    body = JSON.parse(rawBody) as { password?: unknown }
  } catch {
    body = null
  }
  const candidate = typeof body?.password === 'string' ? body.password : ''
  const rateLimitAfterBody = getLoginRateLimit(clientKey)
  if (rateLimitAfterBody.limited) return rateLimitedResponse(rateLimitAfterBody.retryAfterSeconds)

  const valid = candidate.length <= 1024 && verifyAppPassword(candidate, configuredPassword)

  if (!valid) {
    const failedAttempt = recordFailedLogin(clientKey)
    return failedAttempt.limited
      ? rateLimitedResponse(failedAttempt.retryAfterSeconds)
      : NextResponse.json({ error: 'Invalid password.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }

  clearClientLoginAttempts(clientKey)
  const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  response.cookies.set(SESSION_COOKIE_NAME, createSessionToken(getSessionVersion(db)), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  })
  return response
}
