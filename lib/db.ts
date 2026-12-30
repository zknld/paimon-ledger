import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { migrateLedgerSchema } from '@/lib/db-migrations'

const dataDirectory = path.join(process.cwd(), 'data')
const databasePath = path.join(dataDirectory, 'data.sqlite')

fs.mkdirSync(dataDirectory, { recursive: true })

const db = new Database(databasePath)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')
db.exec(fs.readFileSync(path.join(process.cwd(), 'lib/schema.sql'), 'utf8'))
db.exec(`
	CREATE TABLE IF NOT EXISTS goal_characters (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
		name TEXT NOT NULL,
		constellations INTEGER NOT NULL DEFAULT 0 CHECK (constellations BETWEEN 0 AND 6),
		current_constellations INTEGER CHECK (current_constellations BETWEEN 0 AND 6),
		release_version TEXT,
		created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
	);
	CREATE INDEX IF NOT EXISTS idx_goal_characters_goal ON goal_characters(goal_id);
`)
migrateLedgerSchema(db)

export default db
