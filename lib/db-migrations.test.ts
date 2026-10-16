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
