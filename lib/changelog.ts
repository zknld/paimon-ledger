export type ChangelogSection = {
  title: string
  items: string[]
}

export type ParsedChangelog = {
  version: string
  date: string | null
  summary: string[]
  sections: ChangelogSection[]
}

const SAFE_VERSION_PATTERN = /^[0-9A-Za-z._-]+$/

export function isValidChangelogVersion(version: string) {
  return SAFE_VERSION_PATTERN.test(version) && !version.includes('..')
}

export function parseChangelogMarkdown(version: string, markdown: string): ParsedChangelog {
  const lines = markdown.split(/\r?\n/)
  let date: string | null = null
  const summary: string[] = []
  const sections: ChangelogSection[] = []
  let currentSection: ChangelogSection | null = null
  let summaryBuffer: string[] = []

  const flushSummary = () => {
    if (summaryBuffer.length === 0) return
    const paragraph = summaryBuffer.join(' ').trim()
    if (paragraph) summary.push(paragraph)
    summaryBuffer = []
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()

    if (!currentSection && /^#\s+/.test(line)) {
      continue
    }

    const dateMatch = /^\*\*Date:\*\*\s*(.+)$/i.exec(line)
    if (!currentSection && dateMatch) {
      date = dateMatch[1].trim() || null
      continue
    }

    const headingMatch = /^##\s+(.+)$/.exec(line)
    if (headingMatch) {
      flushSummary()
      currentSection = { title: headingMatch[1].trim(), items: [] }
      sections.push(currentSection)
      continue
    }

    if (currentSection) {
      const bulletMatch = /^[-*]\s+(.+)$/.exec(line)
      if (bulletMatch) {
        currentSection.items.push(bulletMatch[1].trim())
      } else if (line && currentSection.items.length > 0) {
        currentSection.items[currentSection.items.length - 1] += ` ${line}`
      } else if (line) {
        currentSection.items.push(line)
      }
      continue
    }

    if (!line) {
      flushSummary()
      continue
    }

    if (line.startsWith('>')) {
      flushSummary()
      summary.push(line.replace(/^>\s*/, '').trim())
      continue
    }

    summaryBuffer.push(line)
  }

  flushSummary()

  return {
    version,
    date,
    summary,
    sections: sections.filter((section) => section.items.length > 0),
  }
}
