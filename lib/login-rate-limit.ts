import db from '@/lib/db'
import { isIP } from 'node:net'

const WINDOW_MS = 15 * 60 * 1000
const BLOCK_MS = 15 * 60 * 1000
const MAX_CLIENT_ATTEMPTS = 5

type AttemptState = {
  windowStartedAt: number
  attempts: number
  blockedUntil: number
}

function getState(clientKey: string, now: number): AttemptState | undefined {
  const row = db.prepare(`
    SELECT window_started_at AS windowStartedAt, attempts, blocked_until AS blockedUntil
    FROM auth_login_attempts
    WHERE client_key = ?
  `).get(clientKey) as AttemptState | undefined

  if (row && (now - row.windowStartedAt >= WINDOW_MS || (row.blockedUntil > 0 && row.blockedUntil <= now))) {
    db.prepare('DELETE FROM auth_login_attempts WHERE client_key = ?').run(clientKey)
    return undefined
  }

  return row
}

export function getClientRateLimitKey(request: Request) {
  const trustedProxyAddress = request.headers.get('x-real-ip')?.trim()
  return trustedProxyAddress && isIP(trustedProxyAddress) ? trustedProxyAddress : 'unknown'
}

export function getLoginRateLimit(clientKey: string, now = Date.now()) {
  const state = getState(`client:${clientKey}`, now)
  const blockedUntil = state?.blockedUntil ?? 0
  return {
    limited: blockedUntil > now,
    retryAfterSeconds: blockedUntil > now ? Math.ceil((blockedUntil - now) / 1000) : 0,
  }
}

export function recordFailedLogin(clientKey: string, now = Date.now()) {
  const recordAttempt = db.prepare(`
    INSERT INTO auth_login_attempts (client_key, window_started_at, attempts, blocked_until)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(client_key) DO UPDATE SET
      window_started_at = excluded.window_started_at,
      attempts = excluded.attempts,
      blocked_until = excluded.blocked_until
  `)

  const updateAttempts = db.transaction(() => {
    const key = `client:${clientKey}`
    const state = getState(key, now)
    const attempts = (state?.attempts ?? 0) + 1
    const blockedUntil = attempts >= MAX_CLIENT_ATTEMPTS ? now + BLOCK_MS : 0
    recordAttempt.run(key, state?.windowStartedAt ?? now, attempts, blockedUntil)
  })

  updateAttempts()
  return getLoginRateLimit(clientKey, now)
}

export function clearClientLoginAttempts(clientKey: string) {
  db.prepare('DELETE FROM auth_login_attempts WHERE client_key = ?').run(`client:${clientKey}`)
}
