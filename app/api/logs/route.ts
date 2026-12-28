import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { getDailyLogs } from '@/lib/daily-log-query'
import { isValidIsoDate } from '@/lib/versions'

export const runtime = 'nodejs'

function parseStrictInteger(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) ? value : Number.NaN
}

export async function GET() {
  return NextResponse.json(getDailyLogs(db), { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const date = typeof body?.date === 'string' ? body.date : ''
  const version = typeof body?.version === 'string' ? body.version.trim() : ''
  const primos = parseStrictInteger(body?.primos)
  const wishes = parseStrictInteger(body?.wishes)
  const pity = parseStrictInteger(body?.pity)
  const guaranteed = body?.guaranteed ? 1 : 0
  const capturingRadianceCounter = body?.capturingRadianceCounter === undefined ? 1 : parseStrictInteger(body.capturingRadianceCounter)
  const weaponPity = body?.weaponPity === undefined ? 0 : parseStrictInteger(body.weaponPity)
  const fatePoints = body?.fatePoints === undefined ? 0 : parseStrictInteger(body.fatePoints)
  const lightracePity = body?.lightracePity === undefined ? 0 : parseStrictInteger(body.lightracePity)
  const lightraceFatePoints = body?.lightraceFatePoints === undefined ? 0 : parseStrictInteger(body.lightraceFatePoints)

  if (!isValidIsoDate(date) || !version || !Number.isInteger(primos) || primos < 0 || !Number.isInteger(wishes) || wishes < 0 || !Number.isInteger(pity) || pity < 0 || pity > 89 || !Number.isInteger(capturingRadianceCounter) || capturingRadianceCounter < 0 || capturingRadianceCounter > 3 || !Number.isInteger(weaponPity) || weaponPity < 0 || weaponPity > 79 || ![0, 1].includes(fatePoints) || !Number.isInteger(lightracePity) || lightracePity < 0 || lightracePity > 89 || ![0, 1].includes(lightraceFatePoints)) {
    return NextResponse.json({ error: 'The log entry contains invalid data.' }, { status: 400 })
  }

  const result = db.prepare(`
    INSERT INTO daily_logs (log_date, game_version, primogems, direct_wishes, pity, guaranteed, capturing_radiance_counter, weapon_pity, fate_points, lightrace_pity, lightrace_fate_points)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(date, version, primos, wishes, pity, guaranteed, capturingRadianceCounter, weaponPity, fatePoints, lightracePity, lightraceFatePoints)

  const log = db.prepare(`
    SELECT id, log_date AS date, game_version AS version, primogems AS primos,
      direct_wishes AS wishes, pity, guaranteed,
      capturing_radiance_counter AS capturingRadianceCounter,
      weapon_pity AS weaponPity, fate_points AS fatePoints,
      weapon_path_name AS weaponPathName,
      lightrace_pity AS lightracePity, lightrace_fate_points AS lightraceFatePoints,
      lightrace_path_name AS lightracePathName
    FROM daily_logs
    WHERE id = ?
  `).get(result.lastInsertRowid)
  return NextResponse.json(log, { status: 201 })
}

export async function PATCH(request: Request) {
  const logId = Number(new URL(request.url).searchParams.get('id'))
  const body = await request.json().catch(() => null)
  const date = typeof body?.date === 'string' ? body.date : ''
  const version = typeof body?.version === 'string' ? body.version.trim() : ''
  const primos = parseStrictInteger(body?.primos)
  const wishes = parseStrictInteger(body?.wishes)
  const pity = parseStrictInteger(body?.pity)
  const guaranteed = body?.guaranteed ? 1 : 0
  const capturingRadianceCounter = parseStrictInteger(body?.capturingRadianceCounter)
  const weaponPity = parseStrictInteger(body?.weaponPity)
  const fatePoints = parseStrictInteger(body?.fatePoints)
  const lightracePity = parseStrictInteger(body?.lightracePity)
  const lightraceFatePoints = parseStrictInteger(body?.lightraceFatePoints)

  if (!Number.isInteger(logId) || logId <= 0) {
    return NextResponse.json({ error: 'A valid log entry ID is required.' }, { status: 400 })
  }
  if (!isValidIsoDate(date) || !version || !Number.isInteger(primos) || primos < 0 || !Number.isInteger(wishes) || wishes < 0 || !Number.isInteger(pity) || pity < 0 || pity > 89 || !Number.isInteger(capturingRadianceCounter) || capturingRadianceCounter < 0 || capturingRadianceCounter > 3 || !Number.isInteger(weaponPity) || weaponPity < 0 || weaponPity > 79 || ![0, 1].includes(fatePoints) || !Number.isInteger(lightracePity) || lightracePity < 0 || lightracePity > 89 || ![0, 1].includes(lightraceFatePoints)) {
    return NextResponse.json({ error: 'The log entry contains invalid data.' }, { status: 400 })
  }

  const existingLog = db.prepare('SELECT id FROM daily_logs WHERE id = ?').get(logId)
  if (!existingLog) return NextResponse.json({ error: 'Log entry not found.' }, { status: 404 })

  db.prepare(`
    UPDATE daily_logs
    SET log_date = ?, game_version = ?, primogems = ?, direct_wishes = ?, pity = ?,
      guaranteed = ?, capturing_radiance_guaranteed = 0, capturing_radiance_counter = ?, weapon_pity = ?, fate_points = ?,
      lightrace_pity = ?, lightrace_fate_points = ?
    WHERE id = ?
  `).run(date, version, primos, wishes, pity, guaranteed, capturingRadianceCounter, weaponPity, fatePoints, lightracePity, lightraceFatePoints, logId)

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
