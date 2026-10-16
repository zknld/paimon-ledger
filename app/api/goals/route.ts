import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { replaceGoalCharacters, syncGoalCharacterCopies, type GoalCharacterInput } from '@/lib/goal-characters'
import { getCharacterCopiesRequired } from '@/lib/calculations'

export const runtime = 'nodejs'

function parseCharacters(value: unknown): GoalCharacterInput[] | null {
  if (!Array.isArray(value)) return null

  const characters: GoalCharacterInput[] = []
  for (const character of value) {
    if (typeof character !== 'object' || character === null) return null
    const item = character as Record<string, unknown>
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    const constellations = Number(item.constellations ?? 0)
    const currentConstellations = item.currentConstellations == null ? null : Number(item.currentConstellations)
    const releaseVersion = typeof item.releaseVersion === 'string' ? item.releaseVersion.trim() || null : null
    if (!name || !Number.isInteger(constellations) || constellations < 0 || constellations > 6 || (currentConstellations !== null && (!Number.isInteger(currentConstellations) || currentConstellations < 0 || currentConstellations > 6))) return null
    characters.push({ name, constellations, currentConstellations, releaseVersion })
  }

  return characters
}

function getCharacterCopies(characters: GoalCharacterInput[]) {
  return characters.reduce((total, character) => total + getCharacterCopiesRequired(character.constellations, character.currentConstellations), 0)
}

function getGoal(id: number) {
  const goal = db.prepare(`
    SELECT id, name, target_wishes AS targetWishes, target_character_copies AS targetCharacterCopies,
      capturing_radiance_counter AS capturingRadianceCounter,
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
  `).all(id)
  const targetCharacterCopies = characters.length > 0
    ? syncGoalCharacterCopies(db, id)
    : goal.targetCharacterCopies
  return { ...goal, targetCharacterCopies, characters }
}

export async function GET() {
  const goals = db.prepare(`
    SELECT id, name, target_wishes AS targetWishes, target_character_copies AS targetCharacterCopies,
      capturing_radiance_counter AS capturingRadianceCounter,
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
  const targetWishes = Number(body?.targetWishes)
  const requestedCharacterCopies = body?.targetCharacterCopies === undefined ? undefined : Number(body.targetCharacterCopies)
  const capturingRadianceCounter = Number(body?.capturingRadianceCounter ?? 1)
  const targetWeaponCopies = Number(body?.targetWeaponCopies ?? 0)
  const targetWeaponName = typeof body?.targetWeaponName === 'string' ? body.targetWeaponName.trim() || null : null
  const targetLightraceCopies = Number(body?.targetLightraceCopies ?? 0)
  const targetLightraceName = typeof body?.targetLightraceName === 'string' ? body.targetLightraceName.trim() || null : null
  const targetVersion = typeof body?.targetVersion === 'string' ? body.targetVersion.trim() : null
  const validCharacters = body?.characters === undefined ? [] : parseCharacters(body.characters)
  const targetCharacterCopies = requestedCharacterCopies ?? (validCharacters ? getCharacterCopies(validCharacters) : undefined)

  if (!name || !Number.isInteger(targetWishes) || targetWishes <= 0 || targetCharacterCopies === undefined || !Number.isInteger(targetCharacterCopies) || targetCharacterCopies < 0 || !Number.isInteger(capturingRadianceCounter) || capturingRadianceCounter < 0 || capturingRadianceCounter > 3 || !Number.isInteger(targetWeaponCopies) || targetWeaponCopies < 0 || (targetWeaponCopies > 0 && !targetWeaponName) || !Number.isInteger(targetLightraceCopies) || targetLightraceCopies < 0 || (targetLightraceCopies > 0 && !targetLightraceName) || !validCharacters) {
    return NextResponse.json({ error: 'The goal needs a name and a valid wish target.' }, { status: 400 })
  }

  const createGoal = db.transaction(() => {
    db.prepare("UPDATE goals SET status = 'archived' WHERE status = 'active'").run()
    const result = db.prepare(`
        INSERT INTO goals (name, target_wishes, target_character_copies, capturing_radiance_counter, target_weapon_copies, target_weapon_name, target_lightrace_copies, target_lightrace_name, target_version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(name, targetWishes, targetCharacterCopies, capturingRadianceCounter, targetWeaponCopies, targetWeaponName, targetLightraceCopies, targetLightraceName, targetVersion || null)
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
  const name = typeof body.name === 'string' ? body.name.trim() : undefined
  const targetWishes = body.targetWishes === undefined ? undefined : Number(body.targetWishes)
  const targetWeaponCopies = body.targetWeaponCopies === undefined ? undefined : Number(body.targetWeaponCopies)
  const targetWeaponName = body.targetWeaponName === undefined ? undefined : typeof body.targetWeaponName === 'string' ? body.targetWeaponName.trim() || null : null
  const targetLightraceCopies = body.targetLightraceCopies === undefined ? undefined : Number(body.targetLightraceCopies)
  const targetLightraceName = body.targetLightraceName === undefined ? undefined : typeof body.targetLightraceName === 'string' ? body.targetLightraceName.trim() || null : null
  const hasCharacters = Object.prototype.hasOwnProperty.call(body, 'characters')
  const validCharacters = hasCharacters ? parseCharacters(body.characters) : undefined
  const requestedCharacterCopies = body.targetCharacterCopies === undefined ? undefined : Number(body.targetCharacterCopies)
  const capturingRadianceCounter = body.capturingRadianceCounter === undefined ? undefined : Number(body.capturingRadianceCounter)
  const targetCharacterCopies = requestedCharacterCopies ?? (validCharacters ? getCharacterCopies(validCharacters) : undefined)
  const targetVersion = body.targetVersion === null ? null : typeof body.targetVersion === 'string' ? body.targetVersion.trim() || null : undefined

  if (!isActivation && (!name || (targetWishes !== undefined && (!Number.isInteger(targetWishes) || targetWishes <= 0)) || (targetCharacterCopies !== undefined && (!Number.isInteger(targetCharacterCopies) || targetCharacterCopies < 0)) || (capturingRadianceCounter !== undefined && (!Number.isInteger(capturingRadianceCounter) || capturingRadianceCounter < 0 || capturingRadianceCounter > 3)) || (targetWeaponCopies !== undefined && (!Number.isInteger(targetWeaponCopies) || targetWeaponCopies < 0)) || (targetWeaponCopies !== undefined && targetWeaponCopies > 0 && !(targetWeaponName || null)) || (targetLightraceCopies !== undefined && (!Number.isInteger(targetLightraceCopies) || targetLightraceCopies < 0)) || (targetLightraceCopies !== undefined && targetLightraceCopies > 0 && !(targetLightraceName || null)) || (hasCharacters && !validCharacters))) {
    return NextResponse.json({ error: 'The goal contains invalid data.' }, { status: 400 })
  }

  const goal = db.transaction(() => {
    if (isActivation) {
      db.prepare("UPDATE goals SET status = 'archived' WHERE status = 'active'").run()
      db.prepare("UPDATE goals SET status = 'active' WHERE id = ?").run(goalId)
    } else {
      const current = db.prepare('SELECT name, target_wishes AS targetWishes, target_character_copies AS targetCharacterCopies, capturing_radiance_counter AS capturingRadianceCounter, target_weapon_copies AS targetWeaponCopies, target_weapon_name AS targetWeaponName, target_lightrace_copies AS targetLightraceCopies, target_lightrace_name AS targetLightraceName, target_version AS targetVersion FROM goals WHERE id = ?').get(goalId) as { name: string; targetWishes: number; targetCharacterCopies: number; capturingRadianceCounter: number; targetWeaponCopies: number; targetWeaponName: string | null; targetLightraceCopies: number; targetLightraceName: string | null; targetVersion: string | null } | undefined
      if (!current) return undefined
      db.prepare(`
        UPDATE goals
        SET name = ?, target_wishes = ?, target_character_copies = ?, capturing_radiance_counter = ?, target_weapon_copies = ?, target_weapon_name = ?, target_lightrace_copies = ?, target_lightrace_name = ?, target_version = ?
        WHERE id = ?
      `).run(name ?? current.name, targetWishes ?? current.targetWishes, targetCharacterCopies ?? current.targetCharacterCopies, capturingRadianceCounter ?? current.capturingRadianceCounter, targetWeaponCopies ?? current.targetWeaponCopies, targetWeaponName === undefined ? current.targetWeaponName : targetWeaponName, targetLightraceCopies ?? current.targetLightraceCopies, targetLightraceName === undefined ? current.targetLightraceName : targetLightraceName, targetVersion === undefined ? current.targetVersion : targetVersion, goalId)

      if (hasCharacters && validCharacters) {
        replaceGoalCharacters(db, goalId, validCharacters)
      }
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
