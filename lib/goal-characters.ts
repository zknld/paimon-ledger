import type Database from 'better-sqlite3'
import { getCharacterCopiesRequired } from './calculations.ts'

export type GoalCharacterInput = {
  name: string
  constellations: number
  currentConstellations: number | null
  releaseVersion: string | null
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
