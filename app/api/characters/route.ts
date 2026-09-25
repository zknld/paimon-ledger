import { NextResponse } from 'next/server'
import db from '@/lib/db'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const goalId = Number(body?.goalId)
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const constellations = Number(body?.constellations ?? 0)
  const releaseVersion = typeof body?.releaseVersion === 'string' ? body.releaseVersion.trim() : null

  if (!Number.isInteger(goalId) || goalId <= 0 || !name || !Number.isInteger(constellations) || constellations < 0 || constellations > 6) {
    return NextResponse.json({ error: 'The character needs a name and a valid constellation count.' }, { status: 400 })
  }

  const result = db.prepare(`
    INSERT INTO goal_characters (goal_id, name, constellations, release_version)
    VALUES (?, ?, ?, ?)
  `).run(goalId, name, constellations, releaseVersion || null)

  const character = db.prepare(`
    SELECT id, name, constellations, release_version AS releaseVersion
    FROM goal_characters
    WHERE id = ?
  `).get(result.lastInsertRowid)

  return NextResponse.json(character, { status: 201 })
}

export async function PATCH(request: Request) {
  const characterId = Number(new URL(request.url).searchParams.get('id'))
  const body = await request.json().catch(() => null)
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const constellations = Number(body?.constellations)
  const releaseVersion = typeof body?.releaseVersion === 'string' ? body.releaseVersion.trim() : null

  if (!Number.isInteger(characterId) || characterId <= 0 || !name || !Number.isInteger(constellations) || constellations < 0 || constellations > 6) {
    return NextResponse.json({ error: 'The character contains invalid data.' }, { status: 400 })
  }

  const result = db.prepare(`
    UPDATE goal_characters
    SET name = ?, constellations = ?, release_version = ?
    WHERE id = ?
  `).run(name, constellations, releaseVersion || null, characterId)

  if (!result.changes) return NextResponse.json({ error: 'Character not found.' }, { status: 404 })
  return NextResponse.json({ id: characterId, name, constellations, releaseVersion: releaseVersion || null })
}

export async function DELETE(request: Request) {
  const characterId = Number(new URL(request.url).searchParams.get('id'))
  if (!Number.isInteger(characterId) || characterId <= 0) return NextResponse.json({ error: 'A valid character ID is required.' }, { status: 400 })
  db.prepare('DELETE FROM goal_characters WHERE id = ?').run(characterId)
  return new Response(null, { status: 204 })
}
