import type Database from 'better-sqlite3'

function ensureColumn(database: Database.Database, table: string, column: string, definition: string) {
  const columns = database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
  if (columns.some((item) => item.name === column)) return false
  database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  return true
}

export function migrateLedgerSchema(database: Database.Database) {
  ensureColumn(database, 'goals', 'target_version', 'TEXT')
  ensureColumn(database, 'goals', 'capturing_radiance_counter', 'INTEGER NOT NULL DEFAULT 1 CHECK (capturing_radiance_counter BETWEEN 0 AND 3)')
  ensureColumn(database, 'goals', 'target_weapon_copies', 'INTEGER NOT NULL DEFAULT 0 CHECK (target_weapon_copies >= 0)')
  ensureColumn(database, 'goals', 'target_weapon_name', 'TEXT')
  ensureColumn(database, 'goals', 'target_lightrace_copies', 'INTEGER NOT NULL DEFAULT 0 CHECK (target_lightrace_copies >= 0)')
  ensureColumn(database, 'goals', 'target_lightrace_name', 'TEXT')
  ensureColumn(database, 'goal_characters', 'current_constellations', 'INTEGER CHECK (current_constellations BETWEEN 0 AND 6)')
  ensureColumn(database, 'daily_logs', 'capturing_radiance_guaranteed', 'INTEGER NOT NULL DEFAULT 0 CHECK (capturing_radiance_guaranteed IN (0, 1))')
  const addedCapturingRadianceCounter = ensureColumn(database, 'daily_logs', 'capturing_radiance_counter', 'INTEGER NOT NULL DEFAULT 1 CHECK (capturing_radiance_counter BETWEEN 1 AND 3)')
  if (addedCapturingRadianceCounter) {
    database.exec(`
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
  ensureColumn(database, 'daily_logs', 'weapon_pity', 'INTEGER NOT NULL DEFAULT 0 CHECK (weapon_pity BETWEEN 0 AND 79)')
  ensureColumn(database, 'daily_logs', 'fate_points', 'INTEGER NOT NULL DEFAULT 0 CHECK (fate_points IN (0, 1))')
  ensureColumn(database, 'daily_logs', 'weapon_path_name', 'TEXT')
  ensureColumn(database, 'daily_logs', 'lightrace_pity', 'INTEGER NOT NULL DEFAULT 0 CHECK (lightrace_pity BETWEEN 0 AND 89)')
  ensureColumn(database, 'daily_logs', 'lightrace_fate_points', 'INTEGER NOT NULL DEFAULT 0 CHECK (lightrace_fate_points IN (0, 1))')
  ensureColumn(database, 'daily_logs', 'lightrace_path_name', 'TEXT')

  const settingsTable = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'user_settings'").get() as { name?: string } | undefined
  if (!settingsTable) {
    database.exec(`
      CREATE TABLE user_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        profile_source TEXT NOT NULL DEFAULT 'average' CHECK (profile_source IN ('average', 'paimon-moe', 'manual')),
        character_stats TEXT NOT NULL DEFAULT '{}',
        weapon_stats TEXT NOT NULL DEFAULT '{}',
        lifetime_stats TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `)
  }
}
