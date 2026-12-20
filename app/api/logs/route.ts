import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { getDailyLogs } from '@/lib/daily-log-query'
import { isValidIsoDate } from '@/lib/versions'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  const goalIdParam = new URL(request.url).searchParams.get('goalId')
  if (goalIdParam === null) return NextResponse.json(getDailyLogs(db))

  const goalId = Number(goalIdParam)
  if (!Number.isInteger(goalId) || goalId <= 0) {
    return NextResponse.json({ error: 'A valid goal ID is required.' }, { status: 400 })
  }
  return NextResponse.json(getDailyLogs(db, goalId))
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const goalId = Number(body?.goalId)
  const date = typeof body?.date === 'string' ? body.date : ''
  const version = typeof body?.version === 'string' ? body.version.trim() : ''
  const primos = Number(body?.primos)
  const wishes = Number(body?.wishes)
  const pity = Number(body?.pity)
  const guaranteed = body?.guaranteed ? 1 : 0
  const capturingRadianceCounter = Number(body?.capturingRadianceCounter ?? 1)
  const weaponPity = Number(body?.weaponPity ?? 0)
  const fatePoints = Number(body?.fatePoints ?? 0)
  const lightracePity = Number(body?.lightracePity ?? 0)
  const lightraceFatePoints = Number(body?.lightraceFatePoints ?? 0)

  if (!Number.isInteger(goalId) || goalId <= 0 || !isValidIsoDate(date) || !version || !Number.isInteger(primos) || primos < 0 || !Number.isInteger(wishes) || wishes < 0 || !Number.isInteger(pity) || pity < 0 || pity > 89 || !Number.isInteger(capturingRadianceCounter) || capturingRadianceCounter < 1 || capturingRadianceCounter > 3 || !Number.isInteger(weaponPity) || weaponPity < 0 || weaponPity > 79 || ![0, 1].includes(fatePoints) || !Number.isInteger(lightracePity) || lightracePity < 0 || lightracePity > 89 || ![0, 1].includes(lightraceFatePoints)) {
    return NextResponse.json({ error: 'The log entry contains invalid data.' }, { status: 400 })
  }

  const goal = db.prepare("SELECT status, target_weapon_name AS weaponPathName, target_lightrace_name AS lightracePathName FROM goals WHERE id = ?").get(goalId) as { status: string; weaponPathName: string | null; lightracePathName: string | null } | undefined
  if (!goal) return NextResponse.json({ error: 'Goal not found.' }, { status: 404 })
  if (goal.status !== 'active') return NextResponse.json({ error: 'Activate this goal before adding new daily entries.' }, { status: 409 })

  try {
    const result = db.prepare(`
      INSERT INTO daily_logs (goal_id, log_date, game_version, primogems, direct_wishes, pity, guaranteed, capturing_radiance_counter, weapon_pity, fate_points, weapon_path_name, lightrace_pity, lightrace_fate_points, lightrace_path_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(goalId, date, version, primos, wishes, pity, guaranteed, capturingRadianceCounter, weaponPity, fatePoints, goal.weaponPathName, lightracePity, lightraceFatePoints, goal.lightracePathName)

    const log = db.prepare(`
      SELECT daily_logs.id, daily_logs.goal_id AS goalId, goals.name AS goalName,
        daily_logs.log_date AS date, daily_logs.game_version AS version,
        daily_logs.primogems AS primos, daily_logs.direct_wishes AS wishes,
        daily_logs.pity, daily_logs.guaranteed,
        daily_logs.capturing_radiance_counter AS capturingRadianceCounter,
        daily_logs.weapon_pity AS weaponPity, daily_logs.fate_points AS fatePoints,
        daily_logs.weapon_path_name AS weaponPathName,
        daily_logs.lightrace_pity AS lightracePity, daily_logs.lightrace_fate_points AS lightraceFatePoints,
        daily_logs.lightrace_path_name AS lightracePathName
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

export async function PATCH(request: Request) {
  const logId = Number(new URL(request.url).searchParams.get('id'))
  const body = await request.json().catch(() => null)
  const date = typeof body?.date === 'string' ? body.date : ''
  const version = typeof body?.version === 'string' ? body.version.trim() : ''
  const primos = Number(body?.primos)
  const wishes = Number(body?.wishes)
  const pity = Number(body?.pity)
  const guaranteed = body?.guaranteed ? 1 : 0
  const capturingRadianceCounter = Number(body?.capturingRadianceCounter)
  const weaponPity = Number(body?.weaponPity)
  const fatePoints = Number(body?.fatePoints)
  const lightracePity = Number(body?.lightracePity)
  const lightraceFatePoints = Number(body?.lightraceFatePoints)

  if (!Number.isInteger(logId) || logId <= 0) {
    return NextResponse.json({ error: 'A valid log entry ID is required.' }, { status: 400 })
  }
  if (!isValidIsoDate(date) || !version || !Number.isInteger(primos) || primos < 0 || !Number.isInteger(wishes) || wishes < 0 || !Number.isInteger(pity) || pity < 0 || pity > 89 || !Number.isInteger(capturingRadianceCounter) || capturingRadianceCounter < 1 || capturingRadianceCounter > 3 || !Number.isInteger(weaponPity) || weaponPity < 0 || weaponPity > 79 || ![0, 1].includes(fatePoints) || !Number.isInteger(lightracePity) || lightracePity < 0 || lightracePity > 89 || ![0, 1].includes(lightraceFatePoints)) {
    return NextResponse.json({ error: 'The log entry contains invalid data.' }, { status: 400 })
  }

  const existingLog = db.prepare('SELECT id FROM daily_logs WHERE id = ?').get(logId)
  if (!existingLog) return NextResponse.json({ error: 'Log entry not found.' }, { status: 404 })

  try {
    db.prepare(`
      UPDATE daily_logs
      SET log_date = ?, game_version = ?, primogems = ?, direct_wishes = ?, pity = ?,
        guaranteed = ?, capturing_radiance_guaranteed = 0, capturing_radiance_counter = ?, weapon_pity = ?, fate_points = ?,
        lightrace_pity = ?, lightrace_fate_points = ?
      WHERE id = ?
    `).run(date, version, primos, wishes, pity, guaranteed, capturingRadianceCounter, weaponPity, fatePoints, lightracePity, lightraceFatePoints, logId)
  } catch (error) {
    if (error instanceof Error && error.message.includes('UNIQUE constraint failed')) {
      return NextResponse.json({ error: 'A log entry already exists for this goal on that date.' }, { status: 409 })
    }
    throw error
  }

  return new NextResponse(null, { status: 204 })
}

export async function DELETE(request: Request) {
  const logId = Number(new URL(request.url).searchParams.get('id'))

  if (!Number.isInteger(logId) || logId <= 0) {
    return NextResponse.json({ error: 'A valid log entry ID is required.' }, { status: 400 })
  }

  db.prepare('DELETE FROM daily_logs WHERE id = ?').run(logId)
  return new NextResponse(null, { status: 204 })
}
