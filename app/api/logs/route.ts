import { NextResponse } from 'next/server'
import db from '@/lib/db'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  const goalIdParam = new URL(request.url).searchParams.get('goalId')
  const goalId = Number(goalIdParam)

  const logs = goalIdParam === null
    ? db.prepare(`
      SELECT daily_logs.id, daily_logs.goal_id AS goalId, goals.name AS goalName,
        daily_logs.log_date AS date, daily_logs.game_version AS version,
        daily_logs.primogems AS primos, daily_logs.direct_wishes AS wishes,
        daily_logs.pity, daily_logs.guaranteed
      FROM daily_logs
      JOIN goals ON goals.id = daily_logs.goal_id
      ORDER BY daily_logs.log_date DESC, daily_logs.id DESC
    `).all()
    : db.prepare(`
      SELECT daily_logs.id, daily_logs.goal_id AS goalId, goals.name AS goalName,
        daily_logs.log_date AS date, daily_logs.game_version AS version,
        daily_logs.primogems AS primos, daily_logs.direct_wishes AS wishes,
        daily_logs.pity, daily_logs.guaranteed
      FROM daily_logs
      JOIN goals ON goals.id = daily_logs.goal_id
      WHERE daily_logs.goal_id = ?
      ORDER BY daily_logs.log_date DESC, daily_logs.id DESC
    `).all(goalId)

  return NextResponse.json(logs)
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const goalId = Number(body?.goalId)
  const date = typeof body?.date === 'string' ? body.date : ''
  const version = typeof body?.version === 'string' ? body.version : ''
  const primos = Number(body?.primos)
  const wishes = Number(body?.wishes)
  const pity = Number(body?.pity)
  const guaranteed = body?.guaranteed ? 1 : 0

  if (!Number.isInteger(goalId) || goalId <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !version || !Number.isInteger(primos) || primos < 0 || !Number.isInteger(wishes) || wishes < 0 || !Number.isInteger(pity) || pity < 0 || pity > 89) {
    return NextResponse.json({ error: 'The log entry contains invalid data.' }, { status: 400 })
  }

  const goal = db.prepare("SELECT status FROM goals WHERE id = ?").get(goalId) as { status: string } | undefined
  if (!goal) return NextResponse.json({ error: 'Goal not found.' }, { status: 404 })
  if (goal.status !== 'active') return NextResponse.json({ error: 'Activate this goal before adding new daily entries.' }, { status: 409 })

  try {
    const result = db.prepare(`
      INSERT INTO daily_logs (goal_id, log_date, game_version, primogems, direct_wishes, pity, guaranteed)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(goalId, date, version, primos, wishes, pity, guaranteed)

    const log = db.prepare(`
      SELECT daily_logs.id, daily_logs.goal_id AS goalId, goals.name AS goalName,
        daily_logs.log_date AS date, daily_logs.game_version AS version,
        daily_logs.primogems AS primos, daily_logs.direct_wishes AS wishes,
        daily_logs.pity, daily_logs.guaranteed
      FROM daily_logs
      JOIN goals ON goals.id = daily_logs.goal_id
      WHERE daily_logs.id = ?
    `).get(result.lastInsertRowid)

    return NextResponse.json(log, { status: 201 })
  } catch (error) {
    if (error instanceof Error && error.message.includes('UNIQUE constraint failed')) {
      return NextResponse.json({ error: 'A log entry already exists for this goal on that date.' }, { status: 409 })
    }
    throw error
  }
}

export async function DELETE(request: Request) {
  const logId = Number(new URL(request.url).searchParams.get('id'))

  if (!Number.isInteger(logId) || logId <= 0) {
    return NextResponse.json({ error: 'A valid log entry ID is required.' }, { status: 400 })
  }

  db.prepare('DELETE FROM daily_logs WHERE id = ?').run(logId)
  return new NextResponse(null, { status: 204 })
}
