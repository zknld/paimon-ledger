import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { syncGoalCharacterCopies } from '@/lib/goal-characters'

export const runtime = 'nodejs'

function parseStrictInteger(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) ? value : Number.NaN
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const goalId = parseStrictInteger(body?.goalId)
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const constellations = body?.constellations === undefined ? 0 : parseStrictInteger(body.constellations)
  const currentConstellations = body?.currentConstellations == null ? null : parseStrictInteger(body.currentConstellations)
  const releaseVersion = typeof body?.releaseVersion === 'string' ? body.releaseVersion.trim() : null

  if (!Number.isInteger(goalId) || goalId <= 0 || !name || !Number.isInteger(constellations) || constellations < 0 || constellations > 6 || (currentConstellations !== null && (!Number.isInteger(currentConstellations) || currentConstellations < 0 || currentConstellations > 6))) {
    return NextResponse.json({ error: 'The character needs a name and a valid constellation count.' }, { status: 400 })
  }

  const goalExists = db.prepare('SELECT id FROM goals WHERE id = ?').get(goalId)
  if (!goalExists) {
    return NextResponse.json({ error: 'Goal not found.' }, { status: 404 })
  }

  const result = db.transaction(() => {
    const inserted = db.prepare(`
      INSERT INTO goal_characters (goal_id, name, constellations, current_constellations, release_version)
      VALUES (?, ?, ?, ?, ?)
    `).run(goalId, name, constellations, currentConstellations, releaseVersion || null)
    syncGoalCharacterCopies(db, goalId)
    return inserted
  })()

  const character = db.prepare(`
    SELECT id, name, constellations, current_constellations AS currentConstellations,
      release_version AS releaseVersion
    FROM goal_characters
    WHERE id = ?
  `).get(result.lastInsertRowid)

  return NextResponse.json(character, { status: 201 })
}

export async function PATCH(request: Request) {
  const characterId = Number(new URL(request.url).searchParams.get('id'))
  const body = await request.json().catch(() => null)
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const constellations = parseStrictInteger(body?.constellations)
  const currentConstellations = body?.currentConstellations == null ? null : parseStrictInteger(body.currentConstellations)
  const releaseVersion = typeof body?.releaseVersion === 'string' ? body.releaseVersion.trim() : null

  if (!Number.isInteger(characterId) || characterId <= 0 || !name || !Number.isInteger(constellations) || constellations < 0 || constellations > 6 || (currentConstellations !== null && (!Number.isInteger(currentConstellations) || currentConstellations < 0 || currentConstellations > 6))) {
    return NextResponse.json({ error: 'The character contains invalid data.' }, { status: 400 })
  }

  const existing = db.prepare('SELECT goal_id AS goalId FROM goal_characters WHERE id = ?').get(characterId) as { goalId: number } | undefined
  if (!existing) return NextResponse.json({ error: 'Character not found.' }, { status: 404 })

  const result = db.transaction(() => {
    const updated = db.prepare(`
      UPDATE goal_characters
      SET name = ?, constellations = ?, current_constellations = ?, release_version = ?
      WHERE id = ?
    `).run(name, constellations, currentConstellations, releaseVersion || null, characterId)
    syncGoalCharacterCopies(db, existing.goalId)
    return updated
  })()

  if (!result.changes) return NextResponse.json({ error: 'Character not found.' }, { status: 404 })
  return NextResponse.json({ id: characterId, name, constellations, currentConstellations, releaseVersion: releaseVersion || null })
}

export async function DELETE(request: Request) {
  const characterId = Number(new URL(request.url).searchParams.get('id'))
  if (!Number.isInteger(characterId) || characterId <= 0) return NextResponse.json({ error: 'A valid character ID is required.' }, { status: 400 })
  const existing = db.prepare('SELECT goal_id AS goalId FROM goal_characters WHERE id = ?').get(characterId) as { goalId: number } | undefined
  if (existing) {
    db.transaction(() => {
      db.prepare('DELETE FROM goal_characters WHERE id = ?').run(characterId)
      syncGoalCharacterCopies(db, existing.goalId)
    })()
  }
  return new Response(null, { status: 204 })
}
