import assert from 'node:assert/strict'
import test from 'node:test'
import { CAPTURING_RADIANCE_LEVEL_TWO_RATE, CAPTURING_RADIANCE_LEVEL_TWO_TOTAL_RATE, calculateAverageDailyPrimogemChange, calculateAverageDailyWishChange, calculateCharacterWishEstimate, calculateGachaProjection, calculateGoalProjection, calculateMetrics, calculateWeaponGuaranteedCost, getCapturingRadianceEstimateLabel, getCapturingRadiancePercentageLabel, getCapturingRadianceProbability, getCharacterFiveStarProbability, summarizeBalanceChange } from './calculations.ts'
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

test('calculates daily Primogem-equivalent change including direct wishes', () => {
  const snapshots = [
    { date: '2026-09-22', primogems: 2240, directWishes: 0 },
    { date: '2026-09-21', primogems: 2080, directWishes: 0 },
    { date: '2026-09-20', primogems: 1600, directWishes: 0 },
  ]

  assert.equal(calculateAverageDailyPrimogemChange(snapshots), 160)
})

test('treats converting Primogems into direct wishes as a neutral balance change', () => {
  const snapshots = [
    { date: '2026-09-22', primogems: 0, directWishes: 100 },
    { date: '2026-09-21', primogems: 16000, directWishes: 0 },
    { date: '2026-09-20', primogems: 20000, directWishes: 0 },
  ]

  assert.equal(calculateAverageDailyPrimogemChange(snapshots), 0)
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
  assert.equal(calculateCharacterWishEstimate(6), 634)
  assert.equal(calculateCharacterWishEstimate(6, 2), 366)
  assert.equal(calculateCharacterWishEstimate(2, 6), 0)
})

test('uses pity, the featured rate, and known guarantees in the probability projection', () => {
  const fromZero = calculateGachaProjection({ targetCharacterCopies: 1 })
  const pitySeventy = calculateGachaProjection({ characterPity: 70, targetCharacterCopies: 1 })
  const guaranteedSoftPity = calculateGachaProjection({ characterPity: 74, characterGuaranteed: true, targetCharacterCopies: 1 })
  const radianceGuaranteed = calculateGachaProjection({ characterPity: 74, capturingRadianceCounter: 3, targetCharacterCopies: 1 })

  assert.ok(Math.abs(fromZero.expectedCharacterWishes - 93.45) < 0.02)
  assert.ok(Math.abs(pitySeventy.expectedCharacterWishes - 38.77) < 0.02)
  assert.ok(Math.abs(guaranteedSoftPity.expectedCharacterWishes - 3.98) < 0.02)
  assert.equal(guaranteedSoftPity.expectedCharacterWishes, radianceGuaranteed.expectedCharacterWishes)
  assert.equal(fromZero.characterWorstCaseWishes, 180)
  assert.equal(guaranteedSoftPity.characterWorstCaseWishes, 16)
  assert.ok(fromZero.characterP80Wishes > 0)
})

test('uses custom 50:50 rates without recalibrating the fixed soft-pity curve', () => {
  const average = calculateGachaProjection({ characterPity: 27, targetCharacterCopies: 2, directWishes: 189 })
  const personal = calculateGachaProjection({
    characterPity: 27,
    targetCharacterCopies: 2,
    directWishes: 189,
    characterProfile: { win50Percent: 38.89 },
  })

  assert.ok(personal.characterTargetProbability < average.characterTargetProbability)
  assert.ok(personal.expectedCharacterWishes > average.expectedCharacterWishes)
  assert.equal(personal.characterWorstCaseWishes, average.characterWorstCaseWishes)
})

test('uses Capturing Radiance only at the confirmed counter threshold', () => {
  const counterTwo = calculateGachaProjection({ capturingRadianceCounter: 2, targetCharacterCopies: 1 })
  const counterOneAtHardPity = calculateGachaProjection({ capturingRadianceCounter: 1, targetCharacterCopies: 1, directWishes: 90 })
  const counterTwoAtHardPity = calculateGachaProjection({ capturingRadianceCounter: 2, targetCharacterCopies: 1, directWishes: 90 })
  const counterThree = calculateGachaProjection({ capturingRadianceCounter: 3, targetCharacterCopies: 1, directWishes: 90 })

  assert.equal(CAPTURING_RADIANCE_LEVEL_TWO_RATE, 1 / 22)
  assert.equal(CAPTURING_RADIANCE_LEVEL_TWO_TOTAL_RATE, 23 / 44)
  assert.equal(getCapturingRadianceProbability(0), 0)
  assert.equal(getCapturingRadianceProbability(1), 0)
  assert.equal(getCapturingRadianceProbability(2), 1 / 22)
  assert.equal(getCapturingRadianceProbability(3), 1)
  assert.equal(getCapturingRadiancePercentageLabel(0), '0%')
  assert.equal(getCapturingRadiancePercentageLabel(1), '0%')
  assert.equal(getCapturingRadiancePercentageLabel(2), '~52.3% total')
  assert.equal(getCapturingRadiancePercentageLabel(3), '100%')
  assert.equal(getCapturingRadianceEstimateLabel(2), '~52.3% total (~4.5% rescue)')
  assert.equal(counterTwo.characterWorstCaseWishes, 180)
  assert.ok(counterTwoAtHardPity.characterTargetProbability > counterOneAtHardPity.characterTargetProbability)
  assert.equal(counterThree.characterWorstCaseWishes, 90)
  assert.ok(counterThree.characterTargetProbability > 0.999)
})

test('matches the audited character probability and worst-case reference scenarios', () => {
  const scenarios = [
    { name: 'C0 from state 1', copies: 1, state: 1, pity: 0, guaranteed: false, mean: 93.45, p50: 80, p80: 150, p90: 155, worstCase: 180 },
    { name: 'C0 from state 0', copies: 1, state: 0, pity: 0, guaranteed: false, mean: 93.45, p50: 80, p80: 150, p90: 155, worstCase: 180 },
    { name: 'C0 from state 2', copies: 1, state: 2, pity: 0, guaranteed: false, mean: 92.03, p50: 80, p80: 149, p90: 155, worstCase: 180 },
    { name: 'C0 from state 3', copies: 1, state: 3, pity: 0, guaranteed: false, mean: 62.30, p50: 76, p80: 79, p90: 80, worstCase: 90 },
    { name: 'C1 from state 1', copies: 2, state: 1, pity: 0, guaranteed: false, mean: 186.18, p50: 182, p80: 235, p90: 263, worstCase: 360 },
    { name: 'C2 from state 1', copies: 3, state: 1, pity: 0, guaranteed: false, mean: 272.20, p50: 275, p80: 329, p90: 361, worstCase: 450 },
    { name: 'C2 from pity 40 and guarantee', copies: 3, state: 1, pity: 40, guaranteed: true, mean: 220.08, p50: 217, p80: 272, p90: 297, worstCase: 410 },
    { name: 'C6 from state 1', copies: 7, state: 1, pity: 0, guaranteed: false, mean: 633.02, p50: 637, p80: 719, p90: 760, worstCase: 1080 },
  ]

  for (const scenario of scenarios) {
    const input = {
      characterPity: scenario.pity,
      characterGuaranteed: scenario.guaranteed,
      capturingRadianceCounter: scenario.state,
      targetCharacterCopies: scenario.copies,
    }
    const projection = calculateGachaProjection(input)
    assert.ok(Math.abs(projection.expectedCharacterWishes - scenario.mean) <= 0.02, scenario.name)
    assert.equal(projection.characterWorstCaseWishes, scenario.worstCase, scenario.name)

    for (const [quantile, wishes] of [[0.5, scenario.p50], [0.8, scenario.p80], [0.9, scenario.p90]] as const) {
      const atThreshold = calculateGachaProjection({ ...input, directWishes: wishes })
      const belowThreshold = calculateGachaProjection({ ...input, directWishes: wishes - 1 })
      assert.ok(atThreshold.characterTargetProbability >= quantile - 1e-12, `${scenario.name} p${quantile * 100}`)
      assert.ok(belowThreshold.characterTargetProbability < quantile, `${scenario.name} p${quantile * 100} lower bound`)
    }
  }
})

test('matches the audited weapon and combined character-plus-weapon quantiles', () => {
  const weaponScenarios = [
    { copies: 1, mean: 86.53, p50: 79, p80: 130, p90: 133, worstCase: 160 },
    { copies: 5, mean: 432.66, p50: 434, p80: 504, p90: 538, worstCase: 800 },
  ]

  for (const scenario of weaponScenarios) {
    const input = { weaponPity: 0, fatePoints: 0, targetCopies: scenario.copies }
    const projection = calculateWeaponGuaranteedCost({ ...input, availableWishes: 0 })
    assert.ok(Math.abs(projection.expectedWishes - scenario.mean) <= 0.02)
    assert.equal(projection.worstCaseWishes, scenario.worstCase)
    for (const [quantile, wishes] of [[0.5, scenario.p50], [0.8, scenario.p80], [0.9, scenario.p90]] as const) {
      const atThreshold = calculateWeaponGuaranteedCost({ ...input, availableWishes: wishes })
      const belowThreshold = calculateWeaponGuaranteedCost({ ...input, availableWishes: wishes - 1 })
      assert.ok(atThreshold.targetProbability >= quantile - 1e-12, `weapon p${quantile * 100}`)
      assert.ok(belowThreshold.targetProbability < quantile, `weapon p${quantile * 100} lower bound`)
    }
  }

  const combinedInput = {
    availableWishes: 0,
    character: { targetCharacterCopies: 3, capturingRadianceCounter: 1 },
    weapon: { weaponPity: 0, fatePoints: 0, targetCopies: 1 },
  }
  const combined = calculateGoalProjection(combinedInput)
  assert.ok(Math.abs(combined.expectedWishes - 358.73) <= 0.02)
  assert.equal(combined.worstCaseWishes, 610)
  for (const [quantile, wishes] of [[0.5, 362], [0.8, 427], [0.9, 455]] as const) {
    const atThreshold = calculateGoalProjection({ ...combinedInput, availableWishes: wishes })
    const belowThreshold = calculateGoalProjection({ ...combinedInput, availableWishes: wishes - 1 })
    assert.ok(atThreshold.targetProbability >= quantile - 1e-12, `combined p${quantile * 100}`)
    assert.ok(belowThreshold.targetProbability < quantile, `combined p${quantile * 100} lower bound`)
  }
})

test('ignores Capturing Radiance for the normally guaranteed next character', () => {
  const counterOne = calculateGachaProjection({ characterGuaranteed: true, capturingRadianceCounter: 1, targetCharacterCopies: 1, directWishes: 90 })
  const counterTwo = calculateGachaProjection({ characterGuaranteed: true, capturingRadianceCounter: 2, targetCharacterCopies: 1, directWishes: 90 })
  const counterThree = calculateGachaProjection({ characterGuaranteed: true, capturingRadianceCounter: 3, targetCharacterCopies: 1, directWishes: 90 })

  assert.equal(counterOne.characterTargetProbability, 1)
  assert.equal(counterTwo.expectedCharacterWishes, counterOne.expectedCharacterWishes)
  assert.equal(counterThree.expectedCharacterWishes, counterOne.expectedCharacterWishes)
})

test('counts the CR 3 guarantee after a normally guaranteed character', () => {
  const twoCopies = calculateGachaProjection({
    characterPity: 0,
    characterGuaranteed: true,
    capturingRadianceCounter: 3,
    targetCharacterCopies: 2,
    directWishes: 180,
  })
  const threeCopies = calculateGachaProjection({
    characterPity: 0,
    characterGuaranteed: true,
    capturingRadianceCounter: 3,
    targetCharacterCopies: 3,
    directWishes: 180,
  })
  const goalProjection = calculateGoalProjection({
    availableWishes: 180,
    character: {
      characterPity: 0,
      characterGuaranteed: true,
      capturingRadianceCounter: 3,
      targetCharacterCopies: 2,
    },
    weapon: { weaponPity: 0, fatePoints: 0, targetCopies: 0 },
  })

  assert.equal(twoCopies.characterWorstCaseWishes, 180)
  assert.equal(twoCopies.guaranteedCharacterCopies, 2)
  assert.equal(twoCopies.missingWorstCase, 0)
  assert.ok(twoCopies.characterTargetProbability > 0.999)
  assert.equal(threeCopies.characterWorstCaseWishes, 360)
  assert.equal(threeCopies.guaranteedCharacterCopies, 2)
  assert.equal(goalProjection.worstCaseWishes, 180)
  assert.equal(goalProjection.targetProbability, twoCopies.characterTargetProbability)
})

test('keeps Capturing Radiance out of weapon projections', () => {
  const weapon = { weaponPity: 20, fatePoints: 0, targetCopies: 1 }
  const counterOne = calculateGoalProjection({ availableWishes: 90, character: { targetCharacterCopies: 0, capturingRadianceCounter: 1 }, weapon })
  const counterThree = calculateGoalProjection({ availableWishes: 90, character: { targetCharacterCopies: 0, capturingRadianceCounter: 3 }, weapon })

  assert.deepEqual(counterThree, counterOne)
})

test('keeps multi-copy character costs cumulative across Capturing Radiance states', () => {
  const oneCopy = calculateGachaProjection({ capturingRadianceCounter: 1, targetCharacterCopies: 1 })
  const fourCopies = calculateGachaProjection({ capturingRadianceCounter: 1, targetCharacterCopies: 4 })

  assert.ok(fourCopies.expectedCharacterWishes > oneCopy.expectedCharacterWishes)
  assert.ok(fourCopies.characterP80Wishes > oneCopy.characterP80Wishes)
})

test('decrements the CR state on a normal win and preserves it through a guarantee', () => {
  const winFromStateZero = calculateGachaProjection({
    capturingRadianceCounter: 0,
    targetCharacterCopies: 2,
    characterProfile: { win50Percent: 100 },
  })
  const winFromStateOne = calculateGachaProjection({
    capturingRadianceCounter: 1,
    targetCharacterCopies: 2,
    characterProfile: { win50Percent: 100 },
  })
  const guaranteeFromStateOne = calculateGachaProjection({
    characterGuaranteed: true,
    capturingRadianceCounter: 1,
    targetCharacterCopies: 2,
  })
  const guaranteeFromStateTwo = calculateGachaProjection({
    characterGuaranteed: true,
    capturingRadianceCounter: 2,
    targetCharacterCopies: 2,
  })

  assert.equal(winFromStateOne.expectedCharacterWishes, winFromStateZero.expectedCharacterWishes)
  assert.ok(guaranteeFromStateTwo.expectedCharacterWishes < guaranteeFromStateOne.expectedCharacterWishes)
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

test('uses custom weapon success rates with the fixed soft-pity curve in both forecasts', () => {
  const weaponInput = { weaponPity: 20, fatePoints: 0, targetCopies: 1, availableWishes: 100 }
  const standard = calculateWeaponGuaranteedCost(weaponInput)
  const personal = calculateWeaponGuaranteedCost({
    ...weaponInput,
    weaponProfile: { win50Percent: 60 },
  })
  const standardGoal = calculateGoalProjection({
    availableWishes: 100,
    character: { targetCharacterCopies: 0 },
    weapon: weaponInput,
  })
  const personalGoal = calculateGoalProjection({
    availableWishes: 100,
    character: { targetCharacterCopies: 0 },
    weapon: { ...weaponInput, weaponProfile: { win50Percent: 60 } },
  })

  assert.notEqual(personal.expectedWishes, standard.expectedWishes)
  assert.notEqual(personal.targetProbability, standard.targetProbability)
  assert.equal(personal.worstCaseWishes, standard.worstCaseWishes)
  assert.equal(personal.guaranteedCopies, standard.guaranteedCopies)
  assert.ok(Math.abs(personalGoal.expectedWishes - personal.expectedWishes) < 1e-10)
  assert.equal(personalGoal.targetProbability, personal.targetProbability)
})

test('projects character and weapon targets against one shared wish budget', () => {
  const characterInput = {
    characterPity: 20,
    targetCharacterCopies: 1,
    capturingRadianceCounter: 1,
    characterProfile: { win50Percent: 40 },
  }
  const weaponInput = { weaponPity: 20, fatePoints: 0, targetCopies: 1 }
  const characterOnly = calculateGachaProjection({ ...characterInput, directWishes: 100 })
  const weaponOnly = calculateWeaponGuaranteedCost({ ...weaponInput, availableWishes: 100 })
  const withoutWeapon = calculateGoalProjection({ availableWishes: 100, character: characterInput, weapon: { ...weaponInput, targetCopies: 0 } })
  const combined = calculateGoalProjection({ availableWishes: 100, character: characterInput, weapon: weaponInput })

  assert.equal(withoutWeapon.targetProbability, characterOnly.characterTargetProbability)
  assert.equal(withoutWeapon.expectedWishes, characterOnly.expectedCharacterWishes)
  assert.ok(Math.abs(combined.expectedWishes - characterOnly.expectedCharacterWishes - weaponOnly.expectedWishes) < 1e-10)
  assert.equal(combined.worstCaseWishes, characterOnly.characterWorstCaseWishes + weaponOnly.worstCaseWishes)
  assert.ok(combined.targetProbability < characterOnly.characterTargetProbability)
  assert.ok(combined.targetProbability < weaponOnly.targetProbability)
})

test('summarizes balance gains, wish-only spending, mixed conversions, and unchanged entries', () => {
  assert.deepEqual(summarizeBalanceChange({ primos: 1600, wishes: 2 }, { primos: 1200, wishes: 1 }), {
    kind: 'gain',
    deltaPrimogems: 400,
    deltaWishes: 1,
  })
  assert.deepEqual(summarizeBalanceChange({ primos: 1600, wishes: 5 }, { primos: 1600, wishes: 10 }), {
    kind: 'spend',
    deltaPrimogems: 0,
    deltaWishes: -5,
  })
  assert.deepEqual(summarizeBalanceChange({ primos: 0, wishes: 20 }, { primos: 3200, wishes: 0 }), {
    kind: 'mixed',
    deltaPrimogems: -3200,
    deltaWishes: 20,
  })
  assert.deepEqual(summarizeBalanceChange({ primos: 1600, wishes: 2 }, { primos: 1600, wishes: 2 }), {
    kind: 'none',
    deltaPrimogems: 0,
    deltaWishes: 0,
  })
})

test('guards calculateMetrics against zero or negative target wishes', () => {
  const zeroTarget = calculateMetrics({ primogems: 1600, directWishes: 2, pity: 10, targetWishes: 0, guaranteed: false })
  assert.equal(zeroTarget.progressPercent, 0)
  assert.equal(Number.isFinite(zeroTarget.progressPercent), true)
})
