import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type Database from 'better-sqlite3'

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30
export const SESSION_COOKIE_NAME = process.env.NODE_ENV === 'production'
  ? '__Host-paimons-ledger-session'
  : 'paimons-ledger-session'

const SESSION_VERSION_KEY = 'auth_session_version'
const INITIAL_SESSION_VERSION = '0'
const SESSION_VERSION_PATTERN = /^(?:0|[a-f0-9]{32})$/
let cachedSessionSecret: Buffer | undefined
let cachedConfiguredPasswordKey: { password: string; key: Buffer } | undefined
const PASSWORD_KDF_SALT_CONTEXT = Buffer.from('paimons-ledger:password-kdf:v1:')
const PASSWORD_KDF_KEY_LENGTH = 32
const PASSWORD_KDF_COST = 1 << 14
const PASSWORD_KDF_BLOCK_SIZE = 8
const PASSWORD_KDF_PARALLELIZATION = 1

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
  return getConfiguredPasswordKey(password).toString('base64url').slice(0, 22)
}

export function getConfiguredAppPassword() {
  const password = process.env.APP_PASSWORD
  return password || null
}

function sign(payload: string) {
  return createHmac('sha256', getSessionSecret()).update(payload).digest('base64url')
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}

function derivePasswordKey(password: string) {
  const salt = Buffer.concat([PASSWORD_KDF_SALT_CONTEXT, getSessionSecret()])
  return scryptSync(password, salt, PASSWORD_KDF_KEY_LENGTH, {
    N: PASSWORD_KDF_COST,
    r: PASSWORD_KDF_BLOCK_SIZE,
    p: PASSWORD_KDF_PARALLELIZATION,
    maxmem: 32 * 1024 * 1024,
  })
}

function getConfiguredPasswordKey(password: string) {
  if (cachedConfiguredPasswordKey?.password === password) return cachedConfiguredPasswordKey.key
  const key = derivePasswordKey(password)
  cachedConfiguredPasswordKey = { password, key }
  return key
}

export function verifyAppPassword(candidate: string, configuredPassword: string) {
  const candidateDigest = derivePasswordKey(candidate)
  const expectedDigest = getConfiguredPasswordKey(configuredPassword)
  return timingSafeEqual(candidateDigest, expectedDigest)
}

export function getSessionVersion(database: Database.Database) {
  const row = database.prepare('SELECT value FROM app_metadata WHERE key = ?').get(SESSION_VERSION_KEY) as { value: string } | undefined
  if (!row || !SESSION_VERSION_PATTERN.test(row.value)) {
    throw new Error('The persisted session version is invalid.')
  }
  return row.value
}

export function revokeAllSessions(database: Database.Database) {
  const result = database.prepare(`
    UPDATE app_metadata
    SET value = ?, updated_at = CURRENT_TIMESTAMP
    WHERE key = ?
  `).run(randomBytes(16).toString('hex'), SESSION_VERSION_KEY)
  if (result.changes !== 1) throw new Error('The persisted session version is unavailable.')
}

export function createSessionToken(sessionVersion: string) {
  if (!SESSION_VERSION_PATTERN.test(sessionVersion)) throw new Error('The persisted session version is invalid.')

  const passwordStamp = passwordVersion()
  if (!passwordStamp) throw new Error('APP_PASSWORD is not configured.')

  const issuedAt = Math.floor(Date.now() / 1000)
  const payload = `${issuedAt}.${passwordStamp}.${sessionVersion}.${randomBytes(16).toString('hex')}`
  return `${payload}.${sign(payload)}`
}

export function verifySessionToken(token: string | undefined, currentSessionVersion: string) {
  if (!token) return false

  const parts = token.split('.')
  const isLegacyToken = parts.length === 4
  if (!isLegacyToken && parts.length !== 5) return false

  const issuedAtText = parts[0]
  const passwordStamp = parts[1]
  const sessionVersion = isLegacyToken ? INITIAL_SESSION_VERSION : parts[2]
  const nonce = isLegacyToken ? parts[2] : parts[3]
  const signature = isLegacyToken ? parts[3] : parts[4]
  if (!issuedAtText || !passwordStamp || !sessionVersion || !nonce || !signature) return false
  if (!SESSION_VERSION_PATTERN.test(currentSessionVersion) || !SESSION_VERSION_PATTERN.test(sessionVersion)) return false
  if (!/^\d+$/.test(issuedAtText) || !/^[a-f0-9]{32}$/.test(nonce)) return false

  const issuedAt = Number(issuedAtText)
  const now = Math.floor(Date.now() / 1000)
  if (issuedAt > now + 30 || now - issuedAt >= SESSION_TTL_SECONDS) return false

  const currentPasswordStamp = passwordVersion()
  if (!currentPasswordStamp || !safeEqual(passwordStamp, currentPasswordStamp)) return false

  const payload = isLegacyToken
    ? `${issuedAtText}.${passwordStamp}.${nonce}`
    : `${issuedAtText}.${passwordStamp}.${sessionVersion}.${nonce}`
  return safeEqual(signature, sign(payload)) && sessionVersion === currentSessionVersion
}
