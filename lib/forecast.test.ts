import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateGoalProjection } from './calculations.ts'
import {
  DEFAULT_FORECAST_SIMULATOR_CONFIG,
  FORECAST_MIN_DISTINCT_ENTRIES,
  FORECAST_MIN_SPAN_DAYS,
  FORECAST_PATCH_PRESETS,
  analyzeSavingsPace,
  buildCustomAccountForecast,
  buildForecastScenario,
  calculateProjectedGoalOutcome,
  getDayOfMonthResetDates,
  getStardustResetDates,
} from './forecast.ts'

test('requires at least 4 distinct valid dates and 7 calendar days from the 2nd entry to the latest', () => {
  const onlyThree = analyzeSavingsPace([
    { date: '2026-12-01', primogems: 1600, directWishes: 0 },
    { date: '2026-12-05', primogems: 3200, directWishes: 0 },
    { date: '2026-12-20', primogems: 4800, directWishes: 0 },
  ])
  assert.equal(onlyThree.status, 'insufficient_data')
  assert.equal(onlyThree.missingEntries, 1)
  assert.equal(onlyThree.requiredEntries, FORECAST_MIN_DISTINCT_ENTRIES)

  const duplicateDatesAndInvalid = analyzeSavingsPace([
    { id: 1, date: '2026-12-01', primogems: 1600, directWishes: 0 },
    { id: 2, date: '2026-12-01', primogems: 1760, directWishes: 0 },
    { id: 3, date: 'not-a-date', primogems: 2000, directWishes: 0 },
    { id: 4, date: '2026-12-05', primogems: 2400, directWishes: 0 },
    { id: 5, date: '2026-12-12', primogems: 3200, directWishes: 0 },
  ])
  assert.equal(duplicateDatesAndInvalid.status, 'insufficient_data')
  assert.equal(duplicateDatesAndInvalid.distinctEntryCount, 3)
  assert.equal(duplicateDatesAndInvalid.missingEntries, 1)

  const tooShortSpanAfterSecond = analyzeSavingsPace([
    { date: '2026-12-01', primogems: 1600, directWishes: 0 },
    { date: '2026-12-10', primogems: 1920, directWishes: 0 },
    { date: '2026-12-12', primogems: 2240, directWishes: 0 },
    { date: '2026-12-16', primogems: 2560, directWishes: 0 },
  ])
  assert.equal(tooShortSpanAfterSecond.status, 'insufficient_data')
  assert.equal(tooShortSpanAfterSecond.distinctEntryCount, 4)
  assert.equal(tooShortSpanAfterSecond.spanDays, 6)
  assert.equal(tooShortSpanAfterSecond.missingSpanDays, 1)
  assert.equal(tooShortSpanAfterSecond.requiredSpanDays, FORECAST_MIN_SPAN_DAYS)

  const exactThreshold = analyzeSavingsPace([
    { date: '2026-12-01', primogems: 16000, directWishes: 0 },
    { date: '2026-12-10', primogems: 1600, directWishes: 0 },
    { date: '2026-12-13', primogems: 2560, directWishes: 0 },
    { date: '2026-12-17', primogems: 3840, directWishes: 0 },
  ])
  assert.equal(exactThreshold.status, 'ready')
  assert.equal(exactThreshold.spanDays, 7)
  assert.equal(exactThreshold.discardedInitialDate, '2026-12-01')
})

test('discards the initial entry and treats converting primogems into direct wishes as neutral', () => {
  const result = analyzeSavingsPace([
    { date: '2026-12-01', primogems: 99999, directWishes: 500 },
    { date: '2026-12-02', primogems: 16000, directWishes: 0 },
    { date: '2026-12-04', primogems: 8000, directWishes: 50 },
    { date: '2026-12-06', primogems: 0, directWishes: 100 },
    { date: '2026-12-09', primogems: 1600, directWishes: 90 },
  ])

  assert.equal(result.status, 'ready')
  assert.equal(result.dailyWishes, 0)
  assert.equal(result.spendingEventsCount, 0)
  assert.equal(result.currentWishes, 100)
})

test('sorts entries chronologically regardless of input order and picks the newest entry per duplicate date', () => {
  const result = analyzeSavingsPace([
    { id: 40, date: '2026-12-12', primogems: 0, directWishes: 120 },
    { id: 10, date: '2026-12-01', primogems: 0, directWishes: 500 },
    { id: 20, date: '2026-12-05', primogems: 0, directWishes: 106 },
    { id: 30, date: '2026-12-02', primogems: 0, directWishes: 100 },
    { id: 41, date: '2026-12-12', primogems: 0, directWishes: 120 },
    { id: 35, date: '2026-12-08', primogems: 0, directWishes: 112 },
  ])

  assert.equal(result.status, 'ready')
  assert.equal(result.distinctEntryCount, 5)
  assert.ok(Math.abs(result.dailyWishes - 2) < 1e-9)
  assert.equal(result.currentDate, '2026-12-12')
  assert.equal(result.currentWishes, 120)
})

test('isolates large banner spending drops so pull days do not destroy the income slope', () => {
  const result = analyzeSavingsPace([
    { date: '2026-12-01', primogems: 0, directWishes: 200 },
    { date: '2026-12-02', primogems: 0, directWishes: 100 },
    { date: '2026-12-03', primogems: 0, directWishes: 102 },
    { date: '2026-12-04', primogems: 0, directWishes: 104 },
    { date: '2026-12-05', primogems: 0, directWishes: 106 },
    { date: '2026-12-06', primogems: 0, directWishes: 26 },
    { date: '2026-12-07', primogems: 0, directWishes: 28 },
    { date: '2026-12-08', primogems: 0, directWishes: 30 },
    { date: '2026-12-09', primogems: 0, directWishes: 32 },
  ])

  assert.equal(result.status, 'ready')
  assert.equal(result.spendingEventsCount, 1)
  assert.equal(result.totalSpentWishes, 80)
  assert.ok(result.dailyWishes > 1.5 && result.dailyWishes <= 2.0)
  assert.equal(result.currentWishes, 32)
})

test('clamps negative slopes without large spending events to 0 wishes/day', () => {
  const result = analyzeSavingsPace([
    { date: '2026-12-01', primogems: 0, directWishes: 100 },
    { date: '2026-12-02', primogems: 0, directWishes: 100 },
    { date: '2026-12-04', primogems: 0, directWishes: 99.5 },
    { date: '2026-12-06', primogems: 0, directWishes: 99.0 },
    { date: '2026-12-09', primogems: 0, directWishes: 98.5 },
  ])

  assert.equal(result.status, 'ready')
  assert.ok(result.rawDailyWishes < 0)
  assert.equal(result.dailyWishes, 0)
})

test('counts exact day 1 and day 16 reset dates strictly inside (startDate, targetDate]', () => {
  assert.deepEqual(getDayOfMonthResetDates('2026-12-30', '2027-03-10', 1), [
    '2027-01-01',
    '2027-02-01',
    '2027-03-01',
  ])
  assert.deepEqual(getDayOfMonthResetDates('2026-12-30', '2027-03-10', 16), [
    '2027-01-16',
    '2027-02-16',
  ])
  // Boundaries: startDate itself is excluded; targetDate itself is included.
  assert.deepEqual(getDayOfMonthResetDates('2027-01-01', '2027-02-01', 1), ['2027-02-01'])
  assert.deepEqual(getDayOfMonthResetDates('2027-01-16', '2027-02-16', 16), ['2027-02-16'])
  assert.deepEqual(getStardustResetDates('2026-12-30', '2027-01-27'), ['2027-01-01'])
})

test('counts stardust shop exactly once in custom account simulator (no double counting)', () => {
  const withoutShop = buildCustomAccountForecast({
    startDate: '2026-12-30',
    targetDate: '2027-03-10',
    startingWishes: 100,
    config: {
      ...DEFAULT_FORECAST_SIMULATOR_CONFIG,
      includeStardustShop: false,
    },
  })
  const withShop = buildCustomAccountForecast({
    startDate: '2026-12-30',
    targetDate: '2027-03-10',
    startingWishes: 100,
    config: {
      ...DEFAULT_FORECAST_SIMULATOR_CONFIG,
      includeStardustShop: true,
    },
  })

  // 3 first-of-month resets: 2027-01-01, 2027-02-01, 2027-03-01 -> exactly +15 wishes difference
  assert.equal(withoutShop.breakdown.stardustWishes, 0)
  assert.equal(withShop.breakdown.stardustWishes, 15)
  assert.ok(Math.abs(withShop.projectedWishes - withoutShop.projectedWishes - 15) < 1e-9)
  assert.equal(withShop.breakdown.baseF2pWishes, withoutShop.breakdown.baseF2pWishes)
  assert.ok(Math.abs(withShop.points[withShop.points.length - 1].projectedWishes - withShop.projectedWishes) < 1e-9)
})

test('computes exact partial Welkin days (30d vs 90d) and optional 300 Genesis Crystals', () => {
  const startDate = '2027-01-01'
  const targetDate = '2027-04-01' // 90 days exact

  const baseNoWelkin = buildCustomAccountForecast({
    startDate,
    targetDate,
    startingWishes: 0,
    config: {
      ...DEFAULT_FORECAST_SIMULATOR_CONFIG,
      abyssTier: 'none',
      theaterTier: 'none',
      onslaughtTier: 'skip',
      includeStardustShop: false,
      welkinMode: 'none',
      includeWelkinGenesis: false,
    },
  })

  const welkin30 = buildCustomAccountForecast({
    startDate,
    targetDate,
    startingWishes: 0,
    config: {
      ...DEFAULT_FORECAST_SIMULATOR_CONFIG,
      abyssTier: 'none',
      theaterTier: 'none',
      onslaughtTier: 'skip',
      includeStardustShop: false,
      welkinMode: 'days',
      welkinDays: 30,
      includeWelkinGenesis: false,
    },
  })

  const welkin30WithGenesis = buildCustomAccountForecast({
    startDate,
    targetDate,
    startingWishes: 0,
    config: {
      ...DEFAULT_FORECAST_SIMULATOR_CONFIG,
      abyssTier: 'none',
      theaterTier: 'none',
      onslaughtTier: 'skip',
      includeStardustShop: false,
      welkinMode: 'days',
      welkinDays: 30,
      includeWelkinGenesis: true,
    },
  })

  const welkinAlways = buildCustomAccountForecast({
    startDate,
    targetDate,
    startingWishes: 0,
    config: {
      ...DEFAULT_FORECAST_SIMULATOR_CONFIG,
      abyssTier: 'none',
      theaterTier: 'none',
      onslaughtTier: 'skip',
      includeStardustShop: false,
      welkinMode: 'always',
      includeWelkinGenesis: true,
    },
  })

  assert.equal(baseNoWelkin.daysRemaining, 90)
  assert.equal(welkin30.breakdown.welkinActiveDays, 30)
  assert.equal(welkin30.breakdown.welkinPrimos, 2700)
  assert.equal(welkin30.breakdown.welkinGenesisCrystals, 0)
  assert.ok(Math.abs(welkin30.projectedWishes - baseNoWelkin.projectedWishes - 2700 / 160) < 1e-9)

  assert.equal(welkin30WithGenesis.breakdown.welkinBlessingsCount, 1)
  assert.equal(welkin30WithGenesis.breakdown.welkinGenesisCrystals, 300)
  assert.ok(Math.abs(welkin30WithGenesis.projectedWishes - welkin30.projectedWishes - 300 / 160) < 1e-9)

  assert.equal(welkinAlways.breakdown.welkinActiveDays, 90)
  assert.equal(welkinAlways.breakdown.welkinPrimos, 8100)
  assert.equal(welkinAlways.breakdown.welkinBlessingsCount, 3)
  assert.equal(welkinAlways.breakdown.welkinGenesisCrystals, 900)
  assert.ok(Math.abs(welkinAlways.projectedWishes - baseNoWelkin.projectedWishes - 9000 / 160) < 1e-9)
})

test('calculates Abyss, Theater, Onslaught tiers, Battle Pass, and custom dates accurately', () => {
  const result = buildCustomAccountForecast({
    startDate: '2026-12-30',
    targetDate: '2027-02-10', // 42 days exact: Jan 1, Jan 16, Feb 1, 1 patch cycle
    startingWishes: 50,
    config: {
      patchPreset: 'dry',
      abyssTier: 'floor-11', // 600p × 1 (Jan 16)
      theaterTier: 'act-10', // 800p × 2 (Jan 1, Feb 1)
      onslaughtTier: 'level-2', // 300p × 1 (day 42)
      includeStardustShop: true, // 5w × 2 (Jan 1, Feb 1) = 10w
      welkinMode: 'none',
      welkinDays: 0,
      includeWelkinGenesis: false,
      battlePassMode: 'every-patch', // 1 pass = 680p + 4 fates = 8.25w
      battlePassCount: 0,
    },
  })

  assert.equal(result.daysRemaining, 42)
  assert.equal(result.breakdown.baseF2pWishes, 50)
  assert.equal(result.breakdown.dailyCommissionPrimos, 2520)
  assert.equal(result.breakdown.abyssPrimos, 600)
  assert.equal(result.breakdown.theaterPrimos, 1600)
  assert.equal(result.breakdown.onslaughtPrimos, 300)
  assert.equal(result.breakdown.stardustWishes, 10)
  assert.equal(result.breakdown.battlePassCount, 1)
  assert.equal(result.breakdown.battlePassWishes, 8.25)

  const expectedAdded = 50 + 600 / 160 + 1600 / 160 + 300 / 160 + 10 + 8.25
  assert.ok(Math.abs(result.breakdown.totalAddedWishes - expectedAdded) < 1e-9)
  assert.ok(Math.abs(result.projectedWishes - (50 + expectedAdded)) < 1e-9)

  // Verify the 3 calibrated F2P base presets (no endgame, no shop)
  assert.deepEqual(
    FORECAST_PATCH_PRESETS.map((p) => [p.id, p.baseWishesPerPatch]),
    [
      ['dry', 50],
      ['average', 63],
      ['big', 72],
    ],
  )
})

test('supports buildForecastScenario stardust resets for Real Pace mode', () => {
  const withoutShop = buildForecastScenario({
    startDate: '2026-12-30',
    targetDate: '2027-02-10',
    startingWishes: 50,
    dailyWishes: 2,
    includeStardustShop: false,
  })
  const withShop = buildForecastScenario({
    startDate: '2026-12-30',
    targetDate: '2027-02-10',
    startingWishes: 50,
    dailyWishes: 2,
    includeStardustShop: true,
  })

  assert.equal(withoutShop.daysRemaining, 42)
  assert.equal(withoutShop.stardustBonusWishes, 0)
  assert.equal(withoutShop.projectedWishes, 134)
  assert.deepEqual(withShop.stardustResetDates, ['2027-01-01', '2027-02-01'])
  assert.equal(withShop.stardustBonusWishes, 10)
  assert.equal(withShop.projectedWishes, 144)
})

test('delegates projected probability directly to existing calculation functions without altering formulas', () => {
  const target = {
    characterPity: 15,
    characterGuaranteed: false,
    capturingRadianceCounter: 1,
    targetCharacterCopies: 2,
    weaponPity: 10,
    fatePoints: 0,
    targetWeaponCopies: 1,
  }

  const outcome = calculateProjectedGoalOutcome(220.9, target)
  const direct = calculateGoalProjection({
    availableWishes: 220,
    character: {
      characterPity: 15,
      characterGuaranteed: false,
      capturingRadianceCounter: 1,
      targetCharacterCopies: 2,
    },
    weapon: {
      weaponPity: 10,
      fatePoints: 0,
      targetCopies: 1,
    },
  })

  assert.equal(outcome.availableWishes, 220)
  assert.deepEqual(outcome.goal, direct)
})
