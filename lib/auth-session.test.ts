import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  createSessionToken,
  verifyAppPassword,
  verifySessionToken,
} from './auth-session.ts'

test('verifies passwords with a KDF and invalidates sessions when the configured password changes', () => {
  const previousDirectory = process.cwd()
  const previousPassword = process.env.APP_PASSWORD
  const temporaryDirectory = mkdtempSync(path.join(tmpdir(), 'paimons-auth-session-'))

  try {
    process.chdir(temporaryDirectory)
    process.env.APP_PASSWORD = 'configured password'

    assert.equal(verifyAppPassword('configured password', 'configured password'), true)
    assert.equal(verifyAppPassword('incorrect password', 'configured password'), false)

    const token = createSessionToken()
    assert.match(token.split('.')[1] ?? '', /^[A-Za-z0-9_-]{22}$/)
    assert.equal(verifySessionToken(token), true)

    process.env.APP_PASSWORD = 'new configured password'
    assert.equal(verifySessionToken(token), false)
  } finally {
    process.chdir(previousDirectory)
    if (previousPassword === undefined) delete process.env.APP_PASSWORD
    else process.env.APP_PASSWORD = previousPassword
    rmSync(temporaryDirectory, { recursive: true, force: true })
  }
})
