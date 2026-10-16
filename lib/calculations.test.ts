import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateAverageDailyPrimogemChange, calculateAverageDailyWishChange, calculateCharacterWishEstimate, calculateGachaProjection, calculateLightraceProjection, calculateWeaponGuaranteedCost, getCharacterFiveStarProbability } from './calculations.ts'
import { getWin50Percent, hasPersonalGachaStats, normalizeUserStatsConfig } from './user-profile.ts'

test('calculates the personal 50:50 rate from wins and attempts', () => {
  assert.equal(getWin50Percent({ win50Wins: 7, win50Attempts: 18 }), 38.88888888888889)
  assert.equal(getWin50Percent({ win50Wins: 7, win50Attempts: 18, win50Percent: 38.89 }), 38.89)
  assert.equal(hasPersonalGachaStats({ totalFiveStars: 29 }), false)
  assert.equal(hasPersonalGachaStats({ pityAverage: 0 }), false)
  assert.equal(hasPersonalGachaStats({ pityAverage: 62.14 }), true)
  assert.equal(hasPersonalGachaStats({ win50Wins: 7, win50Attempts: 18 }), true)
  assert.equal(getWin50Percent(normalizeUserStatsConfig({ win50Percent: 38.89 })), 38.89)
  assert.deepEqual(normalizeUserStatsConfig({ totalPulls: 29, win50Pulls: 7, win50Percent: 38.89 }), {
    totalFiveStars: 29,
    win50Wins: 7,
    win50Attempts: 18,
    pityAverage: undefined,
    win50Percent: 38.89,
  })
})

test('calculates daily wish-equivalent change from dated snapshots', () => {
  const snapshots = [
    { date: '2026-09-22', primogems: 1920, directWishes: 3 },
    { date: '2026-09-20', primogems: 1600, directWishes: 2 },
  ]

  assert.equal(calculateAverageDailyWishChange(snapshots), 1.5)
})

test('calculates daily primogem change without counting direct wishes', () => {
  const snapshots = [
    { date: '2026-09-22', primogems: 2240 },
    { date: '2026-09-21', primogems: 2080 },
    { date: '2026-09-20', primogems: 1600 },
  ]

  assert.equal(calculateAverageDailyPrimogemChange(snapshots), 160)
})

test('returns negative daily primogem change when the balance decreases', () => {
  const snapshots = [
    { date: '2026-09-22', primogems: 800 },
    { date: '2026-09-21', primogems: 1600 },
    { date: '2026-09-20', primogems: 3200 },
  ]

  assert.equal(calculateAverageDailyPrimogemChange(snapshots), -800)
})

test('ignores the first primogem snapshot when calculating the daily average', () => {
  const snapshots = [
    { date: '2026-09-20', primogems: 10000 },
    { date: '2026-09-21', primogems: 1920 },
    { date: '2026-09-22', primogems: 1760 },
    { date: '2026-09-23', primogems: 1600 },
  ]

  assert.equal(calculateAverageDailyPrimogemChange(snapshots), -160)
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
  assert.equal(calculateCharacterWishEstimate(0), 94)
  assert.equal(calculateCharacterWishEstimate(6), 655)
  assert.equal(calculateCharacterWishEstimate(6, 2), 374)
  assert.equal(calculateCharacterWishEstimate(2, 6), 0)
})

test('uses pity, the featured rate, and known guarantees in the probability projection', () => {
  const fromZero = calculateGachaProjection({ targetCharacterCopies: 1 })
  const pitySeventy = calculateGachaProjection({ characterPity: 70, targetCharacterCopies: 1 })
  const guaranteedSoftPity = calculateGachaProjection({ characterPity: 74, characterGuaranteed: true, targetCharacterCopies: 1 })
  const radianceGuaranteed = calculateGachaProjection({ characterPity: 74, capturingRadianceGuaranteed: true, targetCharacterCopies: 1 })

  assert.ok(Math.abs(fromZero.expectedCharacterWishes - 93.45) < 0.02)
  assert.ok(Math.abs(pitySeventy.expectedCharacterWishes - 38.77) < 0.02)
  assert.ok(Math.abs(guaranteedSoftPity.expectedCharacterWishes - 3.98) < 0.02)
  assert.equal(guaranteedSoftPity.expectedCharacterWishes, radianceGuaranteed.expectedCharacterWishes)
  assert.equal(fromZero.characterWorstCaseWishes, 180)
  assert.equal(guaranteedSoftPity.characterWorstCaseWishes, 16)
  assert.ok(fromZero.characterP80Wishes > 0)
})

test('uses optional character history to personalize the forecast', () => {
  const average = calculateGachaProjection({ characterPity: 27, targetCharacterCopies: 2, directWishes: 189 })
  const personal = calculateGachaProjection({
    characterPity: 27,
    targetCharacterCopies: 2,
    directWishes: 189,
    characterProfile: { pityAverage: 62.14, win50Percent: 38.89 },
  })

  assert.ok(personal.characterTargetProbability < average.characterTargetProbability)
  assert.ok(personal.expectedCharacterWishes > average.expectedCharacterWishes)
  assert.equal(personal.characterWorstCaseWishes, average.characterWorstCaseWishes)
})

test('uses Capturing Radiance only at the confirmed counter threshold', () => {
  const counterTwo = calculateGachaProjection({ capturingRadianceCounter: 2, targetCharacterCopies: 1 })
  const counterThree = calculateGachaProjection({ capturingRadianceCounter: 3, targetCharacterCopies: 1, directWishes: 90 })

  assert.equal(counterTwo.characterWorstCaseWishes, 180)
  assert.equal(counterThree.characterWorstCaseWishes, 90)
  assert.ok(counterThree.characterTargetProbability > 0.999)
})

test('keeps multi-copy character costs cumulative across Capturing Radiance states', () => {
  const oneCopy = calculateGachaProjection({ capturingRadianceCounter: 1, targetCharacterCopies: 1 })
  const fourCopies = calculateGachaProjection({ capturingRadianceCounter: 1, targetCharacterCopies: 4 })

  assert.ok(fourCopies.expectedCharacterWishes > oneCopy.expectedCharacterWishes)
  assert.ok(fourCopies.characterP80Wishes > oneCopy.characterP80Wishes)
})

test('applies the documented character soft-pity model at its boundaries', () => {
  assert.equal(getCharacterFiveStarProbability(0), 0.006)
  assert.equal(getCharacterFiveStarProbability(72), 0.006)
  assert.equal(getCharacterFiveStarProbability(73), 0.066)
  assert.equal(getCharacterFiveStarProbability(88), 0.966)
  assert.equal(getCharacterFiveStarProbability(89), 1)
  assert.equal(getCharacterFiveStarProbability(73, 0.03), 0.036)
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
    expectedWishes: 73.0155827788507,
    targetProbability: 0.6624050562946363,
    guaranteedCopies: 0,
    missingWorstCase: 40,
  })
  assert.deepEqual(calculateWeaponGuaranteedCost({ weaponPity: 20, fatePoints: 1, targetCopies: 2, availableWishes: 220 }), {
    worstCaseWishes: 220,
    expectedWishes: 126.26597336423917,
    targetProbability: 1,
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
