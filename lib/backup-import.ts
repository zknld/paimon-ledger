import type Database from 'better-sqlite3'
import type { UserProfileSettings, UserStatsConfig } from './user-profile.ts'
import { isValidIsoDate } from './versions.ts'

export type BackupCharacter = {
  name: string
  constellations: number
  currentConstellations?: number | null
  releaseVersion: string | null
}

export type BackupLog = {
  date: string
  version: string
  primos: number
  wishes: number
  pity: number
  guaranteed: boolean | number
  capturingRadianceGuaranteed?: boolean | number
  capturingRadianceCounter?: number
  weaponPity?: number
  fatePoints?: number
  weaponPathName?: string | null
  lightracePity?: number
  lightraceFatePoints?: number
  lightracePathName?: string | null
}

export type BackupGoal = {
  name: string
  targetWishes: number
  targetCharacterCopies: number
  capturingRadianceCounter?: number
  targetWeaponCopies?: number
  targetWeaponName?: string | null
  targetLightraceCopies?: number
  targetLightraceName?: string | null
  targetVersion: string | null
  status: 'active' | 'archived' | 'completed'
  characters: BackupCharacter[]
  logs?: BackupLog[]
}

export type { UserProfileSettings, UserStatsConfig } from './user-profile.ts'

export type BackupPayload = {
  goals?: BackupGoal[]
  logs?: BackupLog[]
  settings?: UserProfileSettings
}

export class BackupImportError extends Error {
  readonly kind: 'format' | 'invalid' | 'failed'

  constructor(kind: 'format' | 'invalid' | 'failed') {
    super(kind)
    this.kind = kind
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isValidCharacter(value: unknown): value is BackupCharacter {
  if (!isRecord(value)) return false
  return typeof value.name === 'string' && value.name.trim().length > 0 &&
    Number.isInteger(value.constellations) && Number(value.constellations) >= 0 && Number(value.constellations) <= 6 &&
    (value.currentConstellations === undefined || value.currentConstellations === null || (Number.isInteger(value.currentConstellations) && Number(value.currentConstellations) >= 0 && Number(value.currentConstellations) <= 6)) &&
    (value.releaseVersion === null || typeof value.releaseVersion === 'string')
}

function isValidLog(value: unknown): value is BackupLog {
  if (!isRecord(value)) return false
  return typeof value.date === 'string' && isValidIsoDate(value.date) &&
    typeof value.version === 'string' && value.version.trim().length > 0 &&
    Number.isInteger(value.primos) && Number(value.primos) >= 0 &&
    Number.isInteger(value.wishes) && Number(value.wishes) >= 0 &&
    Number.isInteger(value.pity) && Number(value.pity) >= 0 && Number(value.pity) <= 89 &&
    (value.capturingRadianceGuaranteed === undefined || typeof value.capturingRadianceGuaranteed === 'boolean' || value.capturingRadianceGuaranteed === 0 || value.capturingRadianceGuaranteed === 1) &&
    (value.capturingRadianceCounter === undefined || (Number.isInteger(value.capturingRadianceCounter) && Number(value.capturingRadianceCounter) >= 0 && Number(value.capturingRadianceCounter) <= 3)) &&
    (value.weaponPity === undefined || (Number.isInteger(value.weaponPity) && Number(value.weaponPity) >= 0 && Number(value.weaponPity) <= 79)) &&
    (value.fatePoints === undefined || (Number.isInteger(value.fatePoints) && (value.fatePoints === 0 || value.fatePoints === 1))) &&
    (value.weaponPathName === undefined || value.weaponPathName === null || typeof value.weaponPathName === 'string') &&
    (value.lightracePity === undefined || (Number.isInteger(value.lightracePity) && Number(value.lightracePity) >= 0 && Number(value.lightracePity) <= 89)) &&
    (value.lightraceFatePoints === undefined || (Number.isInteger(value.lightraceFatePoints) && (value.lightraceFatePoints === 0 || value.lightraceFatePoints === 1))) &&
    (value.lightracePathName === undefined || value.lightracePathName === null || typeof value.lightracePathName === 'string') &&
    (typeof value.guaranteed === 'boolean' || value.guaranteed === 0 || value.guaranteed === 1)
}

function isValidGoal(value: unknown): value is BackupGoal {
  if (!isRecord(value)) return false
  return typeof value.name === 'string' && value.name.trim().length > 0 &&
    Number.isInteger(value.targetWishes) && Number(value.targetWishes) > 0 &&
    Number.isInteger(value.targetCharacterCopies) && Number(value.targetCharacterCopies) >= 0 &&
    (value.capturingRadianceCounter === undefined || (Number.isInteger(value.capturingRadianceCounter) && Number(value.capturingRadianceCounter) >= 0 && Number(value.capturingRadianceCounter) <= 3)) &&
    (value.targetWeaponCopies === undefined || (Number.isInteger(value.targetWeaponCopies) && Number(value.targetWeaponCopies) >= 0)) &&
    (value.targetWeaponName === undefined || value.targetWeaponName === null || typeof value.targetWeaponName === 'string') &&
    (value.targetLightraceCopies === undefined || (Number.isInteger(value.targetLightraceCopies) && Number(value.targetLightraceCopies) >= 0)) &&
    (value.targetLightraceName === undefined || value.targetLightraceName === null || typeof value.targetLightraceName === 'string') &&
    (value.targetVersion === null || typeof value.targetVersion === 'string') &&
    ['active', 'archived', 'completed'].includes(String(value.status)) &&
    Array.isArray(value.characters) && value.characters.every(isValidCharacter) &&
    (value.logs === undefined || (Array.isArray(value.logs) && value.logs.every(isValidLog)))
}

function isValidUserStatsConfig(value: unknown): value is UserStatsConfig {
  if (!isRecord(value)) return false
  return (value.totalFiveStars === undefined || (Number.isInteger(value.totalFiveStars) && Number(value.totalFiveStars) >= 0)) &&
    (value.win50Wins === undefined || (Number.isInteger(value.win50Wins) && Number(value.win50Wins) >= 0)) &&
    (value.win50Attempts === undefined || (Number.isInteger(value.win50Attempts) && Number(value.win50Attempts) >= 0)) &&
    (value.totalPulls === undefined || (Number.isInteger(value.totalPulls) && Number(value.totalPulls) >= 0)) &&
    (value.win50Pulls === undefined || (Number.isInteger(value.win50Pulls) && Number(value.win50Pulls) >= 0)) &&
    (value.pityAverage === undefined || (typeof value.pityAverage === 'number' && value.pityAverage > 0 && value.pityAverage <= 89)) &&
    (value.win50Percent === undefined || (typeof value.win50Percent === 'number' && value.win50Percent >= 0 && value.win50Percent <= 100))
}

function isValidLifetimeStats(value: unknown): value is NonNullable<UserProfileSettings['lifetime']> {
  if (!isRecord(value)) return false
  return (value.pulls === undefined || (Number.isInteger(value.pulls) && Number(value.pulls) >= 0)) &&
    (value.primogems === undefined || (Number.isInteger(value.primogems) && Number(value.primogems) >= 0))
}

function isValidSettings(value: unknown): value is UserProfileSettings {
  if (!isRecord(value)) return false
  return (value.profileSource === undefined || value.profileSource === 'average' || value.profileSource === 'paimon-moe' || value.profileSource === 'manual') &&
    (value.characterStats === undefined || isValidUserStatsConfig(value.characterStats)) &&
    (value.weaponStats === undefined || isValidUserStatsConfig(value.weaponStats)) &&
    (value.lifetime === undefined || isValidLifetimeStats(value.lifetime))
}

function ensureCapturingRadianceCounter(database: Database.Database) {
  const goalColumns = database.prepare('PRAGMA table_info(goals)').all() as Array<{ name: string }>
  if (!goalColumns.some((column) => column.name === 'capturing_radiance_counter')) {
    database.exec('ALTER TABLE goals ADD COLUMN capturing_radiance_counter INTEGER NOT NULL DEFAULT 1 CHECK (capturing_radiance_counter BETWEEN 0 AND 3)')
  }
  const logColumns = database.prepare('PRAGMA table_info(daily_logs)').all() as Array<{ name: string }>
  if (!logColumns.some((column) => column.name === 'capturing_radiance_guaranteed')) {
    database.exec('ALTER TABLE daily_logs ADD COLUMN capturing_radiance_guaranteed INTEGER NOT NULL DEFAULT 0 CHECK (capturing_radiance_guaranteed IN (0, 1))')
  }
  if (!logColumns.some((column) => column.name === 'capturing_radiance_counter')) {
    database.exec('ALTER TABLE daily_logs ADD COLUMN capturing_radiance_counter INTEGER NOT NULL DEFAULT 1 CHECK (capturing_radiance_counter BETWEEN 0 AND 3)')
    if (logColumns.some((column) => column.name === 'goal_id')) database.exec(`
      UPDATE daily_logs
      SET capturing_radiance_counter = CASE
        WHEN capturing_radiance_guaranteed = 1 THEN 3
        ELSE COALESCE((
          SELECT CASE WHEN goals.capturing_radiance_counter < 1 THEN 1 ELSE goals.capturing_radiance_counter END
          FROM goals
          WHERE goals.id = daily_logs.goal_id
        ), 1)
      END
    `)
  }
}

export function importBackup(database: Database.Database, payload: unknown) {
  if (!isRecord(payload)) throw new BackupImportError('format')
  if (payload.goals === undefined && payload.logs === undefined && payload.settings === undefined) throw new BackupImportError('format')
  if (payload.settings !== undefined && !isValidSettings(payload.settings)) throw new BackupImportError('invalid')

  const goals = Array.isArray(payload.goals) ? payload.goals : []
  if (payload.goals !== undefined && !Array.isArray(payload.goals)) throw new BackupImportError('format')
  if (goals.length > 0 && (!goals.every(isValidGoal) || goals.filter((goal) => isValidGoal(goal) && goal.status === 'active').length > 1)) {
    throw new BackupImportError('invalid')
  }
  if (payload.logs !== undefined && (!Array.isArray(payload.logs) || !payload.logs.every(isValidLog))) {
    throw new BackupImportError('invalid')
  }

  const settings = payload.settings
  const backupGoals = goals as BackupGoal[]
  const backupLogs = payload.logs as BackupLog[] | undefined
  const replaceLogbook = payload.logs !== undefined || goals.length > 0

  const restore = database.transaction(() => {
    ensureCapturingRadianceCounter(database)
    if (replaceLogbook) {
      database.prepare('DELETE FROM daily_logs').run()
      database.prepare('DELETE FROM goals').run()
    }
    if (settings !== undefined) {
      database.prepare('INSERT INTO user_settings (id, profile_source, character_stats, weapon_stats, lifetime_stats) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET profile_source=excluded.profile_source, character_stats=excluded.character_stats, weapon_stats=excluded.weapon_stats, lifetime_stats=excluded.lifetime_stats, updated_at=CURRENT_TIMESTAMP').run(
        settings.profileSource ?? 'average',
        JSON.stringify(settings.characterStats ?? {}),
        JSON.stringify(settings.weaponStats ?? {}),
        JSON.stringify(settings.lifetime ?? {}),
      )
    }

    if (!replaceLogbook) {
      return
    }

    const insertGoal = database.prepare(`
      INSERT INTO goals (name, target_wishes, target_character_copies, capturing_radiance_counter, target_weapon_copies, target_weapon_name, target_lightrace_copies, target_lightrace_name, target_version, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const insertCharacter = database.prepare(`
      INSERT INTO goal_characters (goal_id, name, constellations, current_constellations, release_version)
      VALUES (?, ?, ?, ?, ?)
    `)
    const insertLog = database.prepare(`
      INSERT INTO daily_logs (log_date, game_version, primogems, direct_wishes, pity, guaranteed, capturing_radiance_guaranteed, capturing_radiance_counter, weapon_pity, fate_points, weapon_path_name, lightrace_pity, lightrace_fate_points, lightrace_path_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    const logsToRestore: Array<{ log: BackupLog; defaultCounter: number }> = backupLogs !== undefined
      ? backupLogs.map((log) => ({ log, defaultCounter: 1 }))
      : backupGoals.flatMap((goal) => goal.logs?.map((log: BackupLog) => ({ log, defaultCounter: goal.capturingRadianceCounter ?? 1 })) ?? [])

    for (const goal of backupGoals) {
      const result = insertGoal.run(goal.name.trim(), goal.targetWishes, goal.targetCharacterCopies, goal.capturingRadianceCounter ?? 1, goal.targetWeaponCopies ?? 0, goal.targetWeaponName || null, goal.targetLightraceCopies ?? 0, goal.targetLightraceName || null, goal.targetVersion || null, goal.status)
      for (const character of goal.characters) {
        insertCharacter.run(result.lastInsertRowid, character.name.trim(), character.constellations, character.currentConstellations ?? null, character.releaseVersion || null)
      }
    }
    for (const { log, defaultCounter } of logsToRestore) {
      const legacyCounter = Math.max(1, Math.min(3, defaultCounter))
      const capturingRadianceCounter = log.capturingRadianceCounter ?? (log.capturingRadianceGuaranteed ? 3 : legacyCounter)
      insertLog.run(log.date, log.version.trim(), log.primos, log.wishes, log.pity, log.guaranteed ? 1 : 0, 0, capturingRadianceCounter, log.weaponPity ?? 0, log.fatePoints ?? 0, log.weaponPathName || null, log.lightracePity ?? 0, log.lightraceFatePoints ?? 0, log.lightracePathName || null)
    }
  })

  try {
    restore()
  } catch {
    throw new BackupImportError('failed')
  }
  return goals.length
}
