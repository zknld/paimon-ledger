import {
  calculateGachaProjection,
  calculateGoalProjection,
  calculateWeaponGuaranteedCost,
} from './calculations.ts'
import { isValidIsoDate } from './versions.ts'

export const FORECAST_MIN_DISTINCT_ENTRIES = 4
export const FORECAST_MIN_SPAN_DAYS = 7
export const FORECAST_SPEND_DROP_THRESHOLD = 1
export const FORECAST_PATCH_DAYS = 42

// ============================================================================
// Calibrated v7.1–v7.3 income layers (strictly separated — NO double counting)
// ============================================================================

/** Daily Commissions: 60 primogems/day = 2,520 primogems (15.75 wishes) per 42-day patch. */
export const FORECAST_DAILY_COMMISSION_PRIMOS = 60
export const FORECAST_DAILY_COMMISSION_WISHES_PER_PATCH =
  (FORECAST_DAILY_COMMISSION_PRIMOS * FORECAST_PATCH_DAYS) / 160 // 15.75

/** Paimon's Bargains (Stardust Shop): +5 Intertwined Fates on every 1st of the month. */
export const FORECAST_STARDUST_WISHES_PER_MONTH = 5

/** Welkin Moon: 90 primogems/day + optional 300 Genesis Crystals per 30-day blessing. */
export const FORECAST_WELKIN_DAILY_PRIMOS = 90
export const FORECAST_WELKIN_BLESSING_DAYS = 30
export const FORECAST_WELKIN_GENESIS_CRYSTALS = 300

/** Gnostic Hymn (Battle Pass): 680 primogems + 4 Intertwined Fates = 8.25 wishes per pass. */
export const FORECAST_BP_PRIMOS = 680
export const FORECAST_BP_FATES = 4
export const FORECAST_BP_WISHES_PER_PASS = FORECAST_BP_PRIMOS / 160 + FORECAST_BP_FATES // 8.25

export type ForecastPatchPresetId = 'dry' | 'average' | 'big'

export type ForecastPatchPreset = {
  id: ForecastPatchPresetId
  label: string
  example: string
  /** Total base F2P wishes per 42d (Dailies + Events/Quests/Maint 600/Codes 300/HoYoLAB/Exploration). Excludes endgame, Stardust Shop, and paid subs. */
  baseWishesPerPatch: number
  /** Extra content wishes per 42d beyond the 15.75 wishes from daily commissions. */
  contentWishesPerPatch: number
  dailyBaseWishes: number
  description: string
}

export const FORECAST_PATCH_PRESETS: readonly ForecastPatchPreset[] = [
  {
    id: 'dry',
    label: 'Dry Patch',
    example: 'e.g. v7.3 (no new map)',
    baseWishesPerPatch: 50,
    contentWishesPerPatch: 50 - FORECAST_DAILY_COMMISSION_WISHES_PER_PATCH, // 34.25
    dailyBaseWishes: 50 / FORECAST_PATCH_DAYS,
    description: '~50 base wishes / 42d (~65–69 incl. endgame + shop)',
  },
  {
    id: 'average',
    label: 'Average Patch',
    example: 'e.g. v7.2 (standard)',
    baseWishesPerPatch: 63,
    contentWishesPerPatch: 63 - FORECAST_DAILY_COMMISSION_WISHES_PER_PATCH, // 47.25
    dailyBaseWishes: 63 / FORECAST_PATCH_DAYS, // 1.50 exact
    description: '~63 base wishes / 42d (~80–84 incl. endgame + shop)',
  },
  {
    id: 'big',
    label: 'Big / Map Patch',
    example: 'e.g. v7.1 (new map / anniv.)',
    baseWishesPerPatch: 72,
    contentWishesPerPatch: 72 - FORECAST_DAILY_COMMISSION_WISHES_PER_PATCH, // 56.25
    dailyBaseWishes: 72 / FORECAST_PATCH_DAYS,
    description: '~72 base wishes / 42d (~88–92 incl. endgame + shop)',
  },
] as const

export type ForecastAbyssTierId = 'none' | 'floor-9' | 'floor-10' | 'floor-11' | 'floor-12'

export const FORECAST_ABYSS_TIERS: readonly {
  id: ForecastAbyssTierId
  label: string
  primos: number
}[] = [
  { id: 'none', label: 'No clear', primos: 0 },
  { id: 'floor-9', label: 'Floor 9 (9★)', primos: 200 },
  { id: 'floor-10', label: 'Floor 10 (18★)', primos: 400 },
  { id: 'floor-11', label: 'Floor 11 (27★)', primos: 600 },
  { id: 'floor-12', label: 'Floor 12 (36★)', primos: 800 },
] as const

export type ForecastTheaterTierId = 'none' | 'act-3' | 'act-6' | 'act-8' | 'act-10' | 'act-12'

export const FORECAST_THEATER_TIERS: readonly {
  id: ForecastTheaterTierId
  label: string
  primos: number
}[] = [
  { id: 'none', label: 'No clear', primos: 0 },
  { id: 'act-3', label: 'Act 3', primos: 220 },
  { id: 'act-6', label: 'Act 6', primos: 440 },
  { id: 'act-8', label: 'Act 8', primos: 620 },
  { id: 'act-10', label: 'Act 10', primos: 800 },
  { id: 'act-12', label: 'Act 12 (incl. Arcana)', primos: 1000 },
] as const

export type ForecastOnslaughtTierId = 'skip' | 'level-1' | 'level-2' | 'level-3'

export const FORECAST_ONSLAUGHT_TIERS: readonly {
  id: ForecastOnslaughtTierId
  label: string
  primos: number
}[] = [
  { id: 'skip', label: 'Skip', primos: 0 },
  { id: 'level-1', label: 'Level 1', primos: 150 },
  { id: 'level-2', label: 'Level 2', primos: 300 },
  { id: 'level-3', label: 'Level 3', primos: 450 },
] as const

export type ForecastWelkinMode = 'none' | 'days' | 'always'
export type ForecastBattlePassMode = 'off' | 'every-patch' | 'manual'

export type ForecastSimulatorConfig = {
  patchPreset: ForecastPatchPresetId
  abyssTier: ForecastAbyssTierId
  theaterTier: ForecastTheaterTierId
  onslaughtTier: ForecastOnslaughtTierId
  includeStardustShop: boolean
  welkinMode: ForecastWelkinMode
  welkinDays: number
  includeWelkinGenesis: boolean
  battlePassMode: ForecastBattlePassMode
  battlePassCount: number
}

export const DEFAULT_FORECAST_SIMULATOR_CONFIG: ForecastSimulatorConfig = {
  patchPreset: 'average',
  abyssTier: 'floor-12',
  theaterTier: 'act-12',
  onslaughtTier: 'level-3',
  includeStardustShop: true,
  welkinMode: 'none',
  welkinDays: 30,
  includeWelkinGenesis: false,
  battlePassMode: 'off',
  battlePassCount: 1,
}

export type ForecastLogEntry = {
  id?: number
  date: string
  primogems: number
  directWishes?: number
}

export type ForecastHistoryPoint = {
  date: string
  primogems: number
  directWishes: number
  totalWishes: number
  isSpendEvent: boolean
  spendDropWishes: number
  adjustedWishes: number
}

export type ForecastProjectionPoint = {
  date: string
  daysFromStart: number
  baseProjectedWishes: number
  stardustBonusWishes: number
  projectedWishes: number
  isStardustReset: boolean
  isAbyssReset?: boolean
  isTheaterReset?: boolean
  isOnslaughtReset?: boolean
  events?: string[]
}

export type ForecastPaceAnalysis =
  | {
      status: 'insufficient_data'
      distinctEntryCount: number
      requiredEntries: number
      missingEntries: number
      spanDays: number
      requiredSpanDays: number
      missingSpanDays: number
      history: ForecastHistoryPoint[]
      currentWishes: number
      currentDate: string | null
    }
  | {
      status: 'ready'
      distinctEntryCount: number
      requiredEntries: number
      spanDays: number
      requiredSpanDays: number
      dailyWishes: number
      rawDailyWishes: number
      weeklyWishes: number
      wishesPerPatch: number
      spendingEventsCount: number
      totalSpentWishes: number
      history: ForecastHistoryPoint[]
      regressionSeries: ForecastHistoryPoint[]
      currentWishes: number
      currentDate: string
      discardedInitialDate: string
    }

export type ForecastGoalTargetInput = {
  characterPity: number
  characterGuaranteed: boolean
  capturingRadianceCounter: number
  targetCharacterCopies: number
  characterWin50Percent?: number
  weaponPity: number
  fatePoints: number
  targetWeaponCopies: number
  weaponWin50Percent?: number
}

export type ForecastScenarioResult = {
  startDate: string
  targetDate: string
  daysRemaining: number
  startingWishes: number
  dailyWishes: number
  paceAddedWishes: number
  stardustResetDates: string[]
  stardustBonusWishes: number
  totalAddedWishes: number
  projectedWishes: number
  projectedWholeWishes: number
  points: ForecastProjectionPoint[]
}

export type CustomAccountBreakdown = {
  patchPreset: ForecastPatchPreset
  dailyCommissionPrimos: number
  dailyCommissionWishes: number
  patchContentWishes: number
  baseF2pWishes: number
  abyssResetDates: string[]
  abyssPrimos: number
  abyssWishes: number
  theaterResetDates: string[]
  theaterPrimos: number
  theaterWishes: number
  onslaughtDates: string[]
  onslaughtPrimos: number
  onslaughtWishes: number
  stardustResetDates: string[]
  stardustWishes: number
  welkinActiveDays: number
  welkinPrimos: number
  welkinWishes: number
  welkinBlessingsCount: number
  welkinGenesisCrystals: number
  welkinGenesisWishes: number
  battlePassCount: number
  battlePassPrimos: number
  battlePassFates: number
  battlePassWishes: number
  totalAddedWishes: number
  equivalentDailyWishes: number
  equivalentPatchWishes: number
}

export type CustomAccountForecastResult = {
  startDate: string
  targetDate: string
  daysRemaining: number
  startingWishes: number
  projectedWishes: number
  projectedWholeWishes: number
  breakdown: CustomAccountBreakdown
  points: ForecastProjectionPoint[]
}

const MS_PER_DAY = 86_400_000

function parseIsoUtcMs(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`)
}

function formatUtcIsoDate(ms: number): string {
  const date = new Date(ms)
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addCalendarDays(isoDate: string, days: number): string {
  return formatUtcIsoDate(parseIsoUtcMs(isoDate) + Math.trunc(days) * MS_PER_DAY)
}

export function diffCalendarDays(fromIsoDate: string, toIsoDate: string): number {
  return Math.round((parseIsoUtcMs(toIsoDate) - parseIsoUtcMs(fromIsoDate)) / MS_PER_DAY)
}

export function toWishEquivalents(primogems: number, directWishes = 0): number {
  const safePrimos = Math.max(0, Number.isFinite(primogems) ? primogems : 0)
  const safeDirect = Math.max(0, Number.isFinite(directWishes) ? directWishes : 0)
  return safePrimos / 160 + safeDirect
}

/**
 * Returns every calendar date matching `dayOfMonth` (1..28) strictly after
 * `fromIsoDate` and on or before `toIsoDate`, using UTC calendar math.
 */
export function getDayOfMonthResetDates(
  fromIsoDate: string,
  toIsoDate: string,
  dayOfMonth: number,
): string[] {
  if (!isValidIsoDate(fromIsoDate) || !isValidIsoDate(toIsoDate)) return []
  if (toIsoDate <= fromIsoDate) return []
  const clampedDay = Math.max(1, Math.min(28, Math.trunc(dayOfMonth)))
  const dayStr = String(clampedDay).padStart(2, '0')

  const [fromYear, fromMonth] = fromIsoDate.split('-').map(Number)
  let year = fromYear
  let month = fromMonth

  const resets: string[] = []
  while (true) {
    const candidate = `${year}-${String(month).padStart(2, '0')}-${dayStr}`
    if (candidate > toIsoDate) break
    if (candidate > fromIsoDate) resets.push(candidate)
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
  return resets
}

/**
 * Returns every 1st-of-month ISO date strictly after `fromIsoDate`
 * and on or before `toIsoDate`.
 */
export function getStardustResetDates(fromIsoDate: string, toIsoDate: string): string[] {
  return getDayOfMonthResetDates(fromIsoDate, toIsoDate, 1)
}

/**
 * Returns day offsets (42, 84, 126, ...) for each completed 42-day patch cycle
 * within `daysRemaining`.
 */
export function getPatchCycleOffsets(daysRemaining: number): number[] {
  const safeDays = Math.max(0, Math.trunc(daysRemaining))
  const count = Math.floor(safeDays / FORECAST_PATCH_DAYS)
  return Array.from({ length: count }, (_, index) => (index + 1) * FORECAST_PATCH_DAYS)
}

function deduplicateAndSortLogs(logs: ForecastLogEntry[]): Array<{
  date: string
  primogems: number
  directWishes: number
  totalWishes: number
}> {
  const byDate = new Map<
    string,
    { id: number; order: number; date: string; primogems: number; directWishes: number; totalWishes: number }
  >()

  logs.forEach((log, index) => {
    if (!log || typeof log.date !== 'string' || !isValidIsoDate(log.date)) return
    const primogems = Math.max(0, Number.isFinite(log.primogems) ? log.primogems : 0)
    const directWishes = Math.max(0, Number.isFinite(log.directWishes ?? 0) ? (log.directWishes ?? 0) : 0)
    const id = typeof log.id === 'number' && Number.isFinite(log.id) ? log.id : -1
    const existing = byDate.get(log.date)

    if (
      !existing ||
      (id !== -1 && existing.id !== -1 ? id > existing.id : index >= existing.order)
    ) {
      byDate.set(log.date, {
        id,
        order: index,
        date: log.date,
        primogems,
        directWishes,
        totalWishes: toWishEquivalents(primogems, directWishes),
      })
    }
  })

  return [...byDate.values()]
    .sort((left, right) => left.date.localeCompare(right.date))
    .map(({ date, primogems, directWishes, totalWishes }) => ({
      date,
      primogems,
      directWishes,
      totalWishes,
    }))
}

function buildAdjustedHistory(
  entries: Array<{ date: string; primogems: number; directWishes: number; totalWishes: number }>,
  spendDropThreshold: number,
): {
  points: ForecastHistoryPoint[]
  spendingEventsCount: number
  totalSpentWishes: number
} {
  let adjustedWishes = 0
  let spendingEventsCount = 0
  let totalSpentWishes = 0

  const points: ForecastHistoryPoint[] = entries.map((entry, index) => {
    if (index === 0) {
      adjustedWishes = entry.totalWishes
      return {
        ...entry,
        isSpendEvent: false,
        spendDropWishes: 0,
        adjustedWishes,
      }
    }

    const previous = entries[index - 1]
    const delta = entry.totalWishes - previous.totalWishes

    if (delta <= -spendDropThreshold) {
      const drop = Math.abs(delta)
      spendingEventsCount += 1
      totalSpentWishes += drop
      return {
        ...entry,
        isSpendEvent: true,
        spendDropWishes: drop,
        adjustedWishes,
      }
    }

    adjustedWishes += delta
    return {
      ...entry,
      isSpendEvent: false,
      spendDropWishes: 0,
      adjustedWishes,
    }
  })

  return { points, spendingEventsCount, totalSpentWishes }
}

function calculateOlsSlope(points: Array<{ x: number; y: number }>): number {
  const n = points.length
  if (n < 2) return 0

  let sumX = 0
  let sumY = 0
  for (const point of points) {
    sumX += point.x
    sumY += point.y
  }
  const meanX = sumX / n
  const meanY = sumY / n

  let numerator = 0
  let denominator = 0
  for (const point of points) {
    const dx = point.x - meanX
    numerator += dx * (point.y - meanY)
    denominator += dx * dx
  }

  if (denominator <= 0) return 0
  return numerator / denominator
}

export function analyzeSavingsPace(
  logs: ForecastLogEntry[],
  options?: { spendDropThreshold?: number },
): ForecastPaceAnalysis {
  const spendDropThreshold = Math.max(0.01, options?.spendDropThreshold ?? FORECAST_SPEND_DROP_THRESHOLD)
  const chronological = deduplicateAndSortLogs(logs)
  const distinctEntryCount = chronological.length
  const latest = chronological[chronological.length - 1] ?? null
  const second = chronological[1] ?? null
  const spanDays = second && latest ? Math.max(0, diffCalendarDays(second.date, latest.date)) : 0

  const missingEntries = Math.max(0, FORECAST_MIN_DISTINCT_ENTRIES - distinctEntryCount)
  const missingSpanDays = Math.max(0, FORECAST_MIN_SPAN_DAYS - spanDays)

  const fullHistory = buildAdjustedHistory(chronological, spendDropThreshold).points

  if (missingEntries > 0 || missingSpanDays > 0 || !second || !latest) {
    return {
      status: 'insufficient_data',
      distinctEntryCount,
      requiredEntries: FORECAST_MIN_DISTINCT_ENTRIES,
      missingEntries,
      spanDays,
      requiredSpanDays: FORECAST_MIN_SPAN_DAYS,
      missingSpanDays,
      history: fullHistory,
      currentWishes: latest?.totalWishes ?? 0,
      currentDate: latest?.date ?? null,
    }
  }

  const regressionInput = chronological.slice(1)
  const adjusted = buildAdjustedHistory(regressionInput, spendDropThreshold)
  const startDate = regressionInput[0].date
  const olsPoints = adjusted.points.map((point) => ({
    x: diffCalendarDays(startDate, point.date),
    y: point.adjustedWishes,
  }))

  const rawDailyWishes = calculateOlsSlope(olsPoints)
  const dailyWishes = Math.max(0, rawDailyWishes)

  return {
    status: 'ready',
    distinctEntryCount,
    requiredEntries: FORECAST_MIN_DISTINCT_ENTRIES,
    spanDays,
    requiredSpanDays: FORECAST_MIN_SPAN_DAYS,
    dailyWishes,
    rawDailyWishes,
    weeklyWishes: dailyWishes * 7,
    wishesPerPatch: dailyWishes * FORECAST_PATCH_DAYS,
    spendingEventsCount: adjusted.spendingEventsCount,
    totalSpentWishes: adjusted.totalSpentWishes,
    history: fullHistory,
    regressionSeries: adjusted.points,
    currentWishes: latest.totalWishes,
    currentDate: latest.date,
    discardedInitialDate: chronological[0].date,
  }
}

export function buildForecastScenario(input: {
  startDate: string
  targetDate: string
  startingWishes: number
  dailyWishes: number
  includeStardustShop?: boolean
}): ForecastScenarioResult {
  const safeStartingWishes = Math.max(0, Number.isFinite(input.startingWishes) ? input.startingWishes : 0)
  const safeDailyWishes = Math.max(0, Number.isFinite(input.dailyWishes) ? input.dailyWishes : 0)
  const includeStardustShop = Boolean(input.includeStardustShop)

  const rawDaysRemaining =
    isValidIsoDate(input.startDate) && isValidIsoDate(input.targetDate)
      ? diffCalendarDays(input.startDate, input.targetDate)
      : 0
  const daysRemaining = Math.max(0, rawDaysRemaining)

  const stardustResetDates =
    includeStardustShop && daysRemaining > 0
      ? getStardustResetDates(input.startDate, input.targetDate)
      : []
  const stardustResetSet = new Set(stardustResetDates)

  const points: ForecastProjectionPoint[] = []
  let cumulativeStardustBonus = 0

  for (let day = 0; day <= daysRemaining; day += 1) {
    const date = addCalendarDays(input.startDate, day)
    const isStardustReset = day > 0 && stardustResetSet.has(date)
    if (isStardustReset) {
      cumulativeStardustBonus += FORECAST_STARDUST_WISHES_PER_MONTH
    }
    const baseProjectedWishes = safeStartingWishes + safeDailyWishes * day
    points.push({
      date,
      daysFromStart: day,
      baseProjectedWishes,
      stardustBonusWishes: cumulativeStardustBonus,
      projectedWishes: baseProjectedWishes + cumulativeStardustBonus,
      isStardustReset,
      events: isStardustReset ? [`Stardust Shop (+${FORECAST_STARDUST_WISHES_PER_MONTH}w)`] : undefined,
    })
  }

  const lastPoint = points[points.length - 1]
  const paceAddedWishes = safeDailyWishes * daysRemaining
  const stardustBonusWishes = lastPoint?.stardustBonusWishes ?? 0
  const projectedWishes = lastPoint?.projectedWishes ?? safeStartingWishes

  return {
    startDate: input.startDate,
    targetDate: daysRemaining > 0 ? input.targetDate : input.startDate,
    daysRemaining,
    startingWishes: safeStartingWishes,
    dailyWishes: safeDailyWishes,
    paceAddedWishes,
    stardustResetDates,
    stardustBonusWishes,
    totalAddedWishes: paceAddedWishes + stardustBonusWishes,
    projectedWishes,
    projectedWholeWishes: Math.max(0, Math.floor(projectedWishes)),
    points,
  }
}

export function buildCustomAccountForecast(input: {
  startDate: string
  targetDate: string
  startingWishes: number
  config: ForecastSimulatorConfig
}): CustomAccountForecastResult {
  const safeStartingWishes = Math.max(0, Number.isFinite(input.startingWishes) ? input.startingWishes : 0)
  const rawDaysRemaining =
    isValidIsoDate(input.startDate) && isValidIsoDate(input.targetDate)
      ? diffCalendarDays(input.startDate, input.targetDate)
      : 0
  const daysRemaining = Math.max(0, rawDaysRemaining)
  const effectiveTargetDate = daysRemaining > 0 ? input.targetDate : input.startDate

  const patchPreset =
    FORECAST_PATCH_PRESETS.find((item) => item.id === input.config.patchPreset) ??
    FORECAST_PATCH_PRESETS[1]
  const abyssTier =
    FORECAST_ABYSS_TIERS.find((item) => item.id === input.config.abyssTier) ??
    FORECAST_ABYSS_TIERS[4]
  const theaterTier =
    FORECAST_THEATER_TIERS.find((item) => item.id === input.config.theaterTier) ??
    FORECAST_THEATER_TIERS[5]
  const onslaughtTier =
    FORECAST_ONSLAUGHT_TIERS.find((item) => item.id === input.config.onslaughtTier) ??
    FORECAST_ONSLAUGHT_TIERS[3]

  const firstOfMonthDates =
    daysRemaining > 0 ? getDayOfMonthResetDates(input.startDate, effectiveTargetDate, 1) : []
  const sixteenthOfMonthDates =
    daysRemaining > 0 ? getDayOfMonthResetDates(input.startDate, effectiveTargetDate, 16) : []
  const patchCycleOffsets = getPatchCycleOffsets(daysRemaining)
  const onslaughtDates = patchCycleOffsets.map((offset) => addCalendarDays(input.startDate, offset))

  const abyssResetDates = abyssTier.primos > 0 ? sixteenthOfMonthDates : []
  const theaterResetDates = theaterTier.primos > 0 ? firstOfMonthDates : []
  const stardustResetDates = input.config.includeStardustShop ? firstOfMonthDates : []
  const activeOnslaughtDates = onslaughtTier.primos > 0 ? onslaughtDates : []

  const abyssSet = new Set(abyssResetDates)
  const theaterSet = new Set(theaterResetDates)
  const stardustSet = new Set(stardustResetDates)
  const onslaughtSet = new Set(activeOnslaughtDates)

  // Welkin Moon active days & optional 300 Genesis Crystals per 30-day blessing purchased
  const requestedWelkinDays = Math.max(
    0,
    Number.isFinite(input.config.welkinDays) ? Math.trunc(input.config.welkinDays) : 0,
  )
  const welkinActiveDays =
    input.config.welkinMode === 'always'
      ? daysRemaining
      : input.config.welkinMode === 'days'
        ? Math.min(daysRemaining, requestedWelkinDays)
        : 0

  const welkinBlessingsCount =
    input.config.includeWelkinGenesis && welkinActiveDays > 0
      ? input.config.welkinMode === 'always'
        ? Math.ceil(daysRemaining / FORECAST_WELKIN_BLESSING_DAYS)
        : Math.floor(requestedWelkinDays / FORECAST_WELKIN_BLESSING_DAYS)
      : 0

  // Map Genesis Crystal grant days (day 1, 31, 61, ...) capped inside [1, daysRemaining]
  const genesisGrantCountsByDay = new Map<number, number>()
  if (daysRemaining > 0 && welkinBlessingsCount > 0) {
    for (let i = 0; i < welkinBlessingsCount; i += 1) {
      const grantDay = Math.min(daysRemaining, 1 + i * FORECAST_WELKIN_BLESSING_DAYS)
      genesisGrantCountsByDay.set(grantDay, (genesisGrantCountsByDay.get(grantDay) ?? 0) + 1)
    }
  }

  // Battle Pass (Gnostic Hymn) passes
  const manualBpCount = Math.max(
    0,
    Number.isFinite(input.config.battlePassCount) ? Math.trunc(input.config.battlePassCount) : 0,
  )
  const battlePassCount =
    daysRemaining <= 0
      ? 0
      : input.config.battlePassMode === 'every-patch'
        ? patchCycleOffsets.length
        : input.config.battlePassMode === 'manual'
          ? manualBpCount
          : 0

  const bpGrantCountsByDay = new Map<number, number>()
  if (daysRemaining > 0 && battlePassCount > 0) {
    if (input.config.battlePassMode === 'every-patch') {
      for (const offset of patchCycleOffsets) {
        bpGrantCountsByDay.set(offset, (bpGrantCountsByDay.get(offset) ?? 0) + 1)
      }
    } else {
      for (let i = 0; i < battlePassCount; i += 1) {
        const grantDay = Math.min(
          daysRemaining,
          Math.max(1, Math.round(((i + 1) * daysRemaining) / battlePassCount)),
        )
        bpGrantCountsByDay.set(grantDay, (bpGrantCountsByDay.get(grantDay) ?? 0) + 1)
      }
    }
  }

  const dailyCommissionWishPerDay = FORECAST_DAILY_COMMISSION_PRIMOS / 160
  const patchContentWishPerDay = patchPreset.contentWishesPerPatch / FORECAST_PATCH_DAYS
  const baseDailyWishPerDay = dailyCommissionWishPerDay + patchContentWishPerDay
  const welkinWishPerDay = FORECAST_WELKIN_DAILY_PRIMOS / 160
  const genesisWishPerBlessing = FORECAST_WELKIN_GENESIS_CRYSTALS / 160

  let cumulativeWishes = safeStartingWishes
  let cumulativeStardustWishes = 0
  const points: ForecastProjectionPoint[] = []

  for (let day = 0; day <= daysRemaining; day += 1) {
    const date = addCalendarDays(input.startDate, day)
    const events: string[] = []
    let isStardustReset = false
    let isAbyssReset = false
    let isTheaterReset = false
    let isOnslaughtReset = false

    if (day > 0) {
      // Base F2P income (dailies + patch content — NO endgame, NO shop, NO paid subs)
      cumulativeWishes += baseDailyWishPerDay

      if (day <= welkinActiveDays) {
        cumulativeWishes += welkinWishPerDay
      }

      const genesisGrants = genesisGrantCountsByDay.get(day) ?? 0
      if (genesisGrants > 0) {
        const bonus = genesisGrants * genesisWishPerBlessing
        cumulativeWishes += bonus
        events.push(
          `Welkin Crystals (+${genesisGrants * FORECAST_WELKIN_GENESIS_CRYSTALS} GC)`,
        )
      }

      const bpGrants = bpGrantCountsByDay.get(day) ?? 0
      if (bpGrants > 0) {
        cumulativeWishes += bpGrants * FORECAST_BP_WISHES_PER_PASS
        events.push(
          `Battle Pass ×${bpGrants} (+${(bpGrants * FORECAST_BP_WISHES_PER_PASS).toFixed(2)}w)`,
        )
      }

      if (stardustSet.has(date)) {
        isStardustReset = true
        cumulativeStardustWishes += FORECAST_STARDUST_WISHES_PER_MONTH
        cumulativeWishes += FORECAST_STARDUST_WISHES_PER_MONTH
        events.push(`Stardust Shop (+${FORECAST_STARDUST_WISHES_PER_MONTH}w)`)
      }

      if (theaterSet.has(date)) {
        isTheaterReset = true
        cumulativeWishes += theaterTier.primos / 160
        events.push(`Imaginarium Theater (+${theaterTier.primos}p)`)
      }

      if (abyssSet.has(date)) {
        isAbyssReset = true
        cumulativeWishes += abyssTier.primos / 160
        events.push(`Spiral Abyss (+${abyssTier.primos}p)`)
      }

      if (onslaughtSet.has(date)) {
        isOnslaughtReset = true
        cumulativeWishes += onslaughtTier.primos / 160
        events.push(`Stygian Onslaught (+${onslaughtTier.primos}p)`)
      }
    }

    points.push({
      date,
      daysFromStart: day,
      baseProjectedWishes: cumulativeWishes - cumulativeStardustWishes,
      stardustBonusWishes: cumulativeStardustWishes,
      projectedWishes: cumulativeWishes,
      isStardustReset,
      isAbyssReset,
      isTheaterReset,
      isOnslaughtReset,
      events: events.length > 0 ? events : undefined,
    })
  }

  const dailyCommissionPrimos = daysRemaining * FORECAST_DAILY_COMMISSION_PRIMOS
  const dailyCommissionWishes = dailyCommissionPrimos / 160
  const patchContentWishes = daysRemaining * patchContentWishPerDay
  const baseF2pWishes = dailyCommissionWishes + patchContentWishes

  const abyssPrimos = abyssResetDates.length * abyssTier.primos
  const abyssWishes = abyssPrimos / 160
  const theaterPrimos = theaterResetDates.length * theaterTier.primos
  const theaterWishes = theaterPrimos / 160
  const onslaughtPrimos = activeOnslaughtDates.length * onslaughtTier.primos
  const onslaughtWishes = onslaughtPrimos / 160
  const stardustWishes = stardustResetDates.length * FORECAST_STARDUST_WISHES_PER_MONTH

  const welkinPrimos = welkinActiveDays * FORECAST_WELKIN_DAILY_PRIMOS
  const welkinWishes = welkinPrimos / 160
  const welkinGenesisCrystals = welkinBlessingsCount * FORECAST_WELKIN_GENESIS_CRYSTALS
  const welkinGenesisWishes = welkinGenesisCrystals / 160

  const battlePassPrimos = battlePassCount * FORECAST_BP_PRIMOS
  const battlePassFates = battlePassCount * FORECAST_BP_FATES
  const battlePassWishes = battlePassCount * FORECAST_BP_WISHES_PER_PASS

  const totalAddedWishes =
    baseF2pWishes +
    abyssWishes +
    theaterWishes +
    onslaughtWishes +
    stardustWishes +
    welkinWishes +
    welkinGenesisWishes +
    battlePassWishes

  const projectedWishes = safeStartingWishes + totalAddedWishes
  const equivalentDailyWishes = daysRemaining > 0 ? totalAddedWishes / daysRemaining : 0

  return {
    startDate: input.startDate,
    targetDate: effectiveTargetDate,
    daysRemaining,
    startingWishes: safeStartingWishes,
    projectedWishes,
    projectedWholeWishes: Math.max(0, Math.floor(projectedWishes)),
    breakdown: {
      patchPreset,
      dailyCommissionPrimos,
      dailyCommissionWishes,
      patchContentWishes,
      baseF2pWishes,
      abyssResetDates,
      abyssPrimos,
      abyssWishes,
      theaterResetDates,
      theaterPrimos,
      theaterWishes,
      onslaughtDates: activeOnslaughtDates,
      onslaughtPrimos,
      onslaughtWishes,
      stardustResetDates,
      stardustWishes,
      welkinActiveDays,
      welkinPrimos,
      welkinWishes,
      welkinBlessingsCount,
      welkinGenesisCrystals,
      welkinGenesisWishes,
      battlePassCount,
      battlePassPrimos,
      battlePassFates,
      battlePassWishes,
      totalAddedWishes,
      equivalentDailyWishes,
      equivalentPatchWishes: equivalentDailyWishes * FORECAST_PATCH_DAYS,
    },
    points,
  }
}

export function sanitizeSimulatorConfig(raw: unknown): ForecastSimulatorConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_FORECAST_SIMULATOR_CONFIG }
  const obj = raw as Record<string, unknown>

  const validPatchIds = new Set(FORECAST_PATCH_PRESETS.map((p) => p.id))
  const validAbyssIds = new Set(FORECAST_ABYSS_TIERS.map((p) => p.id))
  const validTheaterIds = new Set(FORECAST_THEATER_TIERS.map((p) => p.id))
  const validOnslaughtIds = new Set(FORECAST_ONSLAUGHT_TIERS.map((p) => p.id))

  const welkinMode: ForecastWelkinMode =
    obj.welkinMode === 'days' || obj.welkinMode === 'always' || obj.welkinMode === 'none'
      ? obj.welkinMode
      : DEFAULT_FORECAST_SIMULATOR_CONFIG.welkinMode

  const battlePassMode: ForecastBattlePassMode =
    obj.battlePassMode === 'off' || obj.battlePassMode === 'every-patch' || obj.battlePassMode === 'manual'
      ? obj.battlePassMode
      : DEFAULT_FORECAST_SIMULATOR_CONFIG.battlePassMode

  return {
    patchPreset: validPatchIds.has(obj.patchPreset as ForecastPatchPresetId)
      ? (obj.patchPreset as ForecastPatchPresetId)
      : DEFAULT_FORECAST_SIMULATOR_CONFIG.patchPreset,
    abyssTier: validAbyssIds.has(obj.abyssTier as ForecastAbyssTierId)
      ? (obj.abyssTier as ForecastAbyssTierId)
      : DEFAULT_FORECAST_SIMULATOR_CONFIG.abyssTier,
    theaterTier: validTheaterIds.has(obj.theaterTier as ForecastTheaterTierId)
      ? (obj.theaterTier as ForecastTheaterTierId)
      : DEFAULT_FORECAST_SIMULATOR_CONFIG.theaterTier,
    onslaughtTier: validOnslaughtIds.has(obj.onslaughtTier as ForecastOnslaughtTierId)
      ? (obj.onslaughtTier as ForecastOnslaughtTierId)
      : DEFAULT_FORECAST_SIMULATOR_CONFIG.onslaughtTier,
    includeStardustShop:
      typeof obj.includeStardustShop === 'boolean'
        ? obj.includeStardustShop
        : DEFAULT_FORECAST_SIMULATOR_CONFIG.includeStardustShop,
    welkinMode,
    welkinDays:
      typeof obj.welkinDays === 'number' && Number.isFinite(obj.welkinDays)
        ? Math.max(0, Math.min(1825, Math.trunc(obj.welkinDays)))
        : DEFAULT_FORECAST_SIMULATOR_CONFIG.welkinDays,
    includeWelkinGenesis:
      typeof obj.includeWelkinGenesis === 'boolean'
        ? obj.includeWelkinGenesis
        : DEFAULT_FORECAST_SIMULATOR_CONFIG.includeWelkinGenesis,
    battlePassMode,
    battlePassCount:
      typeof obj.battlePassCount === 'number' && Number.isFinite(obj.battlePassCount)
        ? Math.max(0, Math.min(50, Math.trunc(obj.battlePassCount)))
        : DEFAULT_FORECAST_SIMULATOR_CONFIG.battlePassCount,
  }
}

export function calculateProjectedGoalOutcome(
  projectedWishes: number,
  target: ForecastGoalTargetInput,
) {
  const safeWishes = Math.max(0, Math.floor(Number.isFinite(projectedWishes) ? projectedWishes : 0))
  const characterProfile =
    target.characterWin50Percent !== undefined ? { win50Percent: target.characterWin50Percent } : undefined
  const weaponProfile =
    target.weaponWin50Percent !== undefined ? { win50Percent: target.weaponWin50Percent } : undefined

  const goal = calculateGoalProjection({
    availableWishes: safeWishes,
    character: {
      characterPity: target.characterPity,
      characterGuaranteed: target.characterGuaranteed,
      capturingRadianceCounter: target.capturingRadianceCounter,
      targetCharacterCopies: target.targetCharacterCopies,
      characterProfile,
    },
    weapon: {
      weaponPity: target.weaponPity,
      fatePoints: target.fatePoints,
      targetCopies: target.targetWeaponCopies,
      weaponProfile,
    },
  })

  const character = calculateGachaProjection({
    directWishes: safeWishes,
    characterPity: target.characterPity,
    characterGuaranteed: target.characterGuaranteed,
    capturingRadianceCounter: target.capturingRadianceCounter,
    targetCharacterCopies: target.targetCharacterCopies,
    characterProfile,
  })

  const weapon = calculateWeaponGuaranteedCost({
    availableWishes: safeWishes,
    weaponPity: target.weaponPity,
    fatePoints: target.fatePoints,
    targetCopies: target.targetWeaponCopies,
    weaponProfile,
  })

  return {
    availableWishes: safeWishes,
    goal,
    character,
    weapon,
  }
}
