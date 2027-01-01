import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import Database from 'better-sqlite3'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  createSessionToken,
  getSessionVersion,
  revokeAllSessions,
  verifyAppPassword,
  verifySessionToken,
} from './auth-session.ts'

test('verifies passwords with a KDF and invalidates sessions when the configured password changes', () => {
  const previousDirectory = process.cwd()
  const previousPassword = process.env.APP_PASSWORD
  const temporaryDirectory = mkdtempSync(path.join(tmpdir(), 'paimons-auth-session-'))
  const database = new Database(':memory:')
  database.exec(`
    CREATE TABLE app_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO app_metadata (key, value) VALUES ('auth_session_version', '0');
  `)

  try {
    process.chdir(temporaryDirectory)
    process.env.APP_PASSWORD = 'configured password'

    assert.equal(verifyAppPassword('configured password', 'configured password'), true)
    assert.equal(verifyAppPassword('incorrect password', 'configured password'), false)

    const sessionVersion = getSessionVersion(database)
    const token = createSessionToken(sessionVersion)
    assert.match(token.split('.')[1] ?? '', /^[A-Za-z0-9_-]{22}$/)
    assert.equal(verifySessionToken(token, sessionVersion), true)

    const legacyPayload = `${Math.floor(Date.now() / 1000)}.${token.split('.')[1]}.0123456789abcdef0123456789abcdef`
    const sessionSecret = readFileSync(path.join(temporaryDirectory, 'data', '.auth-session.key'))
    const legacyToken = `${legacyPayload}.${createHmac('sha256', sessionSecret).update(legacyPayload).digest('base64url')}`
    assert.equal(verifySessionToken(legacyToken, sessionVersion), true)

    revokeAllSessions(database)
    const rotatedSessionVersion = getSessionVersion(database)
    assert.notEqual(rotatedSessionVersion, sessionVersion)
    assert.equal(verifySessionToken(token, rotatedSessionVersion), false)
    assert.equal(verifySessionToken(legacyToken, rotatedSessionVersion), false)
    assert.equal(verifySessionToken(createSessionToken(rotatedSessionVersion), rotatedSessionVersion), true)

    process.env.APP_PASSWORD = 'new configured password'
    assert.equal(verifySessionToken(token, rotatedSessionVersion), false)
  } finally {
    process.chdir(previousDirectory)
    database.close()
    if (previousPassword === undefined) delete process.env.APP_PASSWORD
    else process.env.APP_PASSWORD = previousPassword
    rmSync(temporaryDirectory, { recursive: true, force: true })
  }
})
