import assert from 'node:assert/strict'
import test from 'node:test'
import { getTargetVersionTiming } from './versions.ts'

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