import { NextResponse } from 'next/server'
import db from '@/lib/db'

export const runtime = 'nodejs'

function getGoal(id: number) {
  const goal = db.prepare(`
    SELECT id, name, target_wishes AS targetWishes, target_character_copies AS targetCharacterCopies,
      target_version AS targetVersion, status, created_at AS createdAt
    FROM goals
    WHERE id = ?
  `).get(id) as Record<string, unknown> | undefined
  if (!goal) return undefined
  const characters = db.prepare(`
    SELECT id, name, constellations, release_version AS releaseVersion
    FROM goal_characters
    WHERE goal_id = ?
    ORDER BY id
  `).all(id)
  return { ...goal, characters }
}

export async function GET() {
  const goals = db.prepare(`
    SELECT id, name, target_wishes AS targetWishes, target_character_copies AS targetCharacterCopies,
      target_version AS targetVersion, status, created_at AS createdAt
    FROM goals
    ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END, created_at DESC
  `).all()

  return NextResponse.json((goals as Array<{ id: number }>).map((goal) => getGoal(goal.id)))
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const targetWishes = Number(body?.targetWishes)
  const requestedCharacterCopies = body?.targetCharacterCopies === undefined ? undefined : Number(body.targetCharacterCopies)
  const targetVersion = typeof body?.targetVersion === 'string' ? body.targetVersion.trim() : null
  const characters = Array.isArray(body?.characters) ? body.characters : []
  const validCharacters = characters.map((character: unknown) => {
    const item = character as Record<string, unknown>
    return {
      name: typeof item.name === 'string' ? item.name.trim() : '',
      constellations: Number(item.constellations ?? 0),
      releaseVersion: typeof item.releaseVersion === 'string' ? item.releaseVersion.trim() : null,
    }
  })

  const targetCharacterCopies = requestedCharacterCopies ?? validCharacters.reduce((total: number, character: { constellations: number }) => total + character.constellations + 1, 0)

  if (!name || !Number.isInteger(targetWishes) || targetWishes <= 0 || !Number.isInteger(targetCharacterCopies) || targetCharacterCopies < 0 || validCharacters.some((character: { name: string; constellations: number }) => !character.name || !Number.isInteger(character.constellations) || character.constellations < 0 || character.constellations > 6)) {
    return NextResponse.json({ error: 'The goal needs a name and a valid wish target.' }, { status: 400 })
  }

  const createGoal = db.transaction(() => {
    db.prepare("UPDATE goals SET status = 'archived' WHERE status = 'active'").run()
    const result = db.prepare(`
        INSERT INTO goals (name, target_wishes, target_character_copies, target_version)
        VALUES (?, ?, ?, ?)
      `).run(name, targetWishes, targetCharacterCopies, targetVersion || null)
    const insertCharacter = db.prepare(`
      INSERT INTO goal_characters (goal_id, name, constellations, release_version)
      VALUES (?, ?, ?, ?)
    `)
    for (const character of validCharacters) {
      insertCharacter.run(result.lastInsertRowid, character.name, character.constellations, character.releaseVersion || null)
    }
    return result
  })
  const result = createGoal()

  const goal = getGoal(Number(result.lastInsertRowid))

  return NextResponse.json(goal, { status: 201 })
}

export async function PATCH(request: Request) {
  const goalId = Number(new URL(request.url).searchParams.get('id'))

  if (!Number.isInteger(goalId) || goalId <= 0) {
    return NextResponse.json({ error: 'A valid goal ID is required.' }, { status: 400 })
  }

  const body = await request.json().catch(() => ({})) as Record<string, unknown>
  const isActivation = Object.keys(body).length === 0
  const name = typeof body.name === 'string' ? body.name.trim() : undefined
  const targetWishes = body.targetWishes === undefined ? undefined : Number(body.targetWishes)
  const targetCharacterCopies = body.targetCharacterCopies === undefined ? undefined : Number(body.targetCharacterCopies)
  const targetVersion = body.targetVersion === null ? null : typeof body.targetVersion === 'string' ? body.targetVersion.trim() || null : undefined

  if (!isActivation && (!name || (targetWishes !== undefined && (!Number.isInteger(targetWishes) || targetWishes <= 0)) || (targetCharacterCopies !== undefined && (!Number.isInteger(targetCharacterCopies) || targetCharacterCopies < 0)))) {
    return NextResponse.json({ error: 'The goal contains invalid data.' }, { status: 400 })
  }

  const goal = db.transaction(() => {
    if (isActivation) {
      db.prepare("UPDATE goals SET status = 'archived' WHERE status = 'active'").run()
      db.prepare("UPDATE goals SET status = 'active' WHERE id = ?").run(goalId)
    } else {
      const current = db.prepare('SELECT name, target_wishes AS targetWishes, target_character_copies AS targetCharacterCopies, target_version AS targetVersion FROM goals WHERE id = ?').get(goalId) as { name: string; targetWishes: number; targetCharacterCopies: number; targetVersion: string | null } | undefined
      if (!current) return undefined
      db.prepare(`
        UPDATE goals
        SET name = ?, target_wishes = ?, target_character_copies = ?, target_version = ?
        WHERE id = ?
      `).run(name ?? current.name, targetWishes ?? current.targetWishes, targetCharacterCopies ?? current.targetCharacterCopies, targetVersion === undefined ? current.targetVersion : targetVersion, goalId)
    }
    return getGoal(goalId)
  })()

  if (!goal) return NextResponse.json({ error: 'Goal not found.' }, { status: 404 })
  return NextResponse.json(goal)
}

export async function DELETE(request: Request) {
  const goalId = Number(new URL(request.url).searchParams.get('id'))
  if (!Number.isInteger(goalId) || goalId <= 0) return NextResponse.json({ error: 'A valid goal ID is required.' }, { status: 400 })
  db.prepare('DELETE FROM goals WHERE id = ?').run(goalId)
  return new Response(null, { status: 204 })
}
