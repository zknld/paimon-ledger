import type Database from 'better-sqlite3'

function ensureColumn(database: Database.Database, table: string, column: string, definition: string) {
  const columns = database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
  if (columns.some((item) => item.name === column)) return false
  database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  return true
}

function allowZeroCapturingRadianceCounter(database: Database.Database) {
  const table = database.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'daily_logs'").get() as { sql?: string } | undefined
  if (!table?.sql || !/capturing_radiance_counter\s+BETWEEN\s+1\s+AND\s+3/i.test(table.sql)) return

  const migrate = database.transaction(() => {
    database.exec(`
      CREATE TABLE daily_logs_replacement (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
        log_date TEXT NOT NULL,
        game_version TEXT NOT NULL,
        primogems INTEGER NOT NULL CHECK (primogems >= 0),
        direct_wishes INTEGER NOT NULL CHECK (direct_wishes >= 0),
        pity INTEGER NOT NULL CHECK (pity BETWEEN 0 AND 89),
        guaranteed INTEGER NOT NULL DEFAULT 0 CHECK (guaranteed IN (0, 1)),
        capturing_radiance_guaranteed INTEGER NOT NULL DEFAULT 0 CHECK (capturing_radiance_guaranteed IN (0, 1)),
        capturing_radiance_counter INTEGER NOT NULL DEFAULT 1 CHECK (capturing_radiance_counter BETWEEN 0 AND 3),
        weapon_pity INTEGER NOT NULL DEFAULT 0 CHECK (weapon_pity BETWEEN 0 AND 79),
        fate_points INTEGER NOT NULL DEFAULT 0 CHECK (fate_points IN (0, 1)),
        weapon_path_name TEXT,
        lightrace_pity INTEGER NOT NULL DEFAULT 0 CHECK (lightrace_pity BETWEEN 0 AND 89),
        lightrace_fate_points INTEGER NOT NULL DEFAULT 0 CHECK (lightrace_fate_points IN (0, 1)),
        lightrace_path_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(goal_id, log_date)
      );
      INSERT INTO daily_logs_replacement (
        id, goal_id, log_date, game_version, primogems, direct_wishes, pity, guaranteed,
        capturing_radiance_guaranteed, capturing_radiance_counter, weapon_pity, fate_points,
        weapon_path_name, lightrace_pity, lightrace_fate_points, lightrace_path_name, created_at
      )
      SELECT
        id, goal_id, log_date, game_version, primogems, direct_wishes, pity, guaranteed,
        capturing_radiance_guaranteed, capturing_radiance_counter, weapon_pity, fate_points,
        weapon_path_name, lightrace_pity, lightrace_fate_points, lightrace_path_name, created_at
      FROM daily_logs;
      DROP VIEW IF EXISTS daily_log_metrics;
      DROP TABLE daily_logs;
      ALTER TABLE daily_logs_replacement RENAME TO daily_logs;
      CREATE VIEW daily_log_metrics AS
      SELECT id, goal_id, log_date, game_version, primogems, direct_wishes, pity, guaranteed,
        CAST(primogems / 160 AS INTEGER) AS primogem_wishes,
        direct_wishes + CAST(primogems / 160 AS INTEGER) AS total_wishes,
        direct_wishes + CAST(primogems / 160 AS INTEGER) + pity AS effective_capacity
      FROM daily_logs;
      CREATE INDEX IF NOT EXISTS idx_daily_logs_goal_date ON daily_logs(goal_id, log_date DESC);
      CREATE INDEX IF NOT EXISTS idx_daily_logs_version ON daily_logs(game_version);
    `)
  })

  migrate()
}

function detachDailyLogsFromGoals(database: Database.Database) {
  const columns = database.prepare('PRAGMA table_info(daily_logs)').all() as Array<{ name: string }>
  if (!columns.some((column) => column.name === 'goal_id')) return

  database.transaction(() => {
    database.exec(`
      DROP VIEW IF EXISTS daily_log_metrics;
      CREATE TABLE daily_logs_replacement (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        log_date TEXT NOT NULL,
        game_version TEXT NOT NULL,
        primogems INTEGER NOT NULL CHECK (primogems >= 0),
        direct_wishes INTEGER NOT NULL CHECK (direct_wishes >= 0),
        pity INTEGER NOT NULL CHECK (pity BETWEEN 0 AND 89),
        guaranteed INTEGER NOT NULL DEFAULT 0 CHECK (guaranteed IN (0, 1)),
        capturing_radiance_guaranteed INTEGER NOT NULL DEFAULT 0 CHECK (capturing_radiance_guaranteed IN (0, 1)),
        capturing_radiance_counter INTEGER NOT NULL DEFAULT 1 CHECK (capturing_radiance_counter BETWEEN 0 AND 3),
        weapon_pity INTEGER NOT NULL DEFAULT 0 CHECK (weapon_pity BETWEEN 0 AND 79),
        fate_points INTEGER NOT NULL DEFAULT 0 CHECK (fate_points IN (0, 1)),
        weapon_path_name TEXT,
        lightrace_pity INTEGER NOT NULL DEFAULT 0 CHECK (lightrace_pity BETWEEN 0 AND 89),
        lightrace_fate_points INTEGER NOT NULL DEFAULT 0 CHECK (lightrace_fate_points IN (0, 1)),
        lightrace_path_name TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO daily_logs_replacement (
        id, log_date, game_version, primogems, direct_wishes, pity, guaranteed,
        capturing_radiance_guaranteed, capturing_radiance_counter, weapon_pity, fate_points,
        weapon_path_name, lightrace_pity, lightrace_fate_points, lightrace_path_name, created_at
      )
      SELECT
        id, log_date, game_version, primogems, direct_wishes, pity, guaranteed,
        capturing_radiance_guaranteed, capturing_radiance_counter, weapon_pity, fate_points,
        weapon_path_name, lightrace_pity, lightrace_fate_points, lightrace_path_name, COALESCE(created_at, CURRENT_TIMESTAMP)
      FROM daily_logs;
      DROP TABLE daily_logs;
      ALTER TABLE daily_logs_replacement RENAME TO daily_logs;
      CREATE INDEX idx_daily_logs_date ON daily_logs(log_date DESC);
      CREATE INDEX idx_daily_logs_version ON daily_logs(game_version);
      CREATE VIEW daily_log_metrics AS
      SELECT id, log_date, game_version, primogems, direct_wishes, pity, guaranteed,
        CAST(primogems / 160 AS INTEGER) AS primogem_wishes,
        direct_wishes + CAST(primogems / 160 AS INTEGER) AS total_wishes,
        direct_wishes + CAST(primogems / 160 AS INTEGER) + pity AS effective_capacity
      FROM daily_logs;
    `)
  })()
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
  const addedCapturingRadianceCounter = ensureColumn(database, 'daily_logs', 'capturing_radiance_counter', 'INTEGER NOT NULL DEFAULT 1 CHECK (capturing_radiance_counter BETWEEN 0 AND 3)')
  if (addedCapturingRadianceCounter) {
    const logColumns = database.prepare('PRAGMA table_info(daily_logs)').all() as Array<{ name: string }>
    const hasGoalId = logColumns.some((column) => column.name === 'goal_id')
    database.exec(`
      UPDATE daily_logs
      SET capturing_radiance_counter = CASE
        WHEN capturing_radiance_guaranteed = 1 THEN 3
        ELSE COALESCE(${hasGoalId ? `(
          SELECT CASE WHEN goals.capturing_radiance_counter < 1 THEN 1 ELSE goals.capturing_radiance_counter END
          FROM goals
          WHERE goals.id = daily_logs.goal_id
        )` : 'NULL'}, 1)
      END
    `)
  }
  ensureColumn(database, 'daily_logs', 'weapon_pity', 'INTEGER NOT NULL DEFAULT 0 CHECK (weapon_pity BETWEEN 0 AND 79)')
  ensureColumn(database, 'daily_logs', 'fate_points', 'INTEGER NOT NULL DEFAULT 0 CHECK (fate_points IN (0, 1))')
  ensureColumn(database, 'daily_logs', 'weapon_path_name', 'TEXT')
  ensureColumn(database, 'daily_logs', 'lightrace_pity', 'INTEGER NOT NULL DEFAULT 0 CHECK (lightrace_pity BETWEEN 0 AND 89)')
  ensureColumn(database, 'daily_logs', 'lightrace_fate_points', 'INTEGER NOT NULL DEFAULT 0 CHECK (lightrace_fate_points IN (0, 1))')
  ensureColumn(database, 'daily_logs', 'lightrace_path_name', 'TEXT')
  ensureColumn(database, 'daily_logs', 'created_at', 'TEXT')
  allowZeroCapturingRadianceCounter(database)
  detachDailyLogsFromGoals(database)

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
