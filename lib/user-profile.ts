export type UserProfileSource = 'average' | 'paimon-moe' | 'manual'

export type UserStatsConfig = {
  totalFiveStars?: number
  win50Wins?: number
  win50Attempts?: number
  pityAverage?: number
  totalPulls?: number
  win50Pulls?: number
  win50Percent?: number
}

export type UserProfileSettings = {
  profileSource: UserProfileSource
  characterStats: UserStatsConfig
  weaponStats: UserStatsConfig
  lifetime?: {
    pulls?: number
    primogems?: number
  }
}

export function normalizeUserStatsConfig(stats: UserStatsConfig = {}): UserStatsConfig {
  const win50Wins = stats.win50Wins ?? stats.win50Pulls
  const win50Attempts = stats.win50Attempts ?? (
    stats.win50Percent && stats.win50Pulls !== undefined
      ? Math.round((stats.win50Pulls * 100) / stats.win50Percent)
      : undefined
  )

  return {
    totalFiveStars: stats.totalFiveStars ?? stats.totalPulls,
    win50Wins,
    win50Attempts,
    pityAverage: stats.pityAverage,
    win50Percent: stats.win50Percent,
  }
}

export function getWin50Percent(stats: UserStatsConfig) {
  if (stats.win50Percent !== undefined && Number.isFinite(stats.win50Percent)) {
    return Math.max(0, Math.min(100, stats.win50Percent))
  }

  const normalized = normalizeUserStatsConfig(stats)
  if (normalized.win50Wins !== undefined && normalized.win50Attempts !== undefined && normalized.win50Attempts > 0) {
    if (normalized.win50Wins > normalized.win50Attempts) return undefined
    return (normalized.win50Wins / normalized.win50Attempts) * 100
  }
  return undefined
}

export function hasPersonalGachaStats(stats: UserStatsConfig) {
  return (stats.pityAverage !== undefined && Number.isFinite(stats.pityAverage) && stats.pityAverage > 0) ||
    getWin50Percent(stats) !== undefined
}
