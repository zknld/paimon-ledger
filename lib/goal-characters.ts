import type Database from 'better-sqlite3'
import { getCharacterCopiesRequired } from './calculations.ts'

export type GoalCharacterInput = {
  name: string
  constellations: number
  currentConstellations: number | null
  releaseVersion: string | null
}

export function parseGoalCharacters(value: unknown): GoalCharacterInput[] | null {
  if (!Array.isArray(value)) return null

  const characters: GoalCharacterInput[] = []
  for (const character of value) {
    if (typeof character !== 'object' || character === null) return null
    const item = character as Record<string, unknown>
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    const constellations = Number(item.constellations ?? 0)
    const rawCurrentConstellations = item.currentConstellations
    const currentConstellations = rawCurrentConstellations == null || rawCurrentConstellations === ''
      ? null
      : Number(rawCurrentConstellations)
    const releaseVersion = typeof item.releaseVersion === 'string' ? item.releaseVersion.trim() || null : null
    if (!name || !Number.isInteger(constellations) || constellations < 0 || constellations > 6 || (currentConstellations !== null && (!Number.isInteger(currentConstellations) || currentConstellations < 0 || currentConstellations > 6))) return null
    characters.push({ name, constellations, currentConstellations, releaseVersion })
  }

  return characters
}

export function getGoalCharacterCopies(characters: Array<Pick<GoalCharacterInput, 'constellations' | 'currentConstellations'>>) {
  return characters.reduce((total, character) => total + getCharacterCopiesRequired(character.constellations, character.currentConstellations), 0)
}

export function syncGoalCharacterCopies(database: Database.Database, goalId: number) {
  const characters = database.prepare(`
    SELECT constellations, current_constellations AS currentConstellations
    FROM goal_characters
    WHERE goal_id = ?
  `).all(goalId) as Array<Pick<GoalCharacterInput, 'constellations' | 'currentConstellations'>>
  const copies = getGoalCharacterCopies(characters)
  database.prepare('UPDATE goals SET target_character_copies = ? WHERE id = ?').run(copies, goalId)
  return copies
}

export function replaceGoalCharacters(database: Database.Database, goalId: number, characters: GoalCharacterInput[]) {
  database.prepare('DELETE FROM goal_characters WHERE goal_id = ?').run(goalId)
  const insertCharacter = database.prepare(`
    INSERT INTO goal_characters (goal_id, name, constellations, current_constellations, release_version)
    VALUES (?, ?, ?, ?, ?)
  `)
  for (const character of characters) {
    insertCharacter.run(goalId, character.name, character.constellations, character.currentConstellations, character.releaseVersion)
  }
  syncGoalCharacterCopies(database, goalId)
}
