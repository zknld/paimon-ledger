import assert from 'node:assert/strict'
import test from 'node:test'
import { getClientRateLimitKey } from './client-ip.ts'

test('ignores client-supplied IP headers without a trusted proxy setting', () => {
  const request = new Request('http://localhost', { headers: { 'x-real-ip': '203.0.113.7' } })

  assert.equal(getClientRateLimitKey(request, undefined), 'unknown')
})

test('uses a valid IP from the configured trusted proxy header', () => {
  const request = new Request('http://localhost', { headers: { 'x-real-ip': '203.0.113.7' } })

  assert.equal(getClientRateLimitKey(request, 'x-real-ip'), '203.0.113.7')
})

test('falls back when the configured header is missing or invalid', () => {
  const missingHeader = new Request('http://localhost')
  const invalidAddress = new Request('http://localhost', { headers: { 'x-real-ip': 'client-value' } })

  assert.equal(getClientRateLimitKey(missingHeader, 'x-real-ip'), 'unknown')
  assert.equal(getClientRateLimitKey(invalidAddress, 'x-real-ip'), 'unknown')
})
