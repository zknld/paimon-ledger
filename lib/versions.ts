export type GameVersion = {
  id: string
  version: string
  phase: 1 | 2
  startsOn: string
  endsOn: string
}

export type VersionStatus = 'current' | 'past' | 'upcoming'

export type TargetVersionTiming = {
  status: VersionStatus
  daysRemaining: number
  startsOn: string
}

// Keep this list as the only manually maintained version data source.
export const gameVersions: GameVersion[] = [
  { id: '7.0-1', version: '7.0', phase: 1, startsOn: '2026-08-12', endsOn: '2026-09-02' },
  { id: '7.0-2', version: '7.0', phase: 2, startsOn: '2026-09-02', endsOn: '2026-09-23' },
  { id: '7.1-1', version: '7.1', phase: 1, startsOn: '2026-09-23', endsOn: '2026-10-14' },
  { id: '7.1-2', version: '7.1', phase: 2, startsOn: '2026-10-14', endsOn: '2026-11-03' },
  { id: '7.2-1', version: '7.2', phase: 1, startsOn: '2026-11-04', endsOn: '2026-11-25' },
  { id: '7.2-2', version: '7.2', phase: 2, startsOn: '2026-11-25', endsOn: '2026-12-16' },
  { id: '7.3-1', version: '7.3', phase: 1, startsOn: '2026-12-16', endsOn: '2027-01-06' },
  { id: '7.3-2', version: '7.3', phase: 2, startsOn: '2027-01-06', endsOn: '2027-01-27' },
  { id: '7.4-1', version: '7.4', phase: 1, startsOn: '2027-01-27', endsOn: '2027-02-17' },
  { id: '7.4-2', version: '7.4', phase: 2, startsOn: '2027-02-17', endsOn: '2027-03-10' },
  { id: '7.5-1', version: '7.5', phase: 1, startsOn: '2027-03-10', endsOn: '2027-03-31' },
  { id: '7.5-2', version: '7.5', phase: 2, startsOn: '2027-03-31', endsOn: '2027-04-21' },
  { id: '7.6-1', version: '7.6', phase: 1, startsOn: '2027-04-21', endsOn: '2027-05-12' },
  { id: '7.6-2', version: '7.6', phase: 2, startsOn: '2027-05-12', endsOn: '2027-06-02' },
  { id: '7.7-1', version: '7.7', phase: 1, startsOn: '2027-06-02', endsOn: '2027-06-23' },
  { id: '7.7-2', version: '7.7', phase: 2, startsOn: '2027-06-23', endsOn: '2027-07-14' },
  { id: '7.8-1', version: '7.8', phase: 1, startsOn: '2027-07-14', endsOn: '2027-08-04' },
  { id: '7.8-2', version: '7.8', phase: 2, startsOn: '2027-08-04', endsOn: '2027-08-25' },
  { id: '8.0-1', version: '8.0', phase: 1, startsOn: '2027-08-25', endsOn: '2027-09-15' },
];

function getEuDate(value: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value)
  const dateParts = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]))
  return `${dateParts.year}-${dateParts.month}-${dateParts.day}`
}

export function getVersionStatus(version: GameVersion, date = new Date()): VersionStatus {
  const today = getEuDate(date)
  if (today < version.startsOn) return 'upcoming'
  if (today > version.endsOn) return 'past'
  return 'current'
}

export function getTargetVersionTiming(targetVersion: string, date = new Date()): TargetVersionTiming | null {
  const phases = gameVersions.filter((version) => version.version === targetVersion)
  if (phases.length === 0) return null

  const firstPhase = phases[0]
  const lastPhase = phases[phases.length - 1]
  const today = getEuDate(date)
  const daysRemaining = Math.ceil((Date.parse(`${firstPhase.startsOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  const status: VersionStatus = today < firstPhase.startsOn
    ? 'upcoming'
    : today > lastPhase.endsOn
      ? 'past'
      : 'current'

  return { status, daysRemaining, startsOn: firstPhase.startsOn }
}

export function getVersionLabel(version: GameVersion) {
  return `${version.version} phase ${version.phase}`
}

export function getCurrentVersion(date = new Date()) {
  return gameVersions.find((version) => getVersionStatus(version, date) === 'current')
}

export function getVersionSchedule(date = new Date()) {
  const currentIndex = gameVersions.findIndex((version) => getVersionStatus(version, date) === 'current')
  if (currentIndex === -1) return gameVersions.slice(-4)

  return [
    gameVersions[currentIndex - 1] ?? null,
    gameVersions[currentIndex],
    gameVersions[currentIndex + 1] ?? null,
    gameVersions[currentIndex + 2] ?? null,
  ]
}

export function isValidIsoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false

  const [, year, month, day] = match
  const parsedDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  return parsedDate.getUTCFullYear() === Number(year) &&
    parsedDate.getUTCMonth() === Number(month) - 1 &&
    parsedDate.getUTCDate() === Number(day)
}

export function formatDayFirstDate(value: string) {
  if (!isValidIsoDate(value)) return value
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

export function parseDayFirstDate(value: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value)
  if (!match) return null

  const [, day, month, year] = match
  const parsedDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  if (parsedDate.getUTCFullYear() !== Number(year) || parsedDate.getUTCMonth() !== Number(month) - 1 || parsedDate.getUTCDate() !== Number(day)) return null
  return `${year}-${month}-${day}`
}

export function getEffectiveCurrentVersion(date = new Date()) {
  return getCurrentVersion(date) ?? gameVersions[0]
}

export const currentVersion = getEffectiveCurrentVersion()

export function formatVersionDate(value: string) {
  return formatDayFirstDate(value)
}

export function getVersionWindow(version: GameVersion) {
  return `${formatVersionDate(version.startsOn)} — ${formatVersionDate(version.endsOn)}`
}