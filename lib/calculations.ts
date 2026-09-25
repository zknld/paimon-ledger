export type GachaProjectionInput = {
  primogems?: number
  directWishes?: number
  characterPity?: number
  characterGuaranteed?: boolean
  radiancePoints?: number
  weaponPity?: number
  weaponGuaranteed?: boolean
  fatePoints?: number
  targetCharacterCopies?: number
  targetWeaponCopies?: number
}

export const AVERAGE_CHARACTER_WISHES = 100
const BEST_CASE_CHARACTER_WISHES = 80

function estimatePromotionalCharacters(availableWishes: number, pity: number, firstCopyCost: number, followingCopyCost: number, targetCopies: number) {
  let remainingWishes = availableWishes
  let copies = 0

  while (copies < targetCopies) {
    const copyCost = copies === 0 ? Math.max(1, firstCopyCost - pity) : followingCopyCost
    if (remainingWishes < copyCost) break
    remainingWishes -= copyCost
    copies += 1
  }

  return copies
}

export function calculateCharacterWishEstimate(constellations: number) {
  return AVERAGE_CHARACTER_WISHES * (Math.max(0, Math.min(6, constellations)) + 1)
}

export function calculateCharactersWishEstimate(characters: Array<{ constellations: number }>) {
  return characters.reduce((total, character) => total + calculateCharacterWishEstimate(character.constellations), 0)
}

export function calculateGachaProjection(input: GachaProjectionInput = {}) {
  const primogems = Math.max(0, input.primogems ?? 0)
  const directWishes = Math.max(0, input.directWishes ?? 0)
  const characterPity = Math.min(89, Math.max(0, input.characterPity ?? 0))
  const weaponPity = Math.min(79, Math.max(0, input.weaponPity ?? 0))
  const availableWishes = Math.floor(primogems / 160) + directWishes
  const characterCopies = Math.max(0, input.targetCharacterCopies ?? 1)
  const weaponCopies = Math.max(0, input.targetWeaponCopies ?? 0)
  const characterPromoGuaranteed = input.characterGuaranteed || (input.radiancePoints ?? 0) >= 3
  const firstCharacterCost = characterPromoGuaranteed ? 90 - characterPity : 180 - characterPity
  const remainingCharacterWorstCase = characterCopies === 0 ? 0 : firstCharacterCost + Math.max(0, characterCopies - 1) * 180
  const characterWorstCase = characterCopies * 180
  const weaponPromoGuaranteed = input.weaponGuaranteed || (input.fatePoints ?? 0) >= 1
  const weaponWorstCase = weaponCopies === 0 ? 0 : (weaponPromoGuaranteed ? 80 - weaponPity : 160 - weaponPity) + Math.max(0, weaponCopies - 1) * 80
  const characterBestCase = characterCopies
  const characterAverageLow = characterCopies * 94
  const characterAverageHigh = characterCopies * 105
  const characterAverage = characterCopies * AVERAGE_CHARACTER_WISHES
  const worstFirstCharacterCost = characterPromoGuaranteed ? 90 : 180
  const bestPromotionalCharacters = estimatePromotionalCharacters(availableWishes, characterPity, BEST_CASE_CHARACTER_WISHES, BEST_CASE_CHARACTER_WISHES, characterCopies)
  const averagePromotionalCharacters = estimatePromotionalCharacters(availableWishes, characterPity, AVERAGE_CHARACTER_WISHES, AVERAGE_CHARACTER_WISHES, characterCopies)
  const worstPromotionalCharacters = estimatePromotionalCharacters(availableWishes, characterPity, worstFirstCharacterCost, 180, characterCopies)
  const worstCaseWishes = remainingCharacterWorstCase + weaponWorstCase
  const expectedWishes = characterAverage + weaponCopies * 55
  const radianceWarning = (input.radiancePoints ?? 1) === 2
    ? 'If you lose your next 50/50, Capturing Radiance will guarantee your next unguaranteed 50/50.'
    : undefined

  return {
    primogemWishes: Math.floor(primogems / 160),
    totalWishes: availableWishes,
    characterWorstCase,
    remainingCharacterWorstCase,
    characterBestCase,
    characterAverage,
    characterAverageLow,
    characterAverageHigh,
    bestPromotionalCharacters,
    averagePromotionalCharacters,
    worstPromotionalCharacters,
    characterPity,
    characterPromoGuaranteed,
    targetCharacterCopies: characterCopies,
    guaranteedCharacterCopies: worstPromotionalCharacters,
    weaponWorstCase,
    worstCaseWishes,
    expectedWishes,
    missingWorstCase: Math.max(0, worstCaseWishes - availableWishes),
    missingExpected: Math.max(0, expectedWishes - availableWishes),
    progressPercent: worstCaseWishes === 0 ? 100 : Math.min(100, (availableWishes / worstCaseWishes) * 100),
    nextCharacterFiveStar: Math.max(0, 90 - characterPity),
    radianceWarning,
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
    averagePromos: Math.floor((projection.totalWishes + input.pity) / AVERAGE_CHARACTER_WISHES),
  }
}
