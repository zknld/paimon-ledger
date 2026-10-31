const fs = require('node:fs')
const path = require('node:path')
const Database = require('better-sqlite3')

function getConfiguredVersion(contents) {
  const versionLine = contents.split(/\r?\n/).find((line) => {
    const separator = line.indexOf('=')
    return separator >= 0 && line.slice(0, separator).trim() === 'VERSION'
  })
  if (!versionLine) return ''

  return versionLine
    .slice(versionLine.indexOf('=') + 1)
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
}

function resolveApplicationVersion({ env = process.env, envFile = '/app/SPARKLE.ENV' } = {}) {
  try {
    const configuredVersion = getConfiguredVersion(fs.readFileSync(envFile, 'utf8'))
    if (configuredVersion) return configuredVersion
  } catch {
    // Custom runtime images may not include the version file.
  }

  return env.APP_VERSION || 'dev'
}

async function checkAndRecordVersion({ version, databasePath, backupDirectory, log = console.log }) {
  if (!version || !version.trim()) throw new Error('The application version is empty.')

  const databaseExisted = fs.existsSync(databasePath)
  const database = new Database(databasePath)

  try {
    const metadataTableExists = database.prepare(`
      SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'app_metadata'
    `).get()
    const previousRecord = metadataTableExists
      ? database.prepare('SELECT value FROM app_metadata WHERE key = ?').get('application_version')
      : undefined
    const previousVersion = previousRecord?.value
    const needsBackup = previousVersion ? previousVersion !== version : databaseExisted
    let backupPath

    if (previousVersion && previousVersion !== version) {
      log(`New version detected: ${previousVersion} -> ${version}. Creating a backup before startup.`)
    } else if (!previousVersion && databaseExisted) {
      log(`No previous application version recorded. Creating a safety backup before recording ${version}.`)
    }

    if (needsBackup) {
      fs.mkdirSync(backupDirectory, { recursive: true })
      const safePreviousVersion = (previousVersion || 'unknown').replace(/[^a-zA-Z0-9._-]+/g, '-')
      const safeCurrentVersion = version.replace(/[^a-zA-Z0-9._-]+/g, '-')
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
      backupPath = path.join(
        backupDirectory,
        `primogem-log-${safePreviousVersion}-to-${safeCurrentVersion}-${timestamp}-${process.pid}.sqlite`,
      )
      await database.backup(backupPath)
      log(`Database backup created: ${backupPath}`)
    }

    database.transaction(() => {
      database.exec(`
        CREATE TABLE IF NOT EXISTS app_metadata (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `)
      database.prepare(`
        INSERT INTO app_metadata (key, value)
        VALUES ('application_version', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
      `).run(version)
    })()

    if (!previousVersion) log(`Recorded initial application version: ${version}.`)
    else if (previousVersion === version) log(`Application version ${version} is unchanged.`)
    else log(`Recorded application version: ${version}.`)

    return { previousVersion, version, backupPath }
  } finally {
    database.close()
  }
}

async function main() {
  const version = resolveApplicationVersion()
  await checkAndRecordVersion({
    version,
    databasePath: '/app/data/primogem-log.sqlite',
    backupDirectory: '/backup',
    log: (message) => console.log(`[Paimon Ledger] ${message}`),
  })
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[Paimon Ledger] Version check failed; refusing to start: ${error.message}`)
    process.exitCode = 1
  })
}

module.exports = { checkAndRecordVersion, getConfiguredVersion, resolveApplicationVersion }