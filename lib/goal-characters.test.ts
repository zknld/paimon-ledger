import assert from 'node:assert/strict'
import test from 'node:test'
import Database from 'better-sqlite3'
import { getGoalCharacterCopies, parseGoalCharacters, replaceGoalCharacters, type GoalCharacterInput } from './goal-characters.ts'

test('keeps an empty current constellation distinct from C0 when parsing goal characters', () => {
  const characters = parseGoalCharacters([
    { name: 'Not owned', currentConstellations: '', constellations: '1', releaseVersion: '' },
    { name: 'C0 owned', currentConstellations: '0', constellations: '1', releaseVersion: '' },
  ])

  assert.deepEqual(characters?.map((character) => character.currentConstellations), [null, 0])
  assert.equal(getGoalCharacterCopies(characters ?? []), 3)
})

test('replaces a goal character list transactionally', () => {
  const database = new Database(':memory:')
  database.exec(`
    CREATE TABLE goals (id INTEGER PRIMARY KEY, target_character_copies INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE goal_characters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      goal_id INTEGER NOT NULL REFERENCES goals(id),
      name TEXT NOT NULL,
      constellations INTEGER NOT NULL CHECK (constellations BETWEEN 0 AND 6),
      current_constellations INTEGER CHECK (current_constellations BETWEEN 0 AND 6),
      release_version TEXT
    );
    INSERT INTO goals (id, target_character_copies) VALUES (1, 1);
    INSERT INTO goal_characters (goal_id, name, constellations) VALUES (1, 'Old', 0);
  `)

  try {
    const initialCharacters: GoalCharacterInput[] = [
      { name: 'New', constellations: 6, currentConstellations: 2, releaseVersion: '7.1' },
      { name: 'Second', constellations: 0, currentConstellations: null, releaseVersion: null },
    ]
    database.transaction(() => replaceGoalCharacters(database, 1, initialCharacters))()

    const saved = database.prepare('SELECT name, constellations, current_constellations AS currentConstellations, release_version AS releaseVersion FROM goal_characters WHERE goal_id = ? ORDER BY id').all(1)
    assert.deepEqual(saved, initialCharacters)
    assert.deepEqual(database.prepare('SELECT target_character_copies AS targetCharacterCopies FROM goals WHERE id = 1').get(), { targetCharacterCopies: 5 })

    assert.throws(() => database.transaction(() => replaceGoalCharacters(database, 1, [
      { name: 'Invalid', constellations: 7, currentConstellations: null, releaseVersion: null },
    ]))())
    const preserved = database.prepare('SELECT name, constellations, current_constellations AS currentConstellations, release_version AS releaseVersion FROM goal_characters WHERE goal_id = ? ORDER BY id').all(1)
    assert.deepEqual(preserved, initialCharacters)
    assert.deepEqual(database.prepare('SELECT target_character_copies AS targetCharacterCopies FROM goals WHERE id = 1').get(), { targetCharacterCopies: 5 })
  } finally {
    database.close()
  }
})
