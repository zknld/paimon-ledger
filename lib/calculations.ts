export type GachaProjectionInput = {
  primogems?: number
  directWishes?: number
  characterPity?: number
  characterGuaranteed?: boolean
  capturingRadianceCounter?: number
  targetCharacterCopies?: number
  characterProfile?: {
    pityAverage?: number
    win50Percent?: number
  }
}

export type WeaponGachaProfile = {
  pityAverage?: number
  win50Percent?: number
}

export type WeaponProjectionInput = {
  weaponPity: number
  fatePoints: number
  targetCopies: number
  weaponProfile?: WeaponGachaProfile
}

export const CHARACTER_FEATURED_RATE = 0.5
export const CHARACTER_HARD_PITY = 90
export const CHARACTER_SOFT_PITY_START = 74
export const CHARACTER_SOFT_PITY_INCREMENT = 0.06
export const CAPTURING_RADIANCE_MIN = 0
export const CAPTURING_RADIANCE_MAX = 3
export const CAPTURING_RADIANCE_LEVEL_TWO_RATE = 0.10
export const CAPTURING_RADIANCE_LEVEL_TWO_ESTIMATE_MIN = 0.10
export const CAPTURING_RADIANCE_LEVEL_TWO_ESTIMATE_MAX = 0.35
export const WEAPON_TARGET_RATE = 0.375
export const WEAPON_BASE_RATE = 0.007
export const WEAPON_HARD_PITY = 80
export const WEAPON_SOFT_PITY_START = 63

type CharacterSnapshot = { constellations: number; currentConstellations?: number | null }

export function getCharacterCopiesRequired(targetConstellations: number, currentConstellations: number | null = null) {
  const target = Math.max(0, Math.min(6, Math.trunc(targetConstellations)))
  if (currentConstellations === null) return target + 1
  const current = Math.max(0, Math.min(6, Math.trunc(currentConstellations)))
  return Math.max(0, target - current)
}

function getCharacterFiveStarProbabilityWithSoftPityStart(pullsSinceFiveStar: number, softPityStart: number, softPityIncrement: number, hardPity = CHARACTER_HARD_PITY, baseRate = 0.006) {
  const nextPull = Math.max(1, Math.trunc(pullsSinceFiveStar) + 1)
  if (nextPull <= softPityStart - 1) return baseRate
  if (nextPull >= hardPity) return 1
  return Math.min(1, baseRate + softPityIncrement * (nextPull - (softPityStart - 1)))
}

export function getCharacterFiveStarProbability(pullsSinceFiveStar: number, softPityIncrement = CHARACTER_SOFT_PITY_INCREMENT) {
  return getCharacterFiveStarProbabilityWithSoftPityStart(pullsSinceFiveStar, CHARACTER_SOFT_PITY_START, softPityIncrement)
}

function getCharacterFiveStarPullDistribution(pity: number, softPityStart = CHARACTER_SOFT_PITY_START) {
  const boundedPity = Math.max(0, Math.min(CHARACTER_HARD_PITY - 1, Math.trunc(pity)))
  const remainingPulls = CHARACTER_HARD_PITY - boundedPity
  const distribution = Array.from({ length: remainingPulls + 1 }, () => 0)
  let survival = 1

  for (let pulls = 1; pulls <= remainingPulls; pulls += 1) {
    const priorPity = boundedPity + pulls - 1
    const probability = getCharacterFiveStarProbabilityWithSoftPityStart(priorPity, softPityStart, CHARACTER_SOFT_PITY_INCREMENT)
    distribution[pulls] = survival * probability
    survival *= 1 - probability
  }

  return distribution
}

function getWeaponFiveStarPullDistribution(pity: number, softPityStart = WEAPON_SOFT_PITY_START) {
  const boundedPity = Math.max(0, Math.min(WEAPON_HARD_PITY - 1, Math.trunc(pity)))
  const remainingPulls = WEAPON_HARD_PITY - boundedPity
  const distribution = Array.from({ length: remainingPulls + 1 }, () => 0)
  let survival = 1

  for (let pulls = 1; pulls <= remainingPulls; pulls += 1) {
    const priorPity = boundedPity + pulls - 1
    const probability = getCharacterFiveStarProbabilityWithSoftPityStart(priorPity, softPityStart, WEAPON_BASE_RATE * 10, WEAPON_HARD_PITY, WEAPON_BASE_RATE)
    distribution[pulls] = survival * probability
    survival *= 1 - probability
  }

  return distribution
}

function convolve(left: number[], right: number[]) {
  const result = Array.from({ length: left.length + right.length - 1 }, () => 0)
  for (let leftIndex = 0; leftIndex < left.length; leftIndex += 1) {
    if (left[leftIndex] === 0) continue
    for (let rightIndex = 0; rightIndex < right.length; rightIndex += 1) {
      result[leftIndex + rightIndex] += left[leftIndex] * right[rightIndex]
    }
  }
  return result
}

function addScaled(target: number[], source: number[], scale: number) {
  for (let index = 0; index < source.length; index += 1) {
    target[index] = (target[index] ?? 0) + source[index] * scale
  }
}

function getPromotionalCopyDistribution(pity: number, guaranteed: boolean, featuredRate = CHARACTER_FEATURED_RATE, softPityStart = CHARACTER_SOFT_PITY_START) {
  const firstFiveStar = getCharacterFiveStarPullDistribution(pity, softPityStart)
  if (guaranteed) return firstFiveStar

  const afterLosing = convolve(firstFiveStar, getCharacterFiveStarPullDistribution(0, softPityStart))
  const distribution = Array.from({ length: afterLosing.length }, () => 0)
  addScaled(distribution, firstFiveStar, featuredRate)
  addScaled(distribution, afterLosing, 1 - featuredRate)
  return distribution
}

export function getCapturingRadianceProbability(counter: number) {
  const normalizedCounter = Math.max(1, Math.min(CAPTURING_RADIANCE_MAX, Math.trunc(counter)))
  if (normalizedCounter >= CAPTURING_RADIANCE_MAX) return 1
  if (normalizedCounter === 2) return CAPTURING_RADIANCE_LEVEL_TWO_RATE
  return 0
}

export function getCapturingRadianceEstimateLabel(counter: number) {
  const normalizedCounter = Math.max(1, Math.min(CAPTURING_RADIANCE_MAX, Math.trunc(counter)))
  if (normalizedCounter === 2) {
    return `Estimated ${getCapturingRadiancePercentageLabel(normalizedCounter)} (unofficial); model uses ${formatCapturingRadiancePercent(CAPTURING_RADIANCE_LEVEL_TWO_RATE)} by default`
  }
  return getCapturingRadiancePercentageLabel(normalizedCounter)
}

export function getCapturingRadiancePercentageLabel(counter: number) {
  const normalizedCounter = Math.max(1, Math.min(CAPTURING_RADIANCE_MAX, Math.trunc(counter)))
  if (normalizedCounter === 2) {
    return `${formatCapturingRadiancePercent(CAPTURING_RADIANCE_LEVEL_TWO_ESTIMATE_MIN)}-${formatCapturingRadiancePercent(CAPTURING_RADIANCE_LEVEL_TWO_ESTIMATE_MAX)}`
  }
  return formatCapturingRadiancePercent(getCapturingRadianceProbability(normalizedCounter))
}

function formatCapturingRadiancePercent(probability: number) {
  return new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 0 }).format(probability)
}

function getCapturingRadianceRate(counter: number | null) {
  return counter === null ? 0 : getCapturingRadianceProbability(counter)
}

function getCharacterTargetDistribution(pity: number, guaranteed: boolean, counter: number | null, featuredRate: number, copies: number, softPityStart: number) {
  if (counter === null) {
    let distribution = [1]
    for (let copy = 1; copy <= copies; copy += 1) {
      distribution = convolve(distribution, getPromotionalCopyDistribution(copy === 1 ? pity : 0, copy === 1 ? guaranteed : false, featuredRate, softPityStart))
    }
    return distribution
  }

  let paths = new Map<number, number[]>([[counter, [1]]])
  for (let copy = 1; copy <= copies; copy += 1) {
    const nextPaths = new Map<number, number[]>()
    for (const [state, pathDistribution] of paths) {
      const currentPity = copy === 1 ? pity : 0
      const firstFiveStar = getCharacterFiveStarPullDistribution(currentPity, softPityStart)
      const addPath = (nextState: number, distribution: number[], scale: number) => {
        const scaled = distribution.map((probability) => probability * scale)
        const path = convolve(pathDistribution, scaled)
        const existing = nextPaths.get(nextState)
        if (!existing) {
          nextPaths.set(nextState, path)
          return
        }
        const combined = Array.from({ length: Math.max(existing.length, path.length) }, () => 0)
        addScaled(combined, existing, 1)
        addScaled(combined, path, 1)
        nextPaths.set(nextState, combined)
      }

      if (copy === 1 && guaranteed) {
        addPath(state, firstFiveStar, 1)
        continue
      }

      const radianceRate = getCapturingRadianceRate(state)
      addPath(CAPTURING_RADIANCE_MIN + 1, firstFiveStar, featuredRate)
      addPath(1, firstFiveStar, (1 - featuredRate) * radianceRate)
      addPath(Math.min(CAPTURING_RADIANCE_MAX, state + 1), convolve(firstFiveStar, getCharacterFiveStarPullDistribution(0, softPityStart)), (1 - featuredRate) * (1 - radianceRate))
    }
    paths = nextPaths
  }

  const distribution = [0]
  for (const pathDistribution of paths.values()) addScaled(distribution, pathDistribution, 1)
  return distribution
}

function getCharacterProjectionSettings(input: GachaProjectionInput) {
  return {
    characterPity: Math.min(CHARACTER_HARD_PITY - 1, Math.max(0, Math.trunc(input.characterPity ?? 0))),
    characterCopies: Math.max(0, input.targetCharacterCopies ?? 1),
    isCharacterGuaranteed: Boolean(input.characterGuaranteed),
    capturingRadianceCounter: Math.max(1, Math.min(CAPTURING_RADIANCE_MAX, Math.trunc(input.capturingRadianceCounter ?? 1))),
    featuredRate: input.characterProfile?.win50Percent === undefined
      ? CHARACTER_FEATURED_RATE
      : Math.max(0, Math.min(100, input.characterProfile.win50Percent)) / 100,
    softPityStart: getSoftPityStartForAverage(input.characterProfile?.pityAverage),
  }
}

function getWeaponProjectionSettings(input: WeaponProjectionInput) {
  return {
    pity: Math.max(0, Math.min(WEAPON_HARD_PITY - 1, Math.trunc(input.weaponPity))),
    fatePoints: input.fatePoints >= 1 ? 1 : 0,
    targetCopies: Math.max(0, Math.trunc(input.targetCopies)),
    targetRate: input.weaponProfile?.win50Percent === undefined
      ? WEAPON_TARGET_RATE
      : Math.max(0, Math.min(100, input.weaponProfile.win50Percent)) / 100,
    softPityStart: getWeaponSoftPityStartForAverage(input.weaponProfile?.pityAverage),
  }
}

function getCharacterWorstCaseWishes(settings: ReturnType<typeof getCharacterProjectionSettings>, copies = settings.characterCopies) {
  if (copies === 0) return 0
  const firstCopyWorstCase = settings.isCharacterGuaranteed || settings.capturingRadianceCounter === CAPTURING_RADIANCE_MAX
    ? CHARACTER_HARD_PITY - settings.characterPity
    : 2 * CHARACTER_HARD_PITY - settings.characterPity
  let remainingCopies = copies - 1
  let worstCaseWishes = firstCopyWorstCase

  if (settings.isCharacterGuaranteed && settings.capturingRadianceCounter === CAPTURING_RADIANCE_MAX && remainingCopies > 0) {
    worstCaseWishes += CHARACTER_HARD_PITY
    remainingCopies -= 1
  }

  return worstCaseWishes + remainingCopies * 2 * CHARACTER_HARD_PITY
}

function getSoftPityStartForAverage(targetAverage: number | undefined) {
  if (targetAverage === undefined || !Number.isFinite(targetAverage) || targetAverage <= 0) return CHARACTER_SOFT_PITY_START

  const boundedTarget = Math.max(1, Math.min(CHARACTER_HARD_PITY, targetAverage))
  const minimumStart = 1
  const maximumStart = CHARACTER_HARD_PITY
  const minimumAverage = expectedPulls(getCharacterFiveStarPullDistribution(0, minimumStart))
  const maximumAverage = expectedPulls(getCharacterFiveStarPullDistribution(0, maximumStart))
  if (boundedTarget >= maximumAverage) return maximumStart
  if (boundedTarget <= minimumAverage) return minimumStart

  let low = minimumStart
  let high = maximumStart
  for (let iteration = 0; iteration < 40; iteration += 1) {
    const midpoint = (low + high) / 2
    const average = expectedPulls(getCharacterFiveStarPullDistribution(0, midpoint))
    if (average < boundedTarget) low = midpoint
    else high = midpoint
  }
  return (low + high) / 2
}

function getWeaponSoftPityStartForAverage(targetAverage: number | undefined) {
  if (targetAverage === undefined || !Number.isFinite(targetAverage) || targetAverage <= 0) return WEAPON_SOFT_PITY_START

  const boundedTarget = Math.max(1, Math.min(WEAPON_HARD_PITY, targetAverage))
  const minimumStart = 1
  const maximumStart = WEAPON_HARD_PITY
  const minimumAverage = expectedPulls(getWeaponFiveStarPullDistribution(0, minimumStart))
  const maximumAverage = expectedPulls(getWeaponFiveStarPullDistribution(0, maximumStart))
  if (boundedTarget >= maximumAverage) return maximumStart
  if (boundedTarget <= minimumAverage) return minimumStart

  let low = minimumStart
  let high = maximumStart
  for (let iteration = 0; iteration < 40; iteration += 1) {
    const midpoint = (low + high) / 2
    const average = expectedPulls(getWeaponFiveStarPullDistribution(0, midpoint))
    if (average < boundedTarget) low = midpoint
    else high = midpoint
  }
  return (low + high) / 2
}

function expectedPulls(distribution: number[]) {
  return distribution.reduce((total, probability, pulls) => total + probability * pulls, 0)
}

function probabilityWithin(distribution: number[], budget: number) {
  if (budget >= distribution.length - 1) return 1
  const lastIncludedPull = Math.min(distribution.length - 1, Math.floor(budget))
  let probability = 0
  for (let pulls = 0; pulls <= lastIncludedPull; pulls += 1) probability += distribution[pulls]
  return Math.min(1, probability)
}

function percentile(distribution: number[], quantile: number) {
  let cumulative = 0
  for (let pulls = 0; pulls < distribution.length; pulls += 1) {
    cumulative += distribution[pulls]
    if (cumulative >= quantile) return pulls
  }
  return distribution.length - 1
}

export function calculateCharacterWishEstimate(targetConstellations: number, currentConstellations: number | null = null) {
  const copies = getCharacterCopiesRequired(targetConstellations, currentConstellations)
  const typicalCopy = getPromotionalCopyDistribution(0, false)
  return Math.ceil(expectedPulls(typicalCopy) * copies)
}

export function calculateAverageDailyWishChange(logs: Array<{ date: string; primogems: number; directWishes: number }>) {
  if (logs.length < 2) return null

  const chronologicalLogs = [...logs].sort((left, right) => left.date.localeCompare(right.date))
  const first = chronologicalLogs[0]
  const latest = chronologicalLogs[chronologicalLogs.length - 1]
  const elapsedDays = (Date.parse(`${latest.date}T00:00:00Z`) - Date.parse(`${first.date}T00:00:00Z`)) / 86_400_000
  if (!Number.isFinite(elapsedDays) || elapsedDays <= 0) return null

  const wishChange = (latest.primogems - first.primogems) / 160 + latest.directWishes - first.directWishes
  return Math.round((wishChange / elapsedDays) * 100) / 100
}

export function calculateAverageDailyPrimogemChange(logs: Array<{ date: string; primogems: number }>) {
  if (logs.length < 3) return null

  const chronologicalLogs = [...logs].sort((left, right) => left.date.localeCompare(right.date))
  const first = chronologicalLogs[1]
  const latest = chronologicalLogs[chronologicalLogs.length - 1]
  const elapsedDays = (Date.parse(`${latest.date}T00:00:00Z`) - Date.parse(`${first.date}T00:00:00Z`)) / 86_400_000
  if (!Number.isFinite(elapsedDays) || elapsedDays <= 0) return null

  return Math.round(((latest.primogems - first.primogems) / elapsedDays) * 100) / 100
}

export function calculateCharactersWishEstimate(characters: CharacterSnapshot[]) {
  return characters.reduce((total, character) => total + getCharacterCopiesRequired(character.constellations, character.currentConstellations), 0)
}

export function calculateGachaProjection(input: GachaProjectionInput = {}) {
  const primogems = Math.max(0, input.primogems ?? 0)
  const directWishes = Math.max(0, input.directWishes ?? 0)
  const availableWishes = Math.floor(primogems / 160) + directWishes
  const settings = getCharacterProjectionSettings(input)
  let targetDistribution = [1]
  let expectedPromotionalCopies = 0

  for (let copies = 1; copies <= settings.characterCopies; copies += 1) {
    targetDistribution = getCharacterTargetDistribution(settings.characterPity, settings.isCharacterGuaranteed, settings.capturingRadianceCounter, settings.featuredRate, copies, settings.softPityStart)
    expectedPromotionalCopies += probabilityWithin(targetDistribution, availableWishes)
  }

  const expectedCharacterWishes = expectedPulls(targetDistribution)
  const characterWorstCaseWishes = getCharacterWorstCaseWishes(settings)
  let guaranteedCharacterCopies = 0
  for (let copies = 1; copies <= settings.characterCopies; copies += 1) {
    if (getCharacterWorstCaseWishes(settings, copies) > availableWishes) break
    guaranteedCharacterCopies = copies
  }
  const characterTargetProbability = settings.characterCopies === 0 ? 1 : probabilityWithin(targetDistribution, availableWishes)

  return {
    primogemWishes: Math.floor(primogems / 160),
    totalWishes: availableWishes,
    expectedCharacterWishes,
    characterP80Wishes: percentile(targetDistribution, 0.8),
    characterTargetProbability,
    expectedPromotionalCopies,
    characterWorstCaseWishes,
    guaranteedCharacterCopies,
    characterPity: settings.characterPity,
    characterPromoGuaranteed: settings.isCharacterGuaranteed || settings.capturingRadianceCounter === CAPTURING_RADIANCE_MAX,
    targetCharacterCopies: settings.characterCopies,
    nextCharacterFiveStar: Math.max(0, CHARACTER_HARD_PITY - settings.characterPity),
    missingWorstCase: Math.max(0, characterWorstCaseWishes - availableWishes),
  }
}

export function calculateWeaponGuaranteedCost(input: WeaponProjectionInput & { availableWishes: number }) {
  const settings = getWeaponProjectionSettings(input)
  const availableWishes = Math.max(0, Math.trunc(input.availableWishes))
  const firstCopyWorstCase = settings.fatePoints === 1 ? WEAPON_HARD_PITY - settings.pity : 2 * WEAPON_HARD_PITY - settings.pity
  const worstCaseWishes = settings.targetCopies === 0 ? 0 : firstCopyWorstCase + (settings.targetCopies - 1) * 2 * WEAPON_HARD_PITY
  const firstCopyDistribution = getWeaponTargetDistribution(settings.pity, settings.fatePoints === 1, settings.targetRate, settings.softPityStart)
  const laterCopyDistribution = getWeaponTargetDistribution(0, false, settings.targetRate, settings.softPityStart)
  let targetDistribution = [1]

  for (let copies = 1; copies <= settings.targetCopies; copies += 1) {
    targetDistribution = convolve(targetDistribution, copies === 1 ? firstCopyDistribution : laterCopyDistribution)
  }

  const guaranteedCopies = settings.targetCopies === 0 || availableWishes < firstCopyWorstCase
    ? 0
    : Math.min(settings.targetCopies, 1 + Math.floor((availableWishes - firstCopyWorstCase) / 160))

  return {
    worstCaseWishes,
    expectedWishes: expectedPulls(targetDistribution),
    targetProbability: settings.targetCopies === 0 ? 1 : probabilityWithin(targetDistribution, availableWishes),
    guaranteedCopies,
    missingWorstCase: Math.max(0, worstCaseWishes - availableWishes),
  }
}

export function calculateGoalProjection(input: {
  availableWishes: number
  character: GachaProjectionInput
  weapon: WeaponProjectionInput
}) {
  const availableWishes = Math.max(0, Math.trunc(input.availableWishes))
  const characterSettings = getCharacterProjectionSettings(input.character)
  const characterDistribution = characterSettings.characterCopies === 0
    ? [1]
    : getCharacterTargetDistribution(
        characterSettings.characterPity,
        characterSettings.isCharacterGuaranteed,
        characterSettings.capturingRadianceCounter,
        characterSettings.featuredRate,
        characterSettings.characterCopies,
        characterSettings.softPityStart,
      )
  const weaponSettings = getWeaponProjectionSettings(input.weapon)
  let weaponDistribution = [1]

  for (let copy = 1; copy <= weaponSettings.targetCopies; copy += 1) {
    const copyDistribution = getWeaponTargetDistribution(copy === 1 ? weaponSettings.pity : 0, copy === 1 && weaponSettings.fatePoints === 1, weaponSettings.targetRate, weaponSettings.softPityStart)
    weaponDistribution = convolve(weaponDistribution, copyDistribution)
  }

  const combinedDistribution = convolve(characterDistribution, weaponDistribution)
  const firstWeaponWorstCase = weaponSettings.fatePoints === 1 ? WEAPON_HARD_PITY - weaponSettings.pity : 2 * WEAPON_HARD_PITY - weaponSettings.pity
  const weaponWorstCaseWishes = weaponSettings.targetCopies === 0
    ? 0
    : firstWeaponWorstCase + (weaponSettings.targetCopies - 1) * 2 * WEAPON_HARD_PITY
  const worstCaseWishes = getCharacterWorstCaseWishes(characterSettings) + weaponWorstCaseWishes

  return {
    totalWishes: availableWishes,
    expectedWishes: expectedPulls(combinedDistribution),
    p80Wishes: percentile(combinedDistribution, 0.8),
    targetProbability: probabilityWithin(combinedDistribution, availableWishes),
    worstCaseWishes,
    missingWorstCase: Math.max(0, worstCaseWishes - availableWishes),
  }
}

function getWeaponTargetDistribution(pity: number, guaranteed: boolean, targetRate = WEAPON_TARGET_RATE, softPityStart = WEAPON_SOFT_PITY_START) {
  const firstFiveStar = getWeaponFiveStarPullDistribution(pity, softPityStart)
  if (guaranteed) return firstFiveStar

  const afterLosing = convolve(firstFiveStar, getWeaponFiveStarPullDistribution(0, softPityStart))
  const distribution = Array.from({ length: afterLosing.length }, () => 0)
  addScaled(distribution, firstFiveStar, targetRate)
  addScaled(distribution, afterLosing, 1 - targetRate)
  return distribution
}
export function calculateLightraceProjection(input: { pity: number; fatePoints: number; targetCopies: number; availableWishes: number }) {
  const pity = Math.max(0, Math.min(CHARACTER_HARD_PITY - 1, Math.trunc(input.pity)))
  const fatePoints = input.fatePoints >= 1 ? 1 : 0
  const targetCopies = Math.max(0, Math.trunc(input.targetCopies))
  const availableWishes = Math.max(0, Math.trunc(input.availableWishes))
  const firstCopyDistribution = getPromotionalCopyDistribution(pity, fatePoints === 1, 0.5)
  const laterCopyDistribution = getPromotionalCopyDistribution(0, false, 0.5)
  let targetDistribution = [1]
  let expectedCopies = 0

  for (let copies = 1; copies <= targetCopies; copies += 1) {
    targetDistribution = convolve(targetDistribution, copies === 1 ? firstCopyDistribution : laterCopyDistribution)
    expectedCopies += probabilityWithin(targetDistribution, availableWishes)
  }

  const firstCopyWorstCase = fatePoints === 1 ? CHARACTER_HARD_PITY - pity : 2 * CHARACTER_HARD_PITY - pity
  const worstCaseWishes = targetCopies === 0 ? 0 : firstCopyWorstCase + (targetCopies - 1) * 2 * CHARACTER_HARD_PITY

  return {
    expectedWishes: expectedPulls(targetDistribution),
    p80Wishes: percentile(targetDistribution, 0.8),
    targetProbability: targetCopies === 0 ? 1 : probabilityWithin(targetDistribution, availableWishes),
    expectedCopies,
    worstCaseWishes,
    guaranteedCopies: targetCopies === 0 || availableWishes < firstCopyWorstCase
      ? 0
      : Math.min(targetCopies, 1 + Math.floor((availableWishes - firstCopyWorstCase) / (2 * CHARACTER_HARD_PITY))),
  }
}

export type BalanceChangeSummary = {
  kind: 'gain' | 'spend' | 'mixed' | 'none'
  deltaPrimogems: number
  deltaWishes: number
}

export function summarizeBalanceChange(
  current: { primos: number; wishes: number },
  previous: { primos: number; wishes: number } | null | undefined,
): BalanceChangeSummary {
  const deltaPrimogems = current.primos - (previous?.primos ?? 0)
  const deltaWishes = current.wishes - (previous?.wishes ?? 0)
  const hasGain = deltaPrimogems > 0 || deltaWishes > 0
  const hasLoss = deltaPrimogems < 0 || deltaWishes < 0

  return {
    kind: hasGain && hasLoss ? 'mixed' : hasGain ? 'gain' : hasLoss ? 'spend' : 'none',
    deltaPrimogems,
    deltaWishes,
  }
}

export function calculateMetrics(input: { primogems: number; directWishes: number; pity: number; targetWishes: number; guaranteed: boolean; targetCharacterCopies?: number }) {
  const projection = calculateGachaProjection({
    primogems: input.primogems,
    directWishes: input.directWishes,
    characterPity: input.pity,
    characterGuaranteed: input.guaranteed,
    targetCharacterCopies: Math.max(1, input.targetCharacterCopies ?? 1),
  })
  return {
    primogemWishes: projection.primogemWishes,
    totalWishes: projection.totalWishes,
    effectiveCapacity: projection.totalWishes + input.pity,
    missingWishes: Math.max(0, input.targetWishes - projection.totalWishes),
    progressPercent: input.targetWishes > 0 ? Math.min(100, (projection.totalWishes / input.targetWishes) * 100) : 0,
    strictPromos: projection.guaranteedCharacterCopies,
    averagePromos: projection.expectedPromotionalCopies,
  }
}
