import { NextResponse } from 'next/server'
import db from '@/lib/db'

export const runtime = 'nodejs'

type BackupCharacter = {
  name: string
  constellations: number
  releaseVersion: string | null
}

type BackupGoal = {
  name: string
  targetWishes: number
  targetCharacterCopies: number
  targetVersion: string | null
  status: 'active' | 'archived' | 'completed'
  characters: BackupCharacter[]
  logs: Array<{
    date: string
    version: string
    primos: number
    wishes: number
    pity: number
    guaranteed: boolean
  }>
}

function readBackup() {
  const goals = db.prepare(`
    SELECT id, name, target_wishes AS targetWishes,
      target_character_copies AS targetCharacterCopies,
      target_version AS targetVersion, status
    FROM goals
    ORDER BY id
  `).all() as Array<BackupGoal & { id: number }>

  return {
    format: 'primometa.backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    goals: goals.map(({ id, ...goal }) => ({
      ...goal,
      characters: db.prepare(`
        SELECT name, constellations, release_version AS releaseVersion
        FROM goal_characters
        WHERE goal_id = ?
        ORDER BY id
      `).all(id),
      logs: db.prepare(`
        SELECT log_date AS date, game_version AS version, primogems AS primos,
          direct_wishes AS wishes, pity, guaranteed
        FROM daily_logs
        WHERE goal_id = ?
        ORDER BY log_date, id
      `).all(id),
    })),
  }
}

export async function GET() {
  return NextResponse.json(readBackup())
}

export async function POST(request: Request) {
  const payload = await request.json().catch(() => null) as { goals?: unknown } | null
  if (!payload || !Array.isArray(payload.goals)) {
    return NextResponse.json({ error: 'The file does not have a valid backup format.' }, { status: 400 })
  }

  const goals = payload.goals as BackupGoal[]
  const valid = goals.every((goal) => (
    typeof goal.name === 'string' && goal.name.trim() &&
    Number.isInteger(goal.targetWishes) && goal.targetWishes > 0 &&
    Number.isInteger(goal.targetCharacterCopies) && goal.targetCharacterCopies >= 0 &&
    ['active', 'archived', 'completed'].includes(goal.status) &&
    Array.isArray(goal.characters) && Array.isArray(goal.logs)
  ))
  if (!valid || goals.filter((goal) => goal.status === 'active').length > 1) {
    return NextResponse.json({ error: 'The backup contains invalid goals.' }, { status: 400 })
  }

  try {
    const importBackup = db.transaction(() => {
      db.prepare('DELETE FROM goals').run()
      const insertGoal = db.prepare(`
        INSERT INTO goals (name, target_wishes, target_character_copies, target_version, status)
        VALUES (?, ?, ?, ?, ?)
      `)
      const insertCharacter = db.prepare(`
        INSERT INTO goal_characters (goal_id, name, constellations, release_version)
        VALUES (?, ?, ?, ?)
      `)
      const insertLog = db.prepare(`
        INSERT INTO daily_logs (goal_id, log_date, game_version, primogems, direct_wishes, pity, guaranteed)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)

      for (const goal of goals) {
        const result = insertGoal.run(goal.name.trim(), goal.targetWishes, goal.targetCharacterCopies, goal.targetVersion || null, goal.status)
        for (const character of goal.characters) {
          if (typeof character.name !== 'string' || !Number.isInteger(character.constellations) || character.constellations < 0 || character.constellations > 6) throw new Error('INVALID_BACKUP')
          insertCharacter.run(result.lastInsertRowid, character.name.trim(), character.constellations, character.releaseVersion || null)
        }
        for (const log of goal.logs) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(log.date) || typeof log.version !== 'string' || !Number.isInteger(log.primos) || log.primos < 0 || !Number.isInteger(log.wishes) || log.wishes < 0 || !Number.isInteger(log.pity) || log.pity < 0 || log.pity > 89) throw new Error('INVALID_BACKUP')
          insertLog.run(result.lastInsertRowid, log.date, log.version, log.primos, log.wishes, log.pity, log.guaranteed ? 1 : 0)
        }
      }
    })
    importBackup()
    return NextResponse.json({ imported: goals.length })
  } catch {
    return NextResponse.json({ error: 'The backup could not be imported. Your existing data has been preserved.' }, { status: 400 })
  }
}

export async function DELETE() {
  db.transaction(() => {
    db.prepare('DELETE FROM goals').run()
  })()
  return new Response(null, { status: 204 })
}
