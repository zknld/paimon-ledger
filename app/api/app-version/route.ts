import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { NextResponse } from 'next/server'

export const runtime = 'nodejs'

function getConfiguredVersion(contents: string) {
  const versionLine = contents.split(/\r?\n/).find((line) => {
    const separator = line.indexOf('=')
    return separator >= 0 && line.slice(0, separator).trim() === 'VERSION'
  })
  if (!versionLine) return ''

  return versionLine
    .slice(versionLine.indexOf('=') + 1)
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
}

export async function GET() {
  try {
    const contents = await readFile(join(process.cwd(), 'SPARKLE.ENV'), 'utf8')
    const version = getConfiguredVersion(contents)
    if (version) return NextResponse.json({ version })
  } catch {
    // Fall back when the version file is unavailable, such as in a custom runtime image.
  }

  return NextResponse.json({ version: process.env.APP_VERSION ?? 'dev' })
}