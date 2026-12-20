import assert from 'node:assert/strict'
import test from 'node:test'
import { formatDayFirstDate, formatVersionDate, getTargetVersionTiming, isValidIsoDate, parseDayFirstDate } from './versions.ts'

test('formats and parses day-first dates without changing stored ISO dates', () => {
  assert.equal(formatDayFirstDate('2026-10-17'), '17/10/2026')
  assert.equal(formatVersionDate('2026-10-17'), '17/10/2026')
  assert.equal(parseDayFirstDate('17/10/2026'), '2026-10-17')
  assert.equal(parseDayFirstDate('29/02/2028'), '2028-02-29')
})

test('rejects invalid day-first calendar dates', () => {
  assert.equal(parseDayFirstDate('31/02/2026'), null)
  assert.equal(parseDayFirstDate('2026-10-17'), null)
  assert.equal(formatDayFirstDate('2026-02-31'), '2026-02-31')
  assert.equal(isValidIsoDate('2026-10-17'), true)
  assert.equal(isValidIsoDate('2028-02-29'), true)
  assert.equal(isValidIsoDate('2026-02-31'), false)
  assert.equal(isValidIsoDate('2026-13-01'), false)
  assert.equal(isValidIsoDate('17/10/2026'), false)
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