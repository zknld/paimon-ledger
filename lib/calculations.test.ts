import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateAverageDailyWishChange, calculateCharacterWishEstimate, calculateGachaProjection, calculateLightraceProjection, calculateWeaponGuaranteedCost, getCharacterFiveStarProbability } from './calculations.ts'

test('calculates daily wish-equivalent change from dated snapshots', () => {
  const snapshots = [
    { date: '2026-09-22', primogems: 1920, directWishes: 3 },
    { date: '2026-09-20', primogems: 1600, directWishes: 2 },
  ]

  assert.equal(calculateAverageDailyWishChange(snapshots), 1.5)
})

test('returns negative daily change when the resource total decreases', () => {
  const snapshots = [
    { date: '2026-09-22', primogems: 1600, directWishes: 4 },
    { date: '2026-09-20', primogems: 3200, directWishes: 5 },
  ]

  assert.equal(calculateAverageDailyWishChange(snapshots), -5.5)
})

test('requires two snapshots on distinct valid dates', () => {
  const snapshot = { date: '2026-09-20', primogems: 1600, directWishes: 2 }

  assert.equal(calculateAverageDailyWishChange([snapshot]), null)
  assert.equal(calculateAverageDailyWishChange([snapshot, snapshot]), null)
  assert.equal(calculateAverageDailyWishChange([
    snapshot,
    { ...snapshot, date: 'not-a-date' },
  ]), null)
})

test('estimates missing copies from current and target constellations', () => {
  assert.equal(calculateCharacterWishEstimate(0), 91)
  assert.equal(calculateCharacterWishEstimate(6), 633)
  assert.equal(calculateCharacterWishEstimate(6, 2), 362)
  assert.equal(calculateCharacterWishEstimate(2, 6), 0)
})

test('uses pity, the featured rate, and known guarantees in the probability projection', () => {
  const fromZero = calculateGachaProjection({ targetCharacterCopies: 1 })
  const pitySeventy = calculateGachaProjection({ characterPity: 70, targetCharacterCopies: 1 })
  const guaranteedSoftPity = calculateGachaProjection({ characterPity: 74, characterGuaranteed: true, targetCharacterCopies: 1 })
  const radianceGuaranteed = calculateGachaProjection({ characterPity: 74, capturingRadianceGuaranteed: true, targetCharacterCopies: 1 })

  assert.ok(Math.abs(fromZero.expectedCharacterWishes - 90.33) < 0.02)
  assert.ok(Math.abs(pitySeventy.expectedCharacterWishes - 35.65) < 0.02)
  assert.ok(Math.abs(guaranteedSoftPity.expectedCharacterWishes - 3.98) < 0.02)
  assert.equal(guaranteedSoftPity.expectedCharacterWishes, radianceGuaranteed.expectedCharacterWishes)
  assert.equal(fromZero.characterWorstCaseWishes, 180)
  assert.equal(guaranteedSoftPity.characterWorstCaseWishes, 16)
  assert.ok(fromZero.characterP80Wishes > 0)
})

test('applies the documented character soft-pity model at its boundaries', () => {
  assert.equal(getCharacterFiveStarProbability(0), 0.006)
  assert.equal(getCharacterFiveStarProbability(72), 0.006)
  assert.equal(getCharacterFiveStarProbability(73), 0.066)
  assert.equal(getCharacterFiveStarProbability(88), 0.966)
  assert.equal(getCharacterFiveStarProbability(89), 1)
})

test('separates expected completion from guaranteed copies at the available budget', () => {
  const projection = calculateGachaProjection({ primogems: 16000, targetCharacterCopies: 1 })

  assert.ok(projection.characterTargetProbability > 0 && projection.characterTargetProbability < 1)
  assert.equal(projection.guaranteedCharacterCopies, 0)
  assert.ok(projection.expectedPromotionalCopies > 0 && projection.expectedPromotionalCopies < 1)
})

test('calculates the strict weapon ceiling from hard pity and Fate Points', () => {
  assert.deepEqual(calculateWeaponGuaranteedCost({ weaponPity: 20, fatePoints: 0, targetCopies: 1, availableWishes: 100 }), {
    worstCaseWishes: 140,
    guaranteedCopies: 0,
    missingWorstCase: 40,
  })
  assert.deepEqual(calculateWeaponGuaranteedCost({ weaponPity: 20, fatePoints: 1, targetCopies: 2, availableWishes: 220 }), {
    worstCaseWishes: 220,
    guaranteedCopies: 2,
    missingWorstCase: 0,
  })
})

test('models Lightrace as a separate 50/50 path with its own Fate Point', () => {
  const noFatePoint = calculateLightraceProjection({ pity: 0, fatePoints: 0, targetCopies: 1, availableWishes: 180 })
  const fatePointAtSoftPity = calculateLightraceProjection({ pity: 74, fatePoints: 1, targetCopies: 1, availableWishes: 16 })

  assert.ok(Math.abs(noFatePoint.expectedWishes - 93.45) < 0.03)
  assert.equal(noFatePoint.worstCaseWishes, 180)
  assert.equal(noFatePoint.targetProbability, 1)
  assert.ok(Math.abs(fatePointAtSoftPity.expectedWishes - 3.98) < 0.02)
  assert.equal(fatePointAtSoftPity.worstCaseWishes, 16)
  assert.equal(fatePointAtSoftPity.guaranteedCopies, 1)
})
