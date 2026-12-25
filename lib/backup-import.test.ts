import assert from 'node:assert/strict'
import test from 'node:test'
import Database from 'better-sqlite3'
import { BackupImportError, importBackup, type BackupPayload } from './backup-import.ts'

function createDatabase() {
  const database = new Database(':memory:')
  database.pragma('foreign_keys = ON')
  database.exec(`
    CREATE TABLE goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      target_wishes INTEGER NOT NULL,
      target_character_copies INTEGER NOT NULL,
      target_weapon_copies INTEGER NOT NULL DEFAULT 0,
      target_weapon_name TEXT,
      target_lightrace_copies INTEGER NOT NULL DEFAULT 0,
      target_lightrace_name TEXT,
      target_version TEXT,
      status TEXT NOT NULL
    );
    CREATE TABLE goal_characters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      constellations INTEGER NOT NULL CHECK (constellations BETWEEN 0 AND 6),
      current_constellations INTEGER CHECK (current_constellations BETWEEN 0 AND 6),
      release_version TEXT
    );
    CREATE TABLE daily_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      log_date TEXT NOT NULL,
      game_version TEXT NOT NULL,
      primogems INTEGER NOT NULL,
      direct_wishes INTEGER NOT NULL,
      pity INTEGER NOT NULL,
      guaranteed INTEGER NOT NULL,
      capturing_radiance_guaranteed INTEGER NOT NULL DEFAULT 0,
      weapon_pity INTEGER NOT NULL DEFAULT 0,
      fate_points INTEGER NOT NULL DEFAULT 0,
      weapon_path_name TEXT,
      lightrace_pity INTEGER NOT NULL DEFAULT 0,
      lightrace_fate_points INTEGER NOT NULL DEFAULT 0,
      lightrace_path_name TEXT
    );
    INSERT INTO goals (name, target_wishes, target_character_copies, status) VALUES ('Existing', 100, 1, 'active');
    CREATE TABLE user_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      profile_source TEXT NOT NULL DEFAULT 'average',
      character_stats TEXT NOT NULL DEFAULT '{}',
      weapon_stats TEXT NOT NULL DEFAULT '{}',
      lifetime_stats TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)
  return database
}

function validBackup(name = 'Restored') {
  return {
    settings: {
      profileSource: 'paimon-moe',
      characterStats: {
        totalPulls: 29,
        win50Pulls: 7,
        pityAverage: 62.14,
        win50Percent: 38.89,
      },
      weaponStats: {
        totalPulls: 18,
        win50Pulls: 4,
        pityAverage: 56.2,
        win50Percent: 33.33,
      },
      lifetime: {
        pulls: 1830,
        primogems: 292800,
      },
    },
    goals: [{
      name,
      targetWishes: 100,
      targetCharacterCopies: 1,
      targetWeaponCopies: 1,
      targetWeaponName: 'Target weapon',
      targetLightraceCopies: 1,
      targetLightraceName: 'Lightrace item',
      targetVersion: null,
      status: 'active',
      characters: [{ name: 'New character', constellations: 6, currentConstellations: 2, releaseVersion: null }],
      logs: [{ date: '2026-09-24', version: '7.1 phase 1', primos: 160, wishes: 1, pity: 20, guaranteed: 1, capturingRadianceCounter: 2, weaponPity: 12, fatePoints: 1, weaponPathName: 'Target weapon', lightracePity: 10, lightraceFatePoints: 1, lightracePathName: 'Lightrace item' }],
    }],
  }
}

test('replaces goals and restores shared characters and logbook entries', () => {
  const database = createDatabase()

  try {
    assert.equal(importBackup(database, validBackup()), 1)
    assert.deepEqual(database.prepare('SELECT name FROM goals').all(), [{ name: 'Restored' }])
    assert.deepEqual(database.prepare('SELECT name FROM goal_characters').all(), [{ name: 'New character' }])
    assert.deepEqual(database.prepare('SELECT target_weapon_copies AS targetWeaponCopies, target_weapon_name AS targetWeaponName, target_lightrace_copies AS targetLightraceCopies, target_lightrace_name AS targetLightraceName FROM goals').all(), [{ targetWeaponCopies: 1, targetWeaponName: 'Target weapon', targetLightraceCopies: 1, targetLightraceName: 'Lightrace item' }])
    assert.deepEqual(database.prepare('SELECT current_constellations AS currentConstellations FROM goal_characters').all(), [{ currentConstellations: 2 }])
    assert.deepEqual(database.prepare('SELECT log_date AS date, guaranteed, capturing_radiance_guaranteed AS capturingRadianceGuaranteed, capturing_radiance_counter AS capturingRadianceCounter, weapon_pity AS weaponPity, fate_points AS fatePoints, weapon_path_name AS weaponPathName, lightrace_pity AS lightracePity, lightrace_fate_points AS lightraceFatePoints, lightrace_path_name AS lightracePathName FROM daily_logs').all(), [{ date: '2026-09-24', guaranteed: 1, capturingRadianceGuaranteed: 0, capturingRadianceCounter: 2, weaponPity: 12, fatePoints: 1, weaponPathName: 'Target weapon', lightracePity: 10, lightraceFatePoints: 1, lightracePathName: 'Lightrace item' }])
  } finally {
    database.close()
  }
})

test('imports legacy Capturing Radiance guarantees as counter three', () => {
  const database = createDatabase()
  const backup = validBackup() as BackupPayload
  const legacyLog = backup.goals?.[0]?.logs?.[0]
  assert.ok(legacyLog)
  delete legacyLog.capturingRadianceCounter
  legacyLog.capturingRadianceGuaranteed = 1

  try {
    importBackup(database, backup)
    assert.deepEqual(database.prepare('SELECT capturing_radiance_counter AS counter FROM daily_logs').all(), [{ counter: 3 }])
  } finally {
    database.close()
  }
})

test('imports the zero Capturing Radiance state', () => {
  const database = createDatabase()
  const backup = validBackup() as BackupPayload
  const log = backup.goals?.[0]?.logs?.[0]
  assert.ok(log)
  log.capturingRadianceCounter = 0

  try {
    assert.equal(importBackup(database, backup), 1)
    const row = database.prepare('SELECT capturing_radiance_counter AS counter FROM daily_logs').get() as { counter: number } | undefined
    assert.equal(row?.counter, 0)
  } finally {
    database.close()
  }
})

test('preserves existing data when the restore transaction fails', () => {
  const database = createDatabase()
  database.exec(`CREATE TRIGGER reject_restore BEFORE INSERT ON goals WHEN NEW.name = 'Rejected' BEGIN SELECT RAISE(ABORT, 'rejected'); END;`)

  try {
    assert.throws(() => importBackup(database, validBackup('Rejected')), (error) => error instanceof BackupImportError && error.kind === 'failed')
    assert.deepEqual(database.prepare('SELECT name FROM goals').all(), [{ name: 'Existing' }])
  } finally {
    database.close()
  }
})

test('restores optional custom profile data from a backup settings block', () => {
  const database = createDatabase()

  try {
    assert.equal(importBackup(database, validBackup('Settings restored')), 1)
    assert.deepEqual(database.prepare('SELECT profile_source AS profileSource, character_stats AS characterStats, weapon_stats AS weaponStats, lifetime_stats AS lifetimeStats FROM user_settings').all(), [{
      profileSource: 'paimon-moe',
      characterStats: JSON.stringify({
        totalPulls: 29,
        win50Pulls: 7,
        pityAverage: 62.14,
        win50Percent: 38.89,
      }),
      weaponStats: JSON.stringify({
        totalPulls: 18,
        win50Pulls: 4,
        pityAverage: 56.2,
        win50Percent: 33.33,
      }),
      lifetimeStats: JSON.stringify({
        pulls: 1830,
        primogems: 292800,
      }),
    }])
  } finally {
    database.close()
  }
})

test('saves settings-only payloads without deleting existing goals', () => {
  const database = createDatabase()
  database.prepare("INSERT INTO daily_logs (log_date, game_version, primogems, direct_wishes, pity, guaranteed, capturing_radiance_guaranteed) VALUES ('2026-09-20', '7.1 phase 1', 160, 1, 0, 0, 0)").run()

  try {
    assert.equal(importBackup(database, {
      settings: {
        profileSource: 'manual',
        characterStats: { totalFiveStars: 29, win50Wins: 7, win50Attempts: 18, pityAverage: 62.14 },
      },
      goals: [],
    }), 0)
    assert.deepEqual(database.prepare('SELECT name FROM goals').all(), [{ name: 'Existing' }])
    assert.deepEqual(database.prepare('SELECT log_date FROM daily_logs').all(), [{ log_date: '2026-09-20' }])
    assert.deepEqual(database.prepare('SELECT profile_source AS profileSource FROM user_settings').all(), [{ profileSource: 'manual' }])
  } finally {
    database.close()
  }
})

test('accepts a known 50:50 rate without requiring consistent optional counts', () => {
  const database = createDatabase()

  try {
    assert.equal(importBackup(database, {
      settings: {
        profileSource: 'manual',
        characterStats: { win50Wins: 3, win50Attempts: 2, win50Percent: 54.25 },
      },
      goals: [],
    }), 0)
    const restored = database.prepare('SELECT character_stats FROM user_settings').get() as { character_stats: string } | undefined
    assert.deepEqual(JSON.parse(restored?.character_stats ?? '{}'), {
      win50Wins: 3,
      win50Attempts: 2,
      win50Percent: 54.25,
    })
  } finally {
    database.close()
  }
})

test('imports version-one backups that predate the new account-state fields', () => {
  const database = createDatabase()
  const oldBackup = {
    goals: [{
      name: 'Restored',
      targetWishes: 100,
      targetCharacterCopies: 1,
      targetVersion: null,
      status: 'active',
      characters: [{ name: 'New character', constellations: 0, releaseVersion: null }],
      logs: [{ date: '2026-09-24', version: '7.1 phase 1', primos: 160, wishes: 1, pity: 20, guaranteed: 1 }],
    }],
  }

  try {
    assert.equal(importBackup(database, oldBackup), 1)
    assert.deepEqual(database.prepare('SELECT target_weapon_copies, target_lightrace_copies FROM goals').all(), [{ target_weapon_copies: 0, target_lightrace_copies: 0 }])
    assert.deepEqual(database.prepare('SELECT current_constellations FROM goal_characters').all(), [{ current_constellations: null }])
    assert.deepEqual(database.prepare('SELECT capturing_radiance_guaranteed, weapon_pity, fate_points, lightrace_pity, lightrace_fate_points FROM daily_logs').all(), [{ capturing_radiance_guaranteed: 0, weapon_pity: 0, fate_points: 0, lightrace_pity: 0, lightrace_fate_points: 0 }])
  } finally {
    database.close()
  }
})

test('preserves existing profile settings when restoring a backup without a settings block', () => {
  const database = createDatabase()
  database.prepare("INSERT INTO user_settings (id, profile_source, character_stats, weapon_stats, lifetime_stats) VALUES (1, 'manual', '{\"pityAverage\":60}', '{}', '{}')").run()

  try {
    assert.equal(importBackup(database, {
      goals: [{
        name: 'Goals only',
        targetWishes: 120,
        targetCharacterCopies: 1,
        targetVersion: null,
        status: 'active',
        characters: [],
        logs: [],
      }],
    }), 1)
    assert.deepEqual(database.prepare('SELECT profile_source AS profileSource, character_stats AS characterStats FROM user_settings WHERE id = 1').get(), {
      profileSource: 'manual',
      characterStats: '{"pityAverage":60}',
    })
  } finally {
    database.close()
  }
})

test('restores shared logbook entries without goals and keeps them when a goal is deleted', () => {
  const database = createDatabase()

  try {
    const backup = {
      goals: [{
        name: 'Restored',
        targetWishes: 100,
        targetCharacterCopies: 1,
        targetVersion: null,
        status: 'active',
        characters: [],
      }],
      logs: [{ date: '2026-09-24', version: '7.1 phase 1', primos: 160, wishes: 1, pity: 20, guaranteed: 1 }],
    }

    assert.equal(importBackup(database, backup), 1)
    database.prepare("DELETE FROM goals WHERE name = 'Restored'").run()
    assert.deepEqual(database.prepare('SELECT log_date, primogems FROM daily_logs').all(), [
      { log_date: '2026-09-24', primogems: 160 },
    ])
  } finally {
    database.close()
  }
})

test('rejects empty backup payloads and invalid calendar log dates', () => {
  const database = createDatabase()

  try {
    assert.throws(() => importBackup(database, {}), (error) => error instanceof BackupImportError && error.kind === 'format')
    assert.throws(() => importBackup(database, {
      goals: [{
        name: 'Bad date',
        targetWishes: 100,
        targetCharacterCopies: 1,
        targetVersion: null,
        status: 'active',
        characters: [],
        logs: [{ date: '2026-02-31', version: '7.3 phase 1', primos: 160, wishes: 1, pity: 0, guaranteed: 0 }],
      }],
    }), (error) => error instanceof BackupImportError && error.kind === 'invalid')
  } finally {
    database.close()
  }
})
