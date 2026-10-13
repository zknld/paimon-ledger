export type GachaProjectionInput = {
  primogems?: number
  directWishes?: number
  characterPity?: number
  characterGuaranteed?: boolean
  capturingRadianceGuaranteed?: boolean
  targetCharacterCopies?: number
  characterProfile?: {
    pityAverage?: number
    win50Percent?: number
  }
}

export const CHARACTER_FEATURED_RATE = 0.55
export const CHARACTER_HARD_PITY = 90
export const CHARACTER_SOFT_PITY_START = 74
export const CHARACTER_SOFT_PITY_INCREMENT = 0.06

type CharacterSnapshot = { constellations: number; currentConstellations?: number | null }

export function getCharacterCopiesRequired(targetConstellations: number, currentConstellations: number | null = null) {
  const target = Math.max(0, Math.min(6, Math.trunc(targetConstellations)))
  if (currentConstellations === null) return target + 1
  const current = Math.max(0, Math.min(6, Math.trunc(currentConstellations)))
  return Math.max(0, target - current)
}

function getCharacterFiveStarProbabilityWithSoftPityStart(pullsSinceFiveStar: number, softPityStart: number, softPityIncrement: number) {
  const nextPull = Math.max(1, Math.trunc(pullsSinceFiveStar) + 1)
  if (nextPull <= softPityStart - 1) return 0.006
  if (nextPull >= CHARACTER_HARD_PITY) return 1
  return Math.min(1, 0.006 + softPityIncrement * (nextPull - (softPityStart - 1)))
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
  const characterPity = Math.min(CHARACTER_HARD_PITY - 1, Math.max(0, Math.trunc(input.characterPity ?? 0)))
  const availableWishes = Math.floor(primogems / 160) + directWishes
  const characterCopies = Math.max(0, input.targetCharacterCopies ?? 1)
  const isCharacterGuaranteed = Boolean(input.characterGuaranteed || input.capturingRadianceGuaranteed)
  const personalFeaturedRate = input.characterProfile?.win50Percent === undefined
    ? CHARACTER_FEATURED_RATE
    : Math.max(0, Math.min(100, input.characterProfile.win50Percent)) / 100
  const softPityStart = getSoftPityStartForAverage(input.characterProfile?.pityAverage)
  const firstCopyDistribution = getPromotionalCopyDistribution(characterPity, isCharacterGuaranteed, personalFeaturedRate, softPityStart)
  const laterCopyDistribution = getPromotionalCopyDistribution(0, false, personalFeaturedRate, softPityStart)
  let targetDistribution = [1]
  let expectedPromotionalCopies = 0

  for (let copies = 1; copies <= characterCopies; copies += 1) {
    targetDistribution = convolve(targetDistribution, copies === 1 ? firstCopyDistribution : laterCopyDistribution)
    expectedPromotionalCopies += probabilityWithin(targetDistribution, availableWishes)
  }

  const expectedCharacterWishes = expectedPulls(targetDistribution)
  const firstCopyWorstCase = isCharacterGuaranteed
    ? CHARACTER_HARD_PITY - characterPity
    : 2 * CHARACTER_HARD_PITY - characterPity
  const characterWorstCaseWishes = characterCopies === 0
    ? 0
    : firstCopyWorstCase + (characterCopies - 1) * 2 * CHARACTER_HARD_PITY
  const guaranteedCharacterCopies = characterCopies === 0 || availableWishes < firstCopyWorstCase
    ? 0
    : Math.min(characterCopies, 1 + Math.floor((availableWishes - firstCopyWorstCase) / (2 * CHARACTER_HARD_PITY)))
  const characterTargetProbability = characterCopies === 0 ? 1 : probabilityWithin(targetDistribution, availableWishes)

  return {
    primogemWishes: Math.floor(primogems / 160),
    totalWishes: availableWishes,
    expectedCharacterWishes,
    characterP80Wishes: percentile(targetDistribution, 0.8),
    characterTargetProbability,
    expectedPromotionalCopies,
    characterWorstCaseWishes,
    guaranteedCharacterCopies,
    characterPity,
    characterPromoGuaranteed: isCharacterGuaranteed,
    targetCharacterCopies: characterCopies,
    nextCharacterFiveStar: Math.max(0, CHARACTER_HARD_PITY - characterPity),
  }
}

export function calculateWeaponGuaranteedCost(input: { weaponPity: number; fatePoints: number; targetCopies: number; availableWishes: number }) {
  const pity = Math.max(0, Math.min(79, Math.trunc(input.weaponPity)))
  const fatePoints = input.fatePoints >= 1 ? 1 : 0
  const targetCopies = Math.max(0, Math.trunc(input.targetCopies))
  const availableWishes = Math.max(0, Math.trunc(input.availableWishes))
  const firstCopyWorstCase = fatePoints === 1 ? 80 - pity : 160 - pity
  const worstCaseWishes = targetCopies === 0 ? 0 : firstCopyWorstCase + (targetCopies - 1) * 160
  const guaranteedCopies = targetCopies === 0 || availableWishes < firstCopyWorstCase
    ? 0
    : Math.min(targetCopies, 1 + Math.floor((availableWishes - firstCopyWorstCase) / 160))

  return {
    worstCaseWishes,
    guaranteedCopies,
    missingWorstCase: Math.max(0, worstCaseWishes - availableWishes),
  }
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
    progressPercent: Math.min(100, (projection.totalWishes / input.targetWishes) * 100),
    strictPromos: projection.guaranteedCharacterCopies,
    averagePromos: projection.expectedPromotionalCopies,
  }
}
