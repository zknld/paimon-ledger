import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { getGoalCharacterCopies, parseGoalCharacters, replaceGoalCharacters, syncGoalCharacterCopies, type GoalCharacterInput } from '@/lib/goal-characters'

export const runtime = 'nodejs'

function parseStrictInteger(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) ? value : Number.NaN
}

function getGoal(id: number) {
  const goal = db.prepare(`
    SELECT id, name, target_wishes AS targetWishes, target_character_copies AS targetCharacterCopies,
      target_weapon_copies AS targetWeaponCopies, target_weapon_name AS targetWeaponName,
      target_lightrace_copies AS targetLightraceCopies, target_lightrace_name AS targetLightraceName,
      target_version AS targetVersion, status, created_at AS createdAt
    FROM goals
    WHERE id = ?
  `).get(id) as Record<string, unknown> | undefined
  if (!goal) return undefined
  const characters = db.prepare(`
    SELECT id, name, constellations, current_constellations AS currentConstellations,
      release_version AS releaseVersion
    FROM goal_characters
    WHERE goal_id = ?
    ORDER BY id
  `).all(id) as GoalCharacterInput[]
  const targetCharacterCopies = characters.length > 0
    ? getGoalCharacterCopies(characters)
    : goal.targetCharacterCopies
  return { ...goal, targetCharacterCopies, characters }
}

export async function GET() {
  const goals = db.prepare(`
    SELECT id, name, target_wishes AS targetWishes, target_character_copies AS targetCharacterCopies,
      target_weapon_copies AS targetWeaponCopies, target_weapon_name AS targetWeaponName,
      target_lightrace_copies AS targetLightraceCopies, target_lightrace_name AS targetLightraceName,
      target_version AS targetVersion, status, created_at AS createdAt
    FROM goals
    ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END, created_at DESC
  `).all()

  return NextResponse.json((goals as Array<{ id: number }>).map((goal) => getGoal(goal.id)))
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const targetWishes = parseStrictInteger(body?.targetWishes)
  const requestedCharacterCopies = body?.targetCharacterCopies === undefined ? undefined : parseStrictInteger(body.targetCharacterCopies)
  const targetWeaponCopies = body?.targetWeaponCopies === undefined ? 0 : parseStrictInteger(body.targetWeaponCopies)
  const targetWeaponName = typeof body?.targetWeaponName === 'string' ? body.targetWeaponName.trim() || null : null
  const targetLightraceCopies = body?.targetLightraceCopies === undefined ? 0 : parseStrictInteger(body.targetLightraceCopies)
  const targetLightraceName = typeof body?.targetLightraceName === 'string' ? body.targetLightraceName.trim() || null : null
  const targetVersion = typeof body?.targetVersion === 'string' ? body.targetVersion.trim() : null
  const validCharacters = body?.characters === undefined ? [] : parseGoalCharacters(body.characters)
  const targetCharacterCopies = requestedCharacterCopies ?? (validCharacters ? getGoalCharacterCopies(validCharacters) : undefined)

  if (!name || !Number.isInteger(targetWishes) || targetWishes <= 0 || targetCharacterCopies === undefined || !Number.isInteger(targetCharacterCopies) || targetCharacterCopies < 0 || !Number.isInteger(targetWeaponCopies) || targetWeaponCopies < 0 || !Number.isInteger(targetLightraceCopies) || targetLightraceCopies < 0 || !validCharacters) {
    return NextResponse.json({ error: 'The goal needs a name and a valid wish target.' }, { status: 400 })
  }
  if (targetWeaponCopies > 0 && !targetWeaponName) {
    return NextResponse.json({ error: 'Enter a weapon name when weapon copies are greater than 0.' }, { status: 400 })
  }
  if (targetLightraceCopies > 0 && !targetLightraceName) {
    return NextResponse.json({ error: 'Enter a Lightrace target name when copies are greater than 0.' }, { status: 400 })
  }

  const createGoal = db.transaction(() => {
    db.prepare("UPDATE goals SET status = 'archived' WHERE status = 'active'").run()
    const result = db.prepare(`
        INSERT INTO goals (name, target_wishes, target_character_copies, target_weapon_copies, target_weapon_name, target_lightrace_copies, target_lightrace_name, target_version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(name, targetWishes, targetCharacterCopies, targetWeaponCopies, targetWeaponName, targetLightraceCopies, targetLightraceName, targetVersion || null)
    const insertCharacter = db.prepare(`
      INSERT INTO goal_characters (goal_id, name, constellations, current_constellations, release_version)
      VALUES (?, ?, ?, ?, ?)
    `)
    for (const character of validCharacters) {
      insertCharacter.run(result.lastInsertRowid, character.name, character.constellations, character.currentConstellations, character.releaseVersion)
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
  const hasStatus = Object.prototype.hasOwnProperty.call(body, 'status')
  const requestedStatus = hasStatus && typeof body.status === 'string' ? body.status : undefined
  const validStatuses = ['active', 'archived', 'completed'] as const
  const isValidStatus = requestedStatus !== undefined && validStatuses.includes(requestedStatus as typeof validStatuses[number])
  const hasName = Object.prototype.hasOwnProperty.call(body, 'name')
  const name = hasName ? (typeof body.name === 'string' ? body.name.trim() : '') : undefined
  const targetWishes = body.targetWishes === undefined ? undefined : parseStrictInteger(body.targetWishes)
  const targetWeaponCopies = body.targetWeaponCopies === undefined ? undefined : parseStrictInteger(body.targetWeaponCopies)
  const targetWeaponName = body.targetWeaponName === undefined ? undefined : typeof body.targetWeaponName === 'string' ? body.targetWeaponName.trim() || null : null
  const targetLightraceCopies = body.targetLightraceCopies === undefined ? undefined : parseStrictInteger(body.targetLightraceCopies)
  const targetLightraceName = body.targetLightraceName === undefined ? undefined : typeof body.targetLightraceName === 'string' ? body.targetLightraceName.trim() || null : null
  const hasCharacters = Object.prototype.hasOwnProperty.call(body, 'characters')
  const validCharacters = hasCharacters ? parseGoalCharacters(body.characters) : undefined
  const requestedCharacterCopies = body.targetCharacterCopies === undefined ? undefined : parseStrictInteger(body.targetCharacterCopies)
  const targetCharacterCopies = requestedCharacterCopies ?? (validCharacters ? getGoalCharacterCopies(validCharacters) : undefined)
  const targetVersion = body.targetVersion === null ? null : typeof body.targetVersion === 'string' ? body.targetVersion.trim() || null : undefined

  if (!isActivation && ((hasStatus && !isValidStatus) || (hasName && !name) || (targetWishes !== undefined && (!Number.isInteger(targetWishes) || targetWishes <= 0)) || (targetCharacterCopies !== undefined && (!Number.isInteger(targetCharacterCopies) || targetCharacterCopies < 0)) || (targetWeaponCopies !== undefined && (!Number.isInteger(targetWeaponCopies) || targetWeaponCopies < 0)) || (targetLightraceCopies !== undefined && (!Number.isInteger(targetLightraceCopies) || targetLightraceCopies < 0)) || (hasCharacters && !validCharacters))) {
    return NextResponse.json({ error: 'The goal contains invalid data.' }, { status: 400 })
  }

  let validationError: string | null = null
  const goal = db.transaction(() => {
    const isStatusOnly = hasStatus && isValidStatus && Object.keys(body).length === 1
    if (isActivation || isStatusOnly) {
      const existing = db.prepare('SELECT id FROM goals WHERE id = ?').get(goalId)
      if (!existing) return undefined
      if (isActivation || requestedStatus === 'active') {
        db.prepare("UPDATE goals SET status = 'archived' WHERE status = 'active' AND id != ?").run(goalId)
        db.prepare("UPDATE goals SET status = 'active', completed_at = NULL WHERE id = ?").run(goalId)
      } else if (requestedStatus === 'completed') {
        db.prepare("UPDATE goals SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = ?").run(goalId)
      } else {
        db.prepare("UPDATE goals SET status = ?, completed_at = NULL WHERE id = ?").run(requestedStatus, goalId)
      }
    } else {
      const current = db.prepare('SELECT name, target_wishes AS targetWishes, target_character_copies AS targetCharacterCopies, target_weapon_copies AS targetWeaponCopies, target_weapon_name AS targetWeaponName, target_lightrace_copies AS targetLightraceCopies, target_lightrace_name AS targetLightraceName, target_version AS targetVersion FROM goals WHERE id = ?').get(goalId) as { name: string; targetWishes: number; targetCharacterCopies: number; targetWeaponCopies: number; targetWeaponName: string | null; targetLightraceCopies: number; targetLightraceName: string | null; targetVersion: string | null } | undefined
      if (!current) return undefined
      const nextWeaponCopies = targetWeaponCopies ?? current.targetWeaponCopies
      const nextWeaponName = targetWeaponName === undefined ? current.targetWeaponName : targetWeaponName
      const nextLightraceCopies = targetLightraceCopies ?? current.targetLightraceCopies
      const nextLightraceName = targetLightraceName === undefined ? current.targetLightraceName : targetLightraceName
      if (nextWeaponCopies > 0 && !nextWeaponName) {
        validationError = 'Enter a weapon name when weapon copies are greater than 0.'
        return undefined
      }
      if (nextLightraceCopies > 0 && !nextLightraceName) {
        validationError = 'Enter a Lightrace target name when copies are greater than 0.'
        return undefined
      }
      db.prepare(`
        UPDATE goals
        SET name = ?, target_wishes = ?, target_character_copies = ?, target_weapon_copies = ?, target_weapon_name = ?, target_lightrace_copies = ?, target_lightrace_name = ?, target_version = ?
        WHERE id = ?
      `).run(name ?? current.name, targetWishes ?? current.targetWishes, targetCharacterCopies ?? current.targetCharacterCopies, nextWeaponCopies, nextWeaponName, nextLightraceCopies, nextLightraceName, targetVersion === undefined ? current.targetVersion : targetVersion, goalId)

      if (hasCharacters && validCharacters) {
        replaceGoalCharacters(db, goalId, validCharacters)
      } else if (requestedCharacterCopies !== undefined) {
        syncGoalCharacterCopies(db, goalId)
      }

      if (hasStatus && isValidStatus) {
        if (requestedStatus === 'active') {
          db.prepare("UPDATE goals SET status = 'archived' WHERE status = 'active' AND id != ?").run(goalId)
          db.prepare("UPDATE goals SET status = 'active', completed_at = NULL WHERE id = ?").run(goalId)
        } else if (requestedStatus === 'completed') {
          db.prepare("UPDATE goals SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = ?").run(goalId)
        } else {
          db.prepare("UPDATE goals SET status = ?, completed_at = NULL WHERE id = ?").run(requestedStatus, goalId)
        }
      }
    }
    return getGoal(goalId)
  })()

  if (validationError) return NextResponse.json({ error: validationError }, { status: 400 })
  if (!goal) return NextResponse.json({ error: 'Goal not found.' }, { status: 404 })
  return NextResponse.json(goal)
}

export async function DELETE(request: Request) {
  const goalId = Number(new URL(request.url).searchParams.get('id'))
  if (!Number.isInteger(goalId) || goalId <= 0) return NextResponse.json({ error: 'A valid goal ID is required.' }, { status: 400 })
  db.prepare('DELETE FROM goals WHERE id = ?').run(goalId)
  return new Response(null, { status: 204 })
}
