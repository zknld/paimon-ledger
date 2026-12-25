import assert from 'node:assert/strict'
import test from 'node:test'
import Database from 'better-sqlite3'
import { migrateLedgerSchema } from './db-migrations.ts'

test('adds new projection state to an existing database and preserves its rows', () => {
  const database = new Database(':memory:')
  database.exec(`
    CREATE TABLE goals (id INTEGER PRIMARY KEY, name TEXT NOT NULL, target_wishes INTEGER NOT NULL, target_character_copies INTEGER NOT NULL, target_version TEXT, status TEXT NOT NULL);
    CREATE TABLE goal_characters (id INTEGER PRIMARY KEY, goal_id INTEGER NOT NULL, name TEXT NOT NULL, constellations INTEGER NOT NULL, release_version TEXT);
    CREATE TABLE daily_logs (id INTEGER PRIMARY KEY, goal_id INTEGER NOT NULL, log_date TEXT NOT NULL, game_version TEXT NOT NULL, primogems INTEGER NOT NULL, direct_wishes INTEGER NOT NULL, pity INTEGER NOT NULL, guaranteed INTEGER NOT NULL, capturing_radiance_guaranteed INTEGER NOT NULL DEFAULT 0);
    INSERT INTO goals VALUES (1, 'Existing', 200, 2, NULL, 'active');
    INSERT INTO goal_characters VALUES (1, 1, 'Existing character', 2, NULL);
    INSERT INTO daily_logs VALUES (1, 1, '2026-09-20', '7.1 phase 1', 1600, 2, 70, 0, 1);
  `)

  try {
    migrateLedgerSchema(database)
    const goal = database.prepare('SELECT name, target_weapon_copies, target_lightrace_copies FROM goals WHERE id = 1').get()
    const character = database.prepare('SELECT name, current_constellations FROM goal_characters WHERE id = 1').get()
    const log = database.prepare('SELECT capturing_radiance_guaranteed, capturing_radiance_counter, weapon_pity, fate_points, weapon_path_name, lightrace_pity, lightrace_fate_points, lightrace_path_name FROM daily_logs WHERE id = 1').get()

    assert.deepEqual(goal, { name: 'Existing', target_weapon_copies: 0, target_lightrace_copies: 0 })
    assert.deepEqual(character, { name: 'Existing character', current_constellations: null })
    assert.deepEqual(log, { capturing_radiance_guaranteed: 1, capturing_radiance_counter: 3, weapon_pity: 0, fate_points: 0, weapon_path_name: null, lightrace_pity: 0, lightrace_fate_points: 0, lightrace_path_name: null })
  } finally {
    database.close()
  }
})

test('widens the persisted Capturing Radiance state while preserving legacy log data', () => {
  const database = new Database(':memory:')
  database.pragma('foreign_keys = ON')
  database.exec(`
    CREATE TABLE goals (id INTEGER PRIMARY KEY, name TEXT NOT NULL, target_wishes INTEGER NOT NULL, target_character_copies INTEGER NOT NULL, status TEXT NOT NULL);
    CREATE TABLE goal_characters (id INTEGER PRIMARY KEY, goal_id INTEGER NOT NULL, name TEXT NOT NULL, constellations INTEGER NOT NULL, release_version TEXT);
    CREATE TABLE daily_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
      log_date TEXT NOT NULL,
      game_version TEXT NOT NULL,
      primogems INTEGER NOT NULL,
      direct_wishes INTEGER NOT NULL,
      pity INTEGER NOT NULL,
      guaranteed INTEGER NOT NULL,
      capturing_radiance_guaranteed INTEGER NOT NULL DEFAULT 0,
      capturing_radiance_counter INTEGER NOT NULL DEFAULT 1 CHECK (capturing_radiance_counter BETWEEN 1 AND 3),
      weapon_pity INTEGER NOT NULL DEFAULT 0,
      fate_points INTEGER NOT NULL DEFAULT 0,
      weapon_path_name TEXT,
      lightrace_pity INTEGER NOT NULL DEFAULT 0,
      lightrace_fate_points INTEGER NOT NULL DEFAULT 0,
      lightrace_path_name TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(goal_id, log_date)
    );
    CREATE INDEX idx_daily_logs_goal_date ON daily_logs(goal_id, log_date DESC);
    CREATE INDEX idx_daily_logs_version ON daily_logs(game_version);
    CREATE VIEW daily_log_metrics AS
      SELECT id, goal_id, log_date, game_version, primogems, direct_wishes, pity, guaranteed,
        CAST(primogems / 160 AS INTEGER) AS primogem_wishes,
        direct_wishes + CAST(primogems / 160 AS INTEGER) AS total_wishes,
        direct_wishes + CAST(primogems / 160 AS INTEGER) + pity AS effective_capacity
      FROM daily_logs;
    INSERT INTO goals VALUES (1, 'Existing', 200, 2, 'active'), (2, 'Another', 200, 2, 'archived');
    INSERT INTO daily_logs (id, goal_id, log_date, game_version, primogems, direct_wishes, pity, guaranteed, capturing_radiance_counter)
      VALUES (7, 1, '2026-09-20', '7.1 phase 1', 1600, 2, 70, 0, 2),
             (8, 2, '2026-09-20', '7.1 phase 1', 1700, 3, 71, 1, 1);
  `)

  try {
    migrateLedgerSchema(database)
    assert.deepEqual(database.prepare('SELECT id, primogems, capturing_radiance_counter AS counter FROM daily_logs ORDER BY id').all(), [
      { id: 7, primogems: 1600, counter: 2 },
      { id: 8, primogems: 1700, counter: 1 },
    ])
    database.prepare('UPDATE daily_logs SET capturing_radiance_counter = 0 WHERE id = 7').run()
    database.prepare("INSERT INTO daily_logs (log_date, game_version, primogems, direct_wishes, pity, guaranteed) VALUES ('2026-09-21', '7.1 phase 1', 0, 0, 0, 0)").run()
    const zeroState = database.prepare('SELECT capturing_radiance_counter FROM daily_logs WHERE id = 7').get() as { capturing_radiance_counter: number } | undefined
    const insertedLog = database.prepare('SELECT id FROM daily_logs WHERE log_date = ?').get('2026-09-21') as { id: number } | undefined
    const retainedIndexes = database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'index' AND name IN ('idx_daily_logs_date', 'idx_daily_logs_version')").get() as { count: number }
    assert.equal(zeroState?.capturing_radiance_counter, 0)
    assert.equal(insertedLog?.id, 9)
    assert.equal(retainedIndexes.count, 2)
    assert.deepEqual(database.prepare('SELECT total_wishes, effective_capacity FROM daily_log_metrics WHERE id = 7').get(), {
      total_wishes: 12,
      effective_capacity: 82,
    })
    const duplicateSnapshots = database.prepare("SELECT COUNT(*) AS count FROM daily_logs WHERE log_date = '2026-09-20'").get() as { count: number }
    assert.equal(duplicateSnapshots.count, 2)
    assert.equal((database.prepare('PRAGMA table_info(daily_logs)').all() as Array<{ name: string }>).some((column) => column.name === 'goal_id'), false)
    database.prepare('DELETE FROM goals WHERE id = 1').run()
    assert.equal(database.prepare('SELECT id FROM daily_logs WHERE id = 7').get() !== undefined, true)
  } finally {
    database.close()
  }
})
