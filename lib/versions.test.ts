import assert from 'node:assert/strict'
import test from 'node:test'
import { formatSpanishDate, formatVersionDate, getTargetVersionTiming, parseSpanishDate } from './versions.ts'

test('formats and parses Spanish DD/MM/YYYY dates without changing stored ISO dates', () => {
  assert.equal(formatSpanishDate('2026-10-17'), '17/10/2026')
  assert.equal(formatVersionDate('2026-10-17'), '17/10/2026')
  assert.equal(parseSpanishDate('17/10/2026'), '2026-10-17')
  assert.equal(parseSpanishDate('29/02/2028'), '2028-02-29')
})

test('rejects invalid Spanish calendar dates', () => {
  assert.equal(parseSpanishDate('31/02/2026'), null)
  assert.equal(parseSpanishDate('2026-10-17'), null)
  assert.equal(formatSpanishDate('2026-02-31'), '2026-02-31')
})

test('counts calendar days until the target version starts', () => {
  assert.deepEqual(getTargetVersionTiming('7.3', new Date('2026-09-26T12:00:00Z')), {
    status: 'upcoming',
    daysRemaining: 81,
    startsOn: '2026-12-16',
  })
})

test('marks a target version current while either phase is live', () => {
  assert.equal(getTargetVersionTiming('7.1', new Date('2026-10-20T12:00:00Z'))?.status, 'current')
})

test('marks ended versions and unknown custom versions distinctly', () => {
  assert.equal(getTargetVersionTiming('7.0', new Date('2026-09-24T12:00:00Z'))?.status, 'past')
  assert.equal(getTargetVersionTiming('custom', new Date('2026-09-26T12:00:00Z')), null)
})