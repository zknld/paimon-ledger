import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { readAppVersion } from '@/lib/app-version'
import { isValidChangelogVersion, parseChangelogMarkdown } from '@/lib/changelog'

export const runtime = 'nodejs'

const LAST_SEEN_KEY = 'last_seen_changelog_version'

export async function GET() {
  const version = await readAppVersion()
  if (!version || version === 'dev' || !isValidChangelogVersion(version)) {
    return NextResponse.json({ shouldShow: false, version, changelog: null }, { headers: { 'Cache-Control': 'no-store' } })
  }

  const seenRow = db.prepare('SELECT value FROM app_metadata WHERE key = ?').get(LAST_SEEN_KEY) as { value: string } | undefined
  if (seenRow?.value === version) {
    return NextResponse.json({ shouldShow: false, version, changelog: null }, { headers: { 'Cache-Control': 'no-store' } })
  }

  try {
    const filePath = join(process.cwd(), '.changelog', `${version}.md`)
    const markdown = await readFile(filePath, 'utf8')
    const changelog = parseChangelogMarkdown(version, markdown)
    if (changelog.summary.length === 0 && changelog.sections.length === 0) {
      return NextResponse.json({ shouldShow: false, version, changelog: null }, { headers: { 'Cache-Control': 'no-store' } })
    }

    return NextResponse.json({ shouldShow: true, version, changelog }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ shouldShow: false, version, changelog: null }, { headers: { 'Cache-Control': 'no-store' } })
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { version?: unknown }
  const version = typeof body.version === 'string' && body.version.trim()
    ? body.version.trim()
    : await readAppVersion()

  if (!isValidChangelogVersion(version)) {
    return NextResponse.json({ error: 'Invalid version identifier.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
  }

  db.prepare(`
    INSERT INTO app_metadata (key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
  `).run(LAST_SEEN_KEY, version)

  return NextResponse.json({ ok: true, version }, { headers: { 'Cache-Control': 'no-store' } })
}
