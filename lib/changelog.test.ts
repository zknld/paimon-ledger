import assert from 'node:assert/strict'
import test from 'node:test'
import { isValidChangelogVersion, parseChangelogMarkdown } from './changelog.ts'

test('parses user-friendly summary and technical sections from changelog markdown', () => {
  const markdown = `# 1.9.0

**Date:** 2026-12-20

This update makes savings tracking clearer
and fixes several small bugs.

Second summary paragraph.

## Added

- Added a **What's New** modal after updates.
- Added \`site.webmanifest\`.

## Fixed

- Fixed goal activation
  when the ID does not exist.
`

  assert.deepEqual(parseChangelogMarkdown('1.9.0', markdown), {
    version: '1.9.0',
    date: '2026-12-20',
    summary: [
      'This update makes savings tracking clearer and fixes several small bugs.',
      'Second summary paragraph.',
    ],
    sections: [
      {
        title: 'Added',
        items: [
          "Added a **What's New** modal after updates.",
          'Added `site.webmanifest`.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'Fixed goal activation when the ID does not exist.',
        ],
      },
    ],
  })
})

test('validates safe changelog version identifiers', () => {
  assert.equal(isValidChangelogVersion('1.9.0'), true)
  assert.equal(isValidChangelogVersion('1.9.0-beta.1'), true)
  assert.equal(isValidChangelogVersion('../secret'), false)
  assert.equal(isValidChangelogVersion('1.9.0/evil'), false)
  assert.equal(isValidChangelogVersion(''), false)
})
