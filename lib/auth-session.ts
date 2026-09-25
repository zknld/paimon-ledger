import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const SESSION_TTL_SECONDS = 60 * 60 * 12
export const MIN_APP_PASSWORD_LENGTH = 16
export const SESSION_COOKIE_NAME = process.env.NODE_ENV === 'production'
  ? '__Host-paimons-ledger-session'
  : 'paimons-ledger-session'

let cachedSessionSecret: Buffer | undefined

function getSessionSecret() {
  if (cachedSessionSecret) return cachedSessionSecret

  const dataDirectory = path.join(process.cwd(), 'data')
  const secretPath = path.join(dataDirectory, '.auth-session.key')
  fs.mkdirSync(dataDirectory, { recursive: true, mode: 0o700 })

  try {
    fs.writeFileSync(secretPath, randomBytes(32), { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error
  }

  const secret = fs.readFileSync(secretPath)
  if (secret.length !== 32) throw new Error('The persisted session key is invalid.')
  cachedSessionSecret = secret
  return secret
}

function passwordVersion() {
  const password = getConfiguredAppPassword()
  if (!password) return null
  return createHmac('sha256', getSessionSecret()).update(`password:${password}`).digest('base64url').slice(0, 22)
}

export function getConfiguredAppPassword() {
  const password = process.env.APP_PASSWORD
  const minimumLength = process.env.NODE_ENV === 'development' ? 1 : MIN_APP_PASSWORD_LENGTH
  return password && password.length >= minimumLength ? password : null
}

function sign(payload: string) {
  return createHmac('sha256', getSessionSecret()).update(payload).digest('base64url')
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}

export function verifyAppPassword(candidate: string, configuredPassword: string) {
  const candidateDigest = createHmac('sha256', getSessionSecret()).update(`password:${candidate}`).digest()
  const expectedDigest = createHmac('sha256', getSessionSecret()).update(`password:${configuredPassword}`).digest()
  return timingSafeEqual(candidateDigest, expectedDigest)
}

export function createSessionToken() {
  const passwordStamp = passwordVersion()
  if (!passwordStamp) throw new Error('APP_PASSWORD is not configured.')

  const issuedAt = Math.floor(Date.now() / 1000)
  const payload = `${issuedAt}.${passwordStamp}.${randomBytes(16).toString('hex')}`
  return `${payload}.${sign(payload)}`
}

export function verifySessionToken(token: string | undefined) {
  if (!token) return false

  const [issuedAtText, passwordStamp, nonce, signature, ...extra] = token.split('.')
  if (!issuedAtText || !passwordStamp || !nonce || !signature || extra.length > 0) return false
  if (!/^\d+$/.test(issuedAtText) || !/^[a-f0-9]{32}$/.test(nonce)) return false

  const issuedAt = Number(issuedAtText)
  const now = Math.floor(Date.now() / 1000)
  if (issuedAt > now + 30 || now - issuedAt >= SESSION_TTL_SECONDS) return false

  const currentPasswordStamp = passwordVersion()
  if (!currentPasswordStamp || !safeEqual(passwordStamp, currentPasswordStamp)) return false

  const payload = `${issuedAtText}.${passwordStamp}.${nonce}`
  return safeEqual(signature, sign(payload))
}
