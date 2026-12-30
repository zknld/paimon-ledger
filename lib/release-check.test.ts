import assert from 'node:assert/strict'
import test from 'node:test'
import { isUpdateAvailable, parseLatestRelease } from './release-check.ts'

const releaseFeed = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>https://github.com/zknld/paimon-ledger/releases/tag/1.8.5</id>
    <link href="https://github.com/zknld/paimon-ledger/releases/tag/1.8.5" />
    <title>sparkle/paimon-ledger 1.8.5</title>
  </entry>
  <entry>
    <id>https://github.com/zknld/paimon-ledger/releases/tag/1.8.4</id>
    <link href="https://github.com/zknld/paimon-ledger/releases/tag/1.8.4" />
    <title>sparkle/paimon-ledger 1.8.4</title>
  </entry>
</feed>`

test('parses the newest Atom release and its trusted GitHub URL', () => {
  assert.deepEqual(parseLatestRelease(releaseFeed), {
    version: '1.8.5',
    url: 'https://github.com/zknld/paimon-ledger/releases/tag/1.8.5',
  })
})

test('ignores malformed feeds, invalid release titles, and external release links', () => {
  assert.equal(parseLatestRelease('<feed><entry>'), null)
  assert.equal(parseLatestRelease('<feed><entry><title>development build</title></entry></feed>'), null)
  assert.equal(parseLatestRelease(releaseFeed.replace('<link href="https://github.com/zknld/paimon-ledger/releases/tag/1.8.5" />', '<link href="https://example.com/release" />')), null)
  assert.equal(parseLatestRelease(releaseFeed.replace(
    '<link href="https://github.com/zknld/paimon-ledger/releases/tag/1.8.5" />',
    '<link href="https://github.com/other/project/releases/tag/1.8.5" />',
  )), null)
})

test('uses semantic version ordering and suppresses equal or older releases', () => {
  assert.equal(isUpdateAvailable('1.8.4', '1.10.0'), true)
  assert.equal(isUpdateAvailable('1.8.4', '1.8.4'), false)
  assert.equal(isUpdateAvailable('1.9.0', '1.8.5'), false)
  assert.equal(isUpdateAvailable('dev', '1.8.5'), false)
  assert.equal(isUpdateAvailable('1.8.5', '1.8.5-beta.1'), false)
})