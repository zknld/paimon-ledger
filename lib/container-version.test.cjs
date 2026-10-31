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
  const databasePath = path.join(directory, 'primogem-log.sqlite')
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

test('records a fresh database version without creating a backup', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'paimon-version-'))

  try {
    const result = await checkAndRecordVersion({
      version: '1.8.4',
      databasePath: path.join(directory, 'primogem-log.sqlite'),
      backupDirectory: path.join(directory, 'backup'),
      log: () => {},
    })
    assert.equal(result.backupPath, undefined)
    assert.equal(fs.existsSync(path.join(directory, 'backup')), false)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})