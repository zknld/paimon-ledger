const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const Database = require('better-sqlite3')
const { checkAndRecordVersion, getConfiguredVersion, resolveApplicationVersion } = require('../docker-version-check.cjs')

test('reads VERSION from the environment file and falls back to APP_VERSION', () => {
  assert.equal(getConfiguredVersion('OTHER=value\nVERSION="1.8.4"\n'), '1.8.4')
  assert.equal(resolveApplicationVersion({ env: { APP_VERSION: '1.8.3' }, envFile: 'missing-version-file' }), '1.8.3')
})

test('backs up an existing untracked database and before recording a changed version', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'paimon-version-'))
  const databasePath = path.join(directory, 'data.sqlite')
  const backupDirectory = path.join(directory, 'backup')
  const logs = []
  const database = new Database(databasePath)
  database.exec("CREATE TABLE goals (name TEXT); INSERT INTO goals VALUES ('preserved')")
  database.close()

  try {
    const initial = await checkAndRecordVersion({
      version: '1.8.3',
      databasePath,
      backupDirectory,
      log: (message) => logs.push(message),
    })
    assert.ok(initial.backupPath)
    assert.match(logs[0], /safety backup/)

    const unchanged = await checkAndRecordVersion({
      version: '1.8.3',
      databasePath,
      backupDirectory,
      log: (message) => logs.push(message),
    })
    assert.equal(unchanged.backupPath, undefined)

    const updated = await checkAndRecordVersion({
      version: '1.8.4',
      databasePath,
      backupDirectory,
      log: (message) => logs.push(message),
    })
    assert.ok(updated.backupPath)
    assert.match(logs.join('\n'), /New version detected: 1\.8\.3 -> 1\.8\.4/)

    const backup = new Database(updated.backupPath, { readonly: true })
    assert.deepEqual(backup.prepare('SELECT name FROM goals').get(), { name: 'preserved' })
    assert.deepEqual(backup.prepare("SELECT value FROM app_metadata WHERE key = 'application_version'").get(), { value: '1.8.3' })
    backup.close()

    const currentDatabase = new Database(databasePath, { readonly: true })
    assert.deepEqual(currentDatabase.prepare("SELECT value FROM app_metadata WHERE key = 'application_version'").get(), { value: '1.8.4' })
    currentDatabase.close()
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test('backs up and migrates the legacy database filename once', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'paimon-version-'))
  const legacyDatabasePath = path.join(directory, 'primogem-log.sqlite')
  const databasePath = path.join(directory, 'data.sqlite')
  const backupDirectory = path.join(directory, 'backup')
  const logs = []
  const legacyDatabase = new Database(legacyDatabasePath)
  legacyDatabase.exec(`
    CREATE TABLE goals (name TEXT);
    INSERT INTO goals VALUES ('preserved through migration');
    CREATE TABLE app_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO app_metadata (key, value) VALUES ('application_version', '1.8.5');
  `)
  legacyDatabase.close()

  try {
    const migrated = await checkAndRecordVersion({
      version: '1.8.6',
      databasePath,
      legacyDatabasePath,
      backupDirectory,
      log: (message) => logs.push(message),
    })

    assert.ok(migrated.backupPath)
    assert.equal(migrated.migratedFrom, legacyDatabasePath)
    assert.equal(fs.existsSync(legacyDatabasePath), false)
    assert.equal(fs.existsSync(databasePath), true)
    assert.match(logs.join('\n'), /New version detected: 1\.8\.5 -> 1\.8\.6/)
    assert.match(logs.join('\n'), /Database filename migrated: primogem-log\.sqlite -> data\.sqlite/)

    const backup = new Database(migrated.backupPath, { readonly: true })
    assert.deepEqual(backup.prepare('SELECT name FROM goals').get(), { name: 'preserved through migration' })
    assert.deepEqual(backup.prepare("SELECT value FROM app_metadata WHERE key = 'application_version'").get(), { value: '1.8.5' })
    backup.close()

    const currentDatabase = new Database(databasePath, { readonly: true })
    assert.deepEqual(currentDatabase.prepare("SELECT value FROM app_metadata WHERE key = 'application_version'").get(), { value: '1.8.6' })
    assert.deepEqual(currentDatabase.prepare("SELECT value FROM app_metadata WHERE key = 'database_filename'").get(), { value: 'data.sqlite' })
    assert.deepEqual(currentDatabase.prepare("SELECT value FROM app_metadata WHERE key = 'database_filename_migrated_from'").get(), { value: 'primogem-log.sqlite' })
    currentDatabase.close()

    const subsequentStart = await checkAndRecordVersion({
      version: '1.8.6',
      databasePath,
      legacyDatabasePath,
      backupDirectory,
      log: (message) => logs.push(message),
    })
    assert.equal(subsequentStart.backupPath, undefined)
    assert.equal(subsequentStart.migratedFrom, undefined)
    assert.equal(fs.readdirSync(backupDirectory).length, 1)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test('records a fresh database version without creating a backup', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'paimon-version-'))

  try {
    const result = await checkAndRecordVersion({
      version: '1.8.4',
      databasePath: path.join(directory, 'data.sqlite'),
      backupDirectory: path.join(directory, 'backup'),
      log: () => {},
    })
    assert.equal(result.backupPath, undefined)
    assert.equal(fs.existsSync(path.join(directory, 'backup')), false)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})