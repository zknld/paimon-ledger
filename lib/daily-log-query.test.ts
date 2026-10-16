import assert from 'node:assert/strict'
import test from 'node:test'
import Database from 'better-sqlite3'
import { getDailyLogs, sortLogsNewestFirst } from './daily-log-query.ts'

test('returns logs newest first and filters by goal', () => {
  const database = new Database(':memory:')
  database.exec(`
    CREATE TABLE goals (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE daily_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      goal_id INTEGER NOT NULL,
      log_date TEXT NOT NULL,
      game_version TEXT NOT NULL,
      primogems INTEGER NOT NULL,
      direct_wishes INTEGER NOT NULL,
      pity INTEGER NOT NULL,
      guaranteed INTEGER NOT NULL,
      capturing_radiance_guaranteed INTEGER NOT NULL DEFAULT 0,
      capturing_radiance_counter INTEGER NOT NULL DEFAULT 1,
      weapon_pity INTEGER NOT NULL DEFAULT 0,
      fate_points INTEGER NOT NULL DEFAULT 0,
      weapon_path_name TEXT,
      lightrace_pity INTEGER NOT NULL DEFAULT 0,
      lightrace_fate_points INTEGER NOT NULL DEFAULT 0,
      lightrace_path_name TEXT
    );
    INSERT INTO goals (id, name) VALUES (1, 'First'), (2, 'Second');
    INSERT INTO daily_logs (goal_id, log_date, game_version, primogems, direct_wishes, pity, guaranteed, capturing_radiance_counter)
      VALUES (1, '2026-09-20', '7.1 phase 1', 100, 0, 0, 0, 1),
             (1, '2026-09-22', '7.1 phase 1', 200, 1, 2, 1, 2),
             (2, '2026-09-21', '7.1 phase 1', 300, 0, 4, 0, 3);
  `)

  try {
    const allLogs = getDailyLogs(database) as Array<{ goalId: number; date: string }>
    const firstGoalLogs = getDailyLogs(database, 1) as Array<{ goalId: number; date: string; capturingRadianceCounter: number }>

    assert.deepEqual(allLogs.map((log) => [log.goalId, log.date]), [
      [1, '2026-09-22'],
      [2, '2026-09-21'],
      [1, '2026-09-20'],
    ])
    assert.deepEqual(firstGoalLogs.map((log) => log.date), ['2026-09-22', '2026-09-20'])
    assert.deepEqual(firstGoalLogs.map((log) => log.capturingRadianceCounter), [2, 1])
  } finally {
    database.close()
  }
})

test('keeps the newest snapshot first after inserting a historical entry', () => {
  const logs = sortLogsNewestFirst([
    { id: 3, date: '2026-09-01' },
    { id: 1, date: '2026-09-20' },
    { id: 2, date: '2026-09-20' },
  ])

  assert.deepEqual(logs.map((log) => log.id), [2, 1, 3])
})
