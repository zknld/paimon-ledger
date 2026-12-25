import type Database from 'better-sqlite3'

const LOG_COLUMNS = `
  SELECT daily_logs.id,
    daily_logs.log_date AS date, daily_logs.game_version AS version,
    daily_logs.primogems AS primos, daily_logs.direct_wishes AS wishes,
    daily_logs.pity, daily_logs.guaranteed,
    daily_logs.capturing_radiance_counter AS capturingRadianceCounter,
    daily_logs.weapon_pity AS weaponPity, daily_logs.fate_points AS fatePoints,
    daily_logs.weapon_path_name AS weaponPathName,
    daily_logs.lightrace_pity AS lightracePity, daily_logs.lightrace_fate_points AS lightraceFatePoints,
    daily_logs.lightrace_path_name AS lightracePathName
  FROM daily_logs
`

export function sortLogsNewestFirst<T extends { date: string; id: number }>(logs: T[]) {
  return [...logs].sort((left, right) => right.date.localeCompare(left.date) || right.id - left.id)
}

export function getDailyLogs(database: Database.Database) {
  return database.prepare(`${LOG_COLUMNS} ORDER BY daily_logs.log_date DESC, daily_logs.id DESC`).all()
}
