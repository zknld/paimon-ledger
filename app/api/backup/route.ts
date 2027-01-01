import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { BackupImportError, importBackup, type BackupGoal, type BackupLog } from '@/lib/backup-import'

export const runtime = 'nodejs'

function parseJsonObject(value: string | undefined) {
  if (!value) return {}
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function readBackup() {
  const goals = db.prepare(`
    SELECT id, name, target_wishes AS targetWishes,
      target_character_copies AS targetCharacterCopies,
      capturing_radiance_counter AS capturingRadianceCounter,
      target_weapon_copies AS targetWeaponCopies, target_weapon_name AS targetWeaponName,
      target_lightrace_copies AS targetLightraceCopies, target_lightrace_name AS targetLightraceName,
      target_version AS targetVersion, status
    FROM goals
    ORDER BY id
  `).all() as Array<BackupGoal & { id: number }>
  const logs = db.prepare(`
    SELECT log_date AS date, game_version AS version, primogems AS primos,
      direct_wishes AS wishes, pity, guaranteed,
      capturing_radiance_counter AS capturingRadianceCounter,
      weapon_pity AS weaponPity, fate_points AS fatePoints,
      weapon_path_name AS weaponPathName,
      lightrace_pity AS lightracePity, lightrace_fate_points AS lightraceFatePoints,
      lightrace_path_name AS lightracePathName
    FROM daily_logs
    ORDER BY log_date, id
  `).all() as BackupLog[]

  const settingsRow = db.prepare(`
    SELECT profile_source AS profileSource,
      character_stats AS characterStats,
      weapon_stats AS weaponStats,
      lifetime_stats AS lifetimeStats
    FROM user_settings
    WHERE id = 1
  `).get() as { profileSource?: string; characterStats?: string; weaponStats?: string; lifetimeStats?: string } | undefined

  const settings = settingsRow
    ? {
        profileSource: settingsRow.profileSource ?? 'average',
        characterStats: parseJsonObject(settingsRow.characterStats),
        weaponStats: parseJsonObject(settingsRow.weaponStats),
        lifetime: parseJsonObject(settingsRow.lifetimeStats),
      }
    : undefined

  return {
    format: 'primometa.backup',
    version: 3,
    exportedAt: new Date().toISOString(),
    settings,
    logs,
    goals: goals.map(({ id, ...goal }) => ({
      ...goal,
      characters: db.prepare(`
        SELECT name, constellations, current_constellations AS currentConstellations,
          release_version AS releaseVersion
        FROM goal_characters
        WHERE goal_id = ?
        ORDER BY id
      `).all(id),
    })),
  }
}

const MAX_BACKUP_BYTES = 10 * 1024 * 1024
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

export async function GET() {
  return NextResponse.json(readBackup(), { headers: NO_STORE_HEADERS })
}

export async function POST(request: Request) {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  if (contentType !== 'application/json') {
    return NextResponse.json({ error: 'The backup payload must use application/json.' }, { status: 415, headers: NO_STORE_HEADERS })
  }

  const origin = request.headers.get('origin')
  if (origin !== null && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'The request origin is not allowed.' }, { status: 403, headers: NO_STORE_HEADERS })
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (Number.isFinite(contentLength) && contentLength > MAX_BACKUP_BYTES) {
    return NextResponse.json({ error: 'The backup file is too large (maximum 10 MB).' }, { status: 413, headers: NO_STORE_HEADERS })
  }

  const rawBody = await request.text().catch(() => null)
  if (rawBody === null) {
    return NextResponse.json({ error: 'The backup payload could not be read.' }, { status: 400, headers: NO_STORE_HEADERS })
  }
  if (rawBody.length > MAX_BACKUP_BYTES) {
    return NextResponse.json({ error: 'The backup file is too large (maximum 10 MB).' }, { status: 413, headers: NO_STORE_HEADERS })
  }

  let payload: unknown = null
  try {
    payload = JSON.parse(rawBody)
  } catch {
    payload = null
  }
  try {
    return NextResponse.json({ imported: importBackup(db, payload) }, { headers: NO_STORE_HEADERS })
  } catch (error) {
    if (error instanceof BackupImportError && error.kind === 'format') {
      return NextResponse.json({ error: 'The file does not have a valid backup format.' }, { status: 400, headers: NO_STORE_HEADERS })
    }
    if (error instanceof BackupImportError && error.kind === 'invalid') {
      return NextResponse.json({ error: 'The backup contains invalid goals, logbook entries, or settings.' }, { status: 400, headers: NO_STORE_HEADERS })
    }
    return NextResponse.json({ error: 'The backup could not be imported. Your existing data has been preserved.' }, { status: 400, headers: NO_STORE_HEADERS })
  }
}

export async function DELETE() {
  db.transaction(() => {
    db.prepare('DELETE FROM daily_logs').run()
    db.prepare('DELETE FROM goals').run()
    db.prepare('DELETE FROM user_settings').run()
  })()
  return new Response(null, { status: 204, headers: NO_STORE_HEADERS })
}
