import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { gt, valid } from 'semver'

type AtomLink = {
  '@_href'?: string
  '@_rel'?: string
}

type AtomEntry = {
  title?: string
  link?: AtomLink | AtomLink[]
}

type AtomDocument = {
  feed?: {
    entry?: AtomEntry | AtomEntry[]
  }
}

const atomParser = new XMLParser({
  attributeNamePrefix: '@_',
  ignoreAttributes: false,
  trimValues: true,
  isArray: (_tagName, path) => path === 'feed.entry',
})

const releaseTitleVersion = /(?:^|\s)(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/
const releasesPath = '/sparkle/paimon-ledger/-/releases/'

export type LatestRelease = {
  version: string
  url: string
}

export function parseLatestRelease(feedXml: string): LatestRelease | null {
  if (XMLValidator.validate(feedXml) !== true) return null

  const document = atomParser.parse(feedXml) as AtomDocument
  const entryValue = document.feed?.entry
  const latestEntry = Array.isArray(entryValue) ? entryValue[0] : entryValue
  if (!latestEntry?.title) return null

  const match = releaseTitleVersion.exec(latestEntry.title)
  if (!match) return null

  const version = valid(match[1].replace(/^v/i, ''))
  if (!version) return null

  const links = Array.isArray(latestEntry.link) ? latestEntry.link : [latestEntry.link]
  const href = links.find((link) => link?.['@_rel'] === 'alternate')?.['@_href']
    ?? links.find((link) => link?.['@_href'])?.['@_href']
  if (!href) return null

  try {
    const releaseUrl = new URL(href)
    if (releaseUrl.origin !== 'https://git.sparklebox.net' || !releaseUrl.pathname.startsWith(releasesPath)) return null
    return { version, url: releaseUrl.toString() }
  } catch {
    return null
  }
}

export function isUpdateAvailable(currentVersion: string, latestVersion: string) {
  const current = valid(currentVersion)
  const latest = valid(latestVersion)
  return current !== null && latest !== null && gt(latest, current)
}