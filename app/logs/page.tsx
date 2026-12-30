'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowUpDown,
  CalendarDays,
  ChevronRight,
  Pencil,
  Search,
  Sparkles,
  Sword,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserRound,
  WalletCards,
  X,
  Zap,
} from 'lucide-react'
import { AppDialog } from '@/components/app-dialog'
import { PrimogemAmount } from '@/components/primogem-amount'
import { WishAmount } from '@/components/wish-amount'
import { notifySidebarDataChanged, SIDEBAR_DATA_CHANGED_EVENT } from '@/components/sidebar'
import { fetchJson } from '@/lib/client-fetch'
import { sortLogsNewestFirst } from '@/lib/daily-log-query'
import {
  CAPTURING_RADIANCE_LEVEL_TWO_TOTAL_RATE,
  getCapturingRadianceProbability,
  summarizeBalanceChange,
} from '@/lib/calculations'
import { formatDayFirstDate, gameVersions, getVersionLabel, parseDayFirstDate } from '@/lib/versions'
import { interpolate, useLanguage } from '@/lib/i18n/context'

type Log = {
  id: number
  goalId?: number
  goalName?: string
  date: string
  version: string
  primos: number
  wishes: number
  pity: number
  guaranteed: boolean
  capturingRadianceCounter: number
  weaponPity: number
  fatePoints: number
  lightracePity: number
  lightraceFatePoints: number
}

type UpdatedLogPayload = {
  date: string
  version: string
  primos: number
  wishes: number
  pity: number
  guaranteed: boolean
  capturingRadianceCounter: number
  weaponPity: number
  fatePoints: number
  lightracePity: number
  lightraceFatePoints: number
}

type ChangeFilter = 'all' | 'gain' | 'spend' | 'guaranteed'
type SortOrder = 'newest' | 'oldest'

type LogGroup = {
  key: string
  version: string
  logs: Log[]
  netWishes: number | null
}

function getTotalWishes(entry: Pick<Log, 'primos' | 'wishes'>) {
  return Math.floor(entry.primos / 160) + entry.wishes
}

function getTodayFormatted() {
  return formatDayFirstDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()))
}

function localizeVersionLabel(label: string, t: ReturnType<typeof useLanguage>['t']) {
  return label.replace(/\bPhase (\d+)\b/, (_match, phase: string) => interpolate(t.versions.phase, { phase }))
}

function getRadianceEstimateLabel(
  counter: number,
  t: ReturnType<typeof useLanguage>['t'],
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string,
) {
  const totalRate = counter === 2
    ? CAPTURING_RADIANCE_LEVEL_TWO_TOTAL_RATE
    : getCapturingRadianceProbability(counter)
  const total = formatNumber(totalRate, { style: 'percent', maximumFractionDigits: 1 })
  if (counter !== 2) return total
  const rescue = formatNumber(getCapturingRadianceProbability(counter), {
    style: 'percent',
    maximumFractionDigits: 1,
  })
  return interpolate(t.logs.radianceEstimate, { total, rescue })
}

export default function LogsPage() {
  const { t, formatDate, formatNumber } = useLanguage()
  const [logs, setLogs] = useState<Log[]>([])
  const [search, setSearch] = useState('')
  const [changeFilter, setChangeFilter] = useState<ChangeFilter>('all')
  const [versionFilter, setVersionFilter] = useState<string>('all')
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest')

  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')

  const [editingLog, setEditingLog] = useState<Log | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [editError, setEditError] = useState('')

  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  const logsSnapshotRef = useRef('')

  const loadLogs = useCallback(async () => {
    const nextLogs = await fetchJson<Log[]>('/api/logs', t.logs.loadingError)
    const sorted = sortLogsNewestFirst(nextLogs)
    const snapshot = JSON.stringify(sorted)
    if (snapshot === logsSnapshotRef.current) return
    logsSnapshotRef.current = snapshot
    setLogs(sorted)
  }, [t.logs.loadingError])

  useEffect(() => {
    let active = true
    function refreshLogs() {
      loadLogs()
        .catch(() => {
          if (active) setError(t.logs.loadingError)
        })
        .finally(() => {
          if (active) setIsLoading((prev) => (prev ? false : prev))
        })
    }

    refreshLogs()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, refreshLogs)
    return () => {
      active = false
      window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, refreshLogs)
    }
  }, [loadLogs, t.logs.loadingError])

  // True chronological predecessor for each entry (safe with same-day entries & active filters)
  const previousLogById = useMemo(() => {
    const map = new Map<number, Log | null>()
    for (let i = 0; i < logs.length; i++) {
      map.set(logs[i].id, logs[i + 1] ?? null)
    }
    return map
  }, [logs])

  const changeById = useMemo(() => {
    const map = new Map<number, ReturnType<typeof summarizeBalanceChange>>()
    for (const log of logs) {
      map.set(log.id, summarizeBalanceChange(log, previousLogById.get(log.id) ?? null))
    }
    return map
  }, [logs, previousLogById])

  const availableVersions = useMemo(() => {
    const seen = new Set<string>()
    for (const log of logs) {
      if (log.version.trim()) seen.add(log.version)
    }
    return [...seen]
  }, [logs])

  const counts = useMemo(() => {
    let gains = 0
    let spends = 0
    let guaranteed = 0
    for (const log of logs) {
      const change = changeById.get(log.id)
      if (change?.kind === 'gain') gains++
      if (change?.kind === 'spend') spends++
      if (log.guaranteed) guaranteed++
    }
    return { all: logs.length, gain: gains, spend: spends, guaranteed }
  }, [logs, changeById])

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase()
    const matches = logs.filter((log) => {
      if (versionFilter !== 'all' && log.version !== versionFilter) return false
      if (changeFilter === 'guaranteed' && !log.guaranteed) return false
      if (changeFilter === 'gain' && changeById.get(log.id)?.kind !== 'gain') return false
      if (changeFilter === 'spend' && changeById.get(log.id)?.kind !== 'spend') return false
      if (!query) return true

      const statusText = log.guaranteed ? 'guaranteed' : '50/50'
      return (
        log.date.toLowerCase().includes(query) ||
        formatDate(log.date, { dateStyle: 'short' }).toLowerCase().includes(query) ||
        log.version.toLowerCase().includes(query) ||
        (log.goalName?.toLowerCase().includes(query) ?? false) ||
        statusText.includes(query)
      )
    })

    return sortOrder === 'oldest' ? [...matches].reverse() : matches
  }, [logs, search, versionFilter, changeFilter, sortOrder, changeById, formatDate])

  const hasActiveFilters = Boolean(search.trim()) || versionFilter !== 'all' || changeFilter !== 'all'

  const groupedLogs = useMemo<LogGroup[]>(() => {
    const groups: LogGroup[] = []
    for (const log of filteredLogs) {
      const label = log.version.trim() || t.logs.unknownVersion
      const lastGroup = groups[groups.length - 1]
      if (lastGroup && lastGroup.version === label) {
        lastGroup.logs.push(log)
      } else {
        groups.push({
          key: `${label}-${log.id}`,
          version: label,
          logs: [log],
          netWishes: null,
        })
      }
    }

    if (!hasActiveFilters) {
      for (const group of groups) {
        const newest = sortOrder === 'newest' ? group.logs[0] : group.logs[group.logs.length - 1]
        const oldest = sortOrder === 'newest' ? group.logs[group.logs.length - 1] : group.logs[0]
        const baseline = previousLogById.get(oldest.id) ?? null
        if (baseline) {
          group.netWishes = getTotalWishes(newest) - getTotalWishes(baseline)
        } else if (group.logs.length > 1) {
          group.netWishes = getTotalWishes(newest) - getTotalWishes(oldest)
        }
      }
    }

    return groups
  }, [filteredLogs, hasActiveFilters, sortOrder, previousLogById, t.logs.unknownVersion])

  const latestLog = logs[0] ?? null
  const oldestLog = logs[logs.length - 1] ?? null
  const netLifetimeWishes =
    latestLog && oldestLog && logs.length > 1
      ? getTotalWishes(latestLog) - getTotalWishes(oldestLog)
      : null

  function clearFilters() {
    setSearch('')
    setChangeFilter('all')
    setVersionFilter('all')
  }

  async function removeLog(log: Log) {
    if (deletingId !== null) return
    setDeletingId(log.id)
    setError('')
    setStatusMessage('')
    try {
      const response = await fetch(`/api/logs?id=${log.id}`, { method: 'DELETE' })
      if (!response.ok) {
        setError(t.logs.deleteError)
        return
      }
      setLogs((currentLogs) => {
        const nextLogs = currentLogs.filter((item) => item.id !== log.id)
        logsSnapshotRef.current = JSON.stringify(nextLogs)
        return nextLogs
      })
      setPendingDeleteId(null)
      setStatusMessage(interpolate(t.logs.deletedEntry, {
        date: formatDate(log.date, { dateStyle: 'medium' }),
      }))
      notifySidebarDataChanged()
    } catch {
      setError(t.logs.serverError)
    } finally {
      setDeletingId(null)
    }
  }

  async function saveLog(updatedLog: UpdatedLogPayload) {
    if (!editingLog || isSaving) return
    setIsSaving(true)
    setEditError('')
    setStatusMessage('')
    try {
      const response = await fetch(`/api/logs?id=${editingLog.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedLog),
      })
      if (!response.ok) {
        setEditError(t.logs.updateError)
        return
      }

      setLogs((currentLogs) => {
        const nextLogs = sortLogsNewestFirst(
          currentLogs.map((log) => (log.id === editingLog.id ? { ...log, ...updatedLog } : log)),
        )
        logsSnapshotRef.current = JSON.stringify(nextLogs)
        return nextLogs
      })
      setEditingLog(null)
      setEditError('')
      setStatusMessage(interpolate(t.logs.updatedEntry, {
        date: formatDate(updatedLog.date, { dateStyle: 'medium' }),
      }))
      notifySidebarDataChanged()
    } catch {
      setEditError(t.logs.serverError)
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
        <div className="flex items-center gap-3">
          <Sparkles className="size-5 animate-spin text-accent" />
          <span>{t.logs.loading}</span>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-[1280px] px-5 py-6 sm:px-8 lg:px-10 lg:py-9">
        {/* Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">{t.logs.history}</p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">{t.logs.pageTitle}</h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              {t.logs.pageDescription}
            </p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-accent/35 bg-accent/10 px-4 text-sm font-semibold text-accent transition-colors hover:bg-accent/15"
          >
            {t.logs.logFromDashboard} <ChevronRight className="size-4" />
          </Link>
        </header>

        {(statusMessage || error) && (
          <div
            role={error ? 'alert' : 'status'}
            className={`mt-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              error
                ? 'border-destructive/30 bg-destructive/10 text-destructive'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            <span>{error || statusMessage}</span>
            <button
              type="button"
              onClick={() => {
                setError('')
                setStatusMessage('')
              }}
              aria-label={t.logs.dismissMessage}
              className="shrink-0 text-xs font-semibold hover:underline"
            >
              {t.logs.dismissMessage}
            </button>
          </div>
        )}

        {logs.length === 0 ? (
          <section className="panel mt-8 px-6 py-16 text-center">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent/10 text-accent ring-1 ring-accent/20">
              <CalendarDays className="size-6" />
            </div>
            <h2 className="mt-5 font-display text-2xl font-bold">{t.logs.noEntriesTitle}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              {t.logs.noEntriesDescription}
            </p>
            <Link
              href="/dashboard"
              className="mt-6 inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground"
            >
              {t.logs.goToDashboard} <ChevronRight className="size-4" />
            </Link>
          </section>
        ) : (
          <>
            {/* ============================================================
                1 · SNAPSHOT
            ============================================================ */}
            <section aria-labelledby="logbook-snapshot-heading" className="mt-7">
              <div className="mb-3 flex items-center justify-between">
                <h2 id="logbook-snapshot-heading" className="eyebrow">{t.logs.snapshotSection}</h2>
                {latestLog && (
                  <span className="text-xs text-muted-foreground">
                    {interpolate(t.logs.latestEntry, {
                      date: formatDate(latestLog.date, { dateStyle: 'medium' }),
                      version: localizeVersionLabel(latestLog.version, t),
                    })}
                  </span>
                )}
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="panel flex flex-col justify-between border-accent/25 bg-gradient-to-br from-accent/[0.07] via-card/90 to-card p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.logs.latestBalance}
                    </p>
                    <WalletCards className="size-4 text-accent" />
                  </div>
                  <div className="mt-2.5 font-display text-3xl font-bold tracking-tight">
                    {latestLog && (
                      <WishAmount value={getTotalWishes(latestLog)} iconClassName="size-5" gapClassName="gap-1.5" />
                    )}
                  </div>
                  {latestLog && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <PrimogemAmount value={latestLog.primos} iconClassName="size-3" gapClassName="gap-1" />
                      <span>+</span>
                      <WishAmount value={latestLog.wishes} iconClassName="size-3" gapClassName="gap-1" />
                    </div>
                  )}
                </div>

                <div className="panel flex flex-col justify-between border-border/80 bg-card/70 p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.logs.totalEntries}
                    </p>
                    <CalendarDays className="size-4 text-accent-secondary" />
                  </div>
                  <p className="mt-2.5 font-display text-3xl font-bold tracking-tight tabular-nums">
                    {logs.length}
                  </p>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {interpolate(t.logs.versionCount, {
                      count: formatNumber(availableVersions.length),
                      label: availableVersions.length === 1
                        ? t.logs.versionSingular
                        : t.logs.versionPlural,
                    })} ·{' '}
                    {hasActiveFilters
                      ? interpolate(t.logs.matchingFilter, { count: formatNumber(filteredLogs.length) })
                      : t.logs.allVisible}
                  </p>
                </div>

                <div className="panel flex flex-col justify-between border-border/80 bg-card/70 p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.logs.netChange}
                    </p>
                    {netLifetimeWishes !== null && netLifetimeWishes < 0 ? (
                      <TrendingDown className="size-4 text-rose-300" />
                    ) : (
                      <TrendingUp className="size-4 text-emerald-300" />
                    )}
                  </div>
                  <div className="mt-2.5 font-display text-3xl font-bold tracking-tight">
                    {netLifetimeWishes === null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span
                        className={
                          netLifetimeWishes > 0
                            ? 'text-emerald-300'
                            : netLifetimeWishes < 0
                              ? 'text-rose-300'
                              : 'text-foreground'
                        }
                      >
                        {netLifetimeWishes > 0 ? '+' : ''}
                        {formatNumber(netLifetimeWishes)}
                        <span className="ml-1 font-sans text-sm font-medium text-muted-foreground">{t.logs.wishes}</span>
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {oldestLog && latestLog && logs.length > 1
                      ? interpolate(t.logs.sinceDate, {
                          date: formatDate(oldestLog.date, { dateStyle: 'medium' }),
                        })
                      : t.logs.needTwoEntries}
                  </p>
                </div>

                <div className="panel flex flex-col justify-between border-border/80 bg-card/70 p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.logs.latestPity}
                    </p>
                    <Zap className="size-4 text-accent" />
                  </div>
                  {latestLog && (
                    <>
                      <div className="mt-2.5 flex items-baseline gap-2">
                        <span className="font-display text-3xl font-bold tracking-tight tabular-nums">
                          {latestLog.pity}
                        </span>
                        <span className="text-xs text-muted-foreground">/ 90 {t.logs.characterShort}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            latestLog.guaranteed
                              ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
                              : 'border-border bg-muted/60 text-muted-foreground'
                          }`}
                        >
                          {latestLog.guaranteed ? t.logs.guaranteed : '50/50'}
                        </span>
                        <span className="text-muted-foreground">· {t.logs.weaponShort} {formatNumber(latestLog.weaponPity)}/80</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* ============================================================
                2 · ENTRIES (Filters + Grouped List)
            ============================================================ */}
            <section aria-labelledby="logbook-entries-heading" className="mt-8">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 id="logbook-entries-heading" className="eyebrow">{t.logs.entriesSection}</h2>
                <span className="text-xs text-muted-foreground">
                  {hasActiveFilters
                    ? interpolate(t.logs.showingEntries, {
                        shown: formatNumber(filteredLogs.length),
                        total: formatNumber(logs.length),
                      })
                    : interpolate(
                        logs.length === 1 ? t.logs.totalEntryCountSingle : t.logs.totalEntryCountPlural,
                        { count: formatNumber(logs.length) },
                      )}
                </span>
              </div>

              {/* Filter Toolbar */}
              <div className="panel flex flex-col gap-3 border-border/80 bg-card/60 p-3.5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-muted/35 p-1"
                    role="group"
                    aria-label={t.logs.filterEntries}
                  >
                    {(
                      [
                        { key: 'all', label: t.logs.all, count: counts.all },
                        { key: 'gain', label: t.logs.gains, count: counts.gain },
                        { key: 'spend', label: t.logs.spends, count: counts.spend },
                        { key: 'guaranteed', label: t.logs.guaranteed, count: counts.guaranteed },
                      ] as const
                    )
                      .filter((item) => item.key === 'all' || item.count > 0)
                      .map((item) => {
                        const active = changeFilter === item.key
                        return (
                          <button
                            key={item.key}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setChangeFilter(item.key)}
                            className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                              active
                                ? 'bg-accent text-accent-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            <span>{item.label}</span>
                            <span className={`rounded-full px-1.5 text-[10px] ${active ? 'bg-black/15' : 'bg-muted'}`}>
                              {formatNumber(item.count)}
                            </span>
                          </button>
                        )
                      })}
                  </div>

                  {availableVersions.length > 1 && (
                    <select
                      aria-label={t.logs.filterByVersion}
                      value={versionFilter}
                      onChange={(event) => setVersionFilter(event.target.value)}
                      className="h-9 rounded-xl border border-border/80 bg-background px-3 text-xs font-semibold outline-none focus:ring-2 focus:ring-ring"
                    >
                      <option value="all">{t.logs.allVersions}</option>
                      {availableVersions.map((version) => (
                        <option key={version} value={version}>
                          {version}
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={() => setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border/80 bg-background px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <ArrowUpDown className="size-3.5" />
                    {sortOrder === 'newest' ? t.logs.newestFirst : t.logs.oldestFirst}
                  </button>
                </div>

                <div className="relative w-full lg:w-72">
                  <label className="sr-only" htmlFor="search-logs">
                    {t.logs.searchLabel}
                  </label>
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="search-logs"
                    type="text"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t.logs.searchPlaceholder}
                    className="h-9 w-full rounded-xl border border-border/80 bg-background pl-9 pr-9 text-sm outline-none transition-colors hover:border-accent/40 focus:ring-2 focus:ring-accent/25"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label={t.logs.clearSearch}
                      className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Grouped Entries */}
              {groupedLogs.length > 0 ? (
                <div className="mt-5 space-y-6">
                  {groupedLogs.map((group) => (
                    <div key={group.key} className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg border border-border/80 bg-muted/50 px-2.5 py-1 text-xs font-semibold text-foreground">
                            {group.version}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {interpolate(
                              group.logs.length === 1 ? t.logs.entriesCountSingle : t.logs.entriesCountPlural,
                              { count: formatNumber(group.logs.length) },
                            )}
                          </span>
                        </div>
                        {group.netWishes !== null && (
                          <span
                            className={`text-xs font-semibold ${
                              group.netWishes > 0
                                ? 'text-emerald-300'
                                : group.netWishes < 0
                                  ? 'text-rose-300'
                                  : 'text-muted-foreground'
                            }`}
                          >
                            {group.netWishes > 0 ? '+' : ''}
                            {interpolate(t.logs.wishesInGroup, {
                              count: formatNumber(group.netWishes),
                            })}
                          </span>
                        )}
                      </div>

                      <div className="grid gap-2.5" role="list" aria-label={interpolate(t.logs.entriesForVersion, {
                        version: localizeVersionLabel(group.version, t),
                      })}>
                        {group.logs.map((log) => {
                          const previousLog = previousLogById.get(log.id) ?? null
                          const change = changeById.get(log.id) ?? null
                          const isConfirmingDelete = pendingDeleteId === log.id
                          const isDeletingThis = deletingId === log.id

                          return (
                            <LogEntryCard
                              key={log.id}
                              log={log}
                              previousLog={previousLog}
                              change={change}
                              isConfirmingDelete={isConfirmingDelete}
                              isDeleting={isDeletingThis}
                              onEdit={() => {
                                setEditingLog(log)
                                setEditError('')
                                setPendingDeleteId(null)
                              }}
                              onRequestDelete={() => setPendingDeleteId(log.id)}
                              onCancelDelete={() => setPendingDeleteId(null)}
                              onConfirmDelete={() => void removeLog(log)}
                            />
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-5 flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border/80 bg-muted/10 px-5 py-12 text-center">
                  <p className="text-sm text-muted-foreground">{t.logs.noFilteredEntries}</p>
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex h-8 items-center rounded-lg border border-border bg-card px-3 text-xs font-semibold text-accent hover:bg-muted"
                  >
                    {t.logs.clearFilters}
                  </button>
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {editingLog && (
        <LogEditDialog
          key={editingLog.id}
          log={editingLog}
          previousLog={previousLogById.get(editingLog.id) ?? null}
          isSaving={isSaving}
          error={editError}
          onClose={() => {
            if (isSaving) return
            setEditingLog(null)
            setEditError('')
          }}
          onSave={saveLog}
        />
      )}
    </main>
  )
}

function LogEntryCard({
  log,
  previousLog,
  change,
  isConfirmingDelete,
  isDeleting,
  onEdit,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  log: Log
  previousLog: Log | null
  change: ReturnType<typeof summarizeBalanceChange> | null
  isConfirmingDelete: boolean
  isDeleting: boolean
  onEdit: () => void
  onRequestDelete: () => void
  onCancelDelete: () => void
  onConfirmDelete: () => void
}) {
  const { t, formatDate, formatNumber } = useLanguage()
  const totalWishes = getTotalWishes(log)
  const changeKind = change?.kind ?? 'none'
  const changeBadgeClass =
    changeKind === 'gain'
      ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
      : changeKind === 'spend'
        ? 'border-rose-500/25 bg-rose-500/10 text-rose-300'
        : changeKind === 'mixed'
          ? 'border-amber-500/25 bg-amber-500/10 text-amber-200'
          : 'border-border/70 bg-muted/40 text-muted-foreground'

  const changePrefix =
    changeKind === 'gain'
      ? t.logs.gained
      : changeKind === 'spend'
        ? t.logs.spent
        : changeKind === 'mixed'
          ? t.logs.changed
          : t.logs.noChange

  return (
    <article
      role="listitem"
      className={`panel flex flex-col gap-3.5 p-4 transition-colors lg:flex-row lg:items-center lg:justify-between lg:gap-4 ${
        isConfirmingDelete
          ? 'border-destructive/40 bg-destructive/[0.06]'
          : 'border-border/80 bg-card/70 hover:border-border'
      }`}
    >
      {/* Left: Date & Version */}
      <div className="flex min-w-0 items-center gap-3 lg:w-48 lg:shrink-0">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted/60 text-muted-foreground ring-1 ring-border/50">
          <CalendarDays className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-foreground tabular-nums">{formatDate(log.date, { dateStyle: 'medium' })}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="truncate">{localizeVersionLabel(log.version, t)}</span>
            {log.goalName && (
              <>
                <span>·</span>
                <span className="truncate">{log.goalName}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Center: Balance + Delta vs Previous */}
      <div className="flex min-w-0 flex-1 flex-col gap-2 border-y border-border/50 py-3 sm:flex-row sm:items-center sm:justify-between lg:border-y-0 lg:border-l lg:px-5 lg:py-0">
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="inline-flex items-center gap-1 text-sm font-bold text-foreground">
              <WishAmount value={totalWishes} iconClassName="size-4" gapClassName="gap-1" />
            </span>
            <span className="text-xs text-muted-foreground">{t.logs.total}</span>
            <span className="hidden text-border sm:inline">|</span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground/90">
              <PrimogemAmount value={log.primos} iconClassName="size-3.5" gapClassName="gap-1" />
              <span className="text-muted-foreground">+</span>
              <WishAmount value={log.wishes} iconClassName="size-3.5" gapClassName="gap-1" />
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {previousLog && change ? (
              <span className={`inline-flex flex-wrap items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${changeBadgeClass}`}>
                <span className="font-semibold">{changePrefix}</span>
                {change.deltaWishes !== 0 && (
                  <WishAmount
                    value={`${changeKind === 'mixed' && change.deltaWishes > 0 ? '+' : changeKind === 'spend' || change.deltaWishes < 0 ? '-' : ''}${formatNumber(Math.abs(change.deltaWishes))}`}
                    className="text-[11px] font-semibold"
                    iconClassName="size-3"
                    gapClassName="gap-0.5"
                  />
                )}
                {change.deltaPrimogems !== 0 && change.deltaWishes !== 0 && <span className="opacity-60">·</span>}
                {change.deltaPrimogems !== 0 && (
                  <PrimogemAmount
                    value={`${changeKind === 'mixed' && change.deltaPrimogems > 0 ? '+' : changeKind === 'spend' || change.deltaPrimogems < 0 ? '-' : ''}${formatNumber(Math.abs(change.deltaPrimogems))}`}
                    className="text-[11px] font-semibold"
                    iconClassName="size-3"
                    gapClassName="gap-0.5"
                  />
                )}
              </span>
            ) : (
              <span className="rounded-full border border-border/70 bg-muted/40 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                {t.logs.firstEntry}
              </span>
            )}
          </div>
        </div>

        {/* Gacha State Pills */}
        <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
          <span className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-muted/35 px-2 py-1 text-[11px] font-medium text-foreground">
            <UserRound className="size-3 text-accent" />
            <span>{formatNumber(log.pity)}/90</span>
          </span>
          <span
            className={`inline-flex items-center rounded-lg border px-2 py-1 text-[11px] font-semibold ${
              log.guaranteed
                ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
                : 'border-border/70 bg-muted/35 text-muted-foreground'
            }`}
          >
            {log.guaranteed ? t.logs.guaranteed : '50/50'}
          </span>
          <span
            title={interpolate(t.logs.radianceStatus, {
              counter: formatNumber(log.capturingRadianceCounter),
              estimate: getRadianceEstimateLabel(log.capturingRadianceCounter, t, formatNumber),
            })}
            className="inline-flex items-center rounded-lg border border-accent-secondary/25 bg-accent-secondary/10 px-2 py-1 text-[11px] font-medium text-accent-secondary"
          >
            CR {formatNumber(log.capturingRadianceCounter)}/3
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium ${
              log.fatePoints > 0
                ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
                : 'border-border/70 bg-muted/35 text-muted-foreground'
            }`}
          >
            <Sword className="size-3" />
            <span>
              {formatNumber(log.weaponPity)}/80 · {formatNumber(log.fatePoints)}/1 {t.logs.fatePointsAbbreviation}
            </span>
          </span>
        </div>
      </div>

      {/* Right: Actions / Inline Delete Confirmation */}
      <div className="flex shrink-0 items-center justify-end gap-1.5">
        {isConfirmingDelete ? (
          <>
            <button
              type="button"
              disabled={isDeleting}
              onClick={onCancelDelete}
              className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-muted-foreground hover:bg-muted disabled:opacity-50"
            >
              {t.logs.cancel}
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={onConfirmDelete}
              className="h-8 rounded-lg bg-destructive px-2.5 text-xs font-semibold text-white hover:bg-destructive/90 disabled:opacity-50"
            >
              {isDeleting ? t.logs.deleting : t.logs.delete}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onEdit}
              aria-label={interpolate(t.logs.editEntryFrom, {
                date: formatDate(log.date, { dateStyle: 'medium' }),
              })}
              title={t.logs.editEntry}
              className="icon-button size-8"
            >
              <Pencil className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={onRequestDelete}
              aria-label={interpolate(t.logs.deleteEntryFrom, {
                date: formatDate(log.date, { dateStyle: 'medium' }),
              })}
              title={t.logs.deleteEntry}
              className="icon-button size-8 hover:text-destructive"
            >
              <Trash2 className="size-3.5" />
            </button>
          </>
        )}
      </div>
    </article>
  )
}

function LogEditDialog({
  log,
  previousLog,
  isSaving,
  error,
  onClose,
  onSave,
}: {
  log: Log
  previousLog: Log | null
  isSaving: boolean
  error: string
  onClose: () => void
  onSave: (payload: UpdatedLogPayload) => Promise<void>
}) {
  const { t, formatDate, formatNumber } = useLanguage()
  const [date, setDate] = useState(formatDayFirstDate(log.date))
  const [version, setVersion] = useState(log.version)
  const [primos, setPrimos] = useState(String(log.primos))
  const [wishes, setWishes] = useState(String(log.wishes))
  const [pity, setPity] = useState(String(log.pity))
  const [guaranteed, setGuaranteed] = useState(Boolean(log.guaranteed))
  const [capturingRadianceCounter, setCapturingRadianceCounter] = useState(String(log.capturingRadianceCounter))
  const [weaponPity, setWeaponPity] = useState(String(log.weaponPity))
  const [fatePoints, setFatePoints] = useState(String(log.fatePoints))
  const [pityDetailsOpen, setPityDetailsOpen] = useState(false)
  const [localError, setLocalError] = useState('')

  const versionSuggestions = useMemo(
    () =>
      [...new Set([...gameVersions].sort((a, b) => b.startsOn.localeCompare(a.startsOn)).map((v) => getVersionLabel(v)))],
    [],
  )

  const safePrimos = Math.max(0, Number(primos) || 0)
  const safeWishes = Math.max(0, Number(wishes) || 0)
  const totalToday = Math.floor(safePrimos / 160) + safeWishes
  const previousTotal = previousLog ? getTotalWishes(previousLog) : null
  const delta = previousTotal === null ? null : totalToday - previousTotal
  const crCounterValue = Number(capturingRadianceCounter)
  const todayFormatted = getTodayFormatted()
  const activeError = localError || error

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSaving) return
    setLocalError('')

    const storedDate = parseDayFirstDate(date.trim())
    if (!storedDate) {
      setLocalError(t.logs.validDateError)
      return
    }

    const trimmedVersion = version.trim()
    if (!trimmedVersion) {
      setLocalError(t.logs.versionRequired)
      return
    }

    const parsedPrimos = Number(primos)
    const parsedWishes = Number(wishes)
    if (!Number.isFinite(parsedPrimos) || parsedPrimos < 0 || !Number.isFinite(parsedWishes) || parsedWishes < 0) {
      setLocalError(t.logs.balancesNonNegative)
      return
    }

    const parsedPity = Number(pity)
    if (!Number.isInteger(parsedPity) || parsedPity < 0 || parsedPity > 89) {
      setPityDetailsOpen(true)
      setLocalError(t.logs.characterPityError)
      return
    }

    const parsedWeaponPity = Number(weaponPity)
    if (!Number.isInteger(parsedWeaponPity) || parsedWeaponPity < 0 || parsedWeaponPity > 79) {
      setPityDetailsOpen(true)
      setLocalError(t.logs.weaponPityError)
      return
    }

    void onSave({
      date: storedDate,
      version: trimmedVersion,
      primos: Math.floor(parsedPrimos),
      wishes: Math.floor(parsedWishes),
      pity: parsedPity,
      guaranteed,
      capturingRadianceCounter: Number(capturingRadianceCounter),
      weaponPity: parsedWeaponPity,
      fatePoints: Number(fatePoints),
      lightracePity: log.lightracePity,
      lightraceFatePoints: log.lightraceFatePoints,
    })
  }

  return (
    <AppDialog ariaLabel={interpolate(t.logs.editEntryFrom, {
      date: formatDate(log.date, { dateStyle: 'medium' }),
    })} onClose={onClose}>
      <div className="mx-auto my-auto w-full max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div>
          <p className="eyebrow">{t.logs.logbookEntry}</p>
          <h2 className="mt-1 font-display text-2xl font-bold">{t.logs.editEntryHeading}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {interpolate(t.logs.editEntryDescription, {
              date: formatDate(log.date, { dateStyle: 'medium' }),
            })}
          </p>
        </div>

        <form noValidate onSubmit={handleSubmit} className="mt-5 grid gap-5">
          <section className="grid gap-4">
            <p className="eyebrow">{t.logs.balanceSnapshot}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field">
                <span className="inline-flex items-center gap-1.5">
                  {t.logs.primogems} <img src="/assets/primogem.png" alt="" aria-hidden="true" className="block size-4 object-contain" />
                </span>
                <input
                  required
                  min="0"
                  type="number"
                  value={primos}
                  onChange={(event) => setPrimos(event.target.value)}
                />
              </label>
              <label className="field">
                <span>{t.logs.directFates}</span>
                <input
                  required
                  min="0"
                  type="number"
                  value={wishes}
                  onChange={(event) => setWishes(event.target.value)}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 px-4 py-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {t.logs.totalForEntry}
                </p>
                <p className="mt-0.5 text-lg font-semibold text-foreground">
                  {formatNumber(totalToday)} {t.logs.wishes}
                </p>
              </div>
              {delta !== null ? (
                <div className="text-right">
                  <p className="text-[11px] text-muted-foreground">
                    {interpolate(t.logs.previousBalance, { count: formatNumber(previousTotal ?? 0) })}
                  </p>
                  <p
                    className={`text-sm font-semibold ${
                      delta > 0 ? 'text-emerald-300' : delta < 0 ? 'text-rose-300' : 'text-muted-foreground'
                    }`}
                  >
                    {delta > 0 ? `+${formatNumber(delta)}` : delta < 0 ? formatNumber(delta) : t.logs.noChangeWishes} {t.logs.wishes}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">{t.logs.earliestEntry}</p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="field">
                <span>{t.logs.date}</span>
                <div className="flex gap-2">
                  <input
                    required
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder={t.logs.dayFirstDatePlaceholder}
                    value={date}
                    onChange={(event) => setDate(event.target.value)}
                    className="min-w-0 flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => setDate(todayFormatted)}
                    className="h-10 shrink-0 rounded-lg border border-border bg-secondary px-3 text-xs font-semibold transition-colors hover:bg-secondary/80"
                  >
                    {t.logs.today}
                  </button>
                </div>
              </div>
              <label className="field">
                <span>{t.logs.gameVersion}</span>
                <input
                  required
                  list="logbook-version-options"
                  value={version}
                  onChange={(event) => setVersion(event.target.value)}
                  placeholder={t.logs.versionPlaceholder}
                />
                <datalist id="logbook-version-options">
                  {versionSuggestions.map((label) => (
                    <option key={label} value={label} label={localizeVersionLabel(label, t)} />
                  ))}
                </datalist>
              </label>
            </div>
          </section>

          <details
            open={pityDetailsOpen}
            onToggle={(event) => setPityDetailsOpen(event.currentTarget.open)}
            className="rounded-xl border border-border bg-muted/20 p-4"
          >
            <summary className="cursor-pointer select-none text-sm font-semibold">
              {t.logs.updatePity}
            </summary>

            <div className="mt-4 grid gap-4">
              <label className="field">
                <span>{t.logs.characterPity}</span>
                <input
                  min="0"
                  max="89"
                  type="number"
                  value={pity}
                  onChange={(event) => setPity(event.target.value)}
                />
                <span className="text-[11px] font-normal leading-relaxed text-muted-foreground">
                  {t.logs.pullsSinceFiveStar}
                </span>
              </label>

              <fieldset className="min-w-0">
                <legend className="text-xs font-medium">{t.logs.fiftyFiftyStatus}</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={!guaranteed}
                    onClick={() => setGuaranteed(false)}
                    className={`flex min-h-11 flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors ${
                      !guaranteed
                        ? 'border-accent bg-accent/10 text-foreground'
                        : 'border-border bg-background text-muted-foreground hover:bg-muted/50'
                    }`}
                  >
                    <span className="text-sm font-semibold">{t.logs.onFiftyFifty}</span>
                    <span className="text-[11px] font-normal text-muted-foreground">{t.logs.lastFeatured}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={guaranteed}
                    onClick={() => setGuaranteed(true)}
                    className={`flex min-h-11 flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors ${
                      guaranteed
                        ? 'border-accent bg-accent/10 text-foreground'
                        : 'border-border bg-background text-muted-foreground hover:bg-muted/50'
                    }`}
                  >
                    <span className="text-sm font-semibold">{t.logs.guaranteed}</span>
                    <span className="text-[11px] font-normal text-muted-foreground">{t.logs.lastStandard}</span>
                  </button>
                </div>
              </fieldset>

              {guaranteed ? (
                <p
                  role="status"
                  className="rounded-lg border border-accent-secondary/25 bg-accent-secondary/5 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground"
                >
                  {interpolate(t.logs.nextFeaturedGuaranteed, {
                    counter: formatNumber(crCounterValue),
                    label: getRadianceEstimateLabel(crCounterValue, t, formatNumber),
                  })}
                </p>
              ) : (
                <label className="field">
                  <span>{t.logs.capturingRadianceCounter}</span>
                  <select
                    value={capturingRadianceCounter}
                    onChange={(event) => setCapturingRadianceCounter(event.target.value)}
                  >
                    <option value="0">{t.logs.standardFiftyFifty}</option>
                    <option value="1">{t.logs.oneLossDefault}</option>
                    <option value="2">{interpolate(t.logs.twoLosses, {
                      label: getRadianceEstimateLabel(2, t, formatNumber),
                    })}</option>
                    <option value="3">{t.logs.nextGuaranteed}</option>
                  </select>
                  <span className="text-[11px] font-normal leading-relaxed text-muted-foreground">
                    Winning a normal 50/50 decreases by 1; losing without Radiance increases by 1; triggering Radiance resets to 1.
                  </span>
                </label>
              )}

              <details className="border-t border-border pt-3">
                <summary className="cursor-pointer select-none text-xs font-semibold text-muted-foreground hover:text-foreground">
                {t.logs.weaponBanner}
                </summary>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <label className="field">
                    <span>{t.logs.weaponPity}</span>
                    <input
                      min="0"
                      max="79"
                      type="number"
                      value={weaponPity}
                      onChange={(event) => setWeaponPity(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>{t.logs.fatePointsEpitomizedPath}</span>
                    <select value={fatePoints} onChange={(event) => setFatePoints(event.target.value)}>
                      <option value="0">{t.logs.zeroPoints}</option>
                      <option value="1">{t.logs.onePointGuaranteed}</option>
                    </select>
                  </label>
                  <p className="text-[11px] leading-relaxed text-muted-foreground sm:col-span-2">
                    {t.logs.fatePointsExpire}
                  </p>
                </div>
              </details>
            </div>
          </details>

          {activeError && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {activeError}
            </p>
          )}

          <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-col-reverse gap-2 border-t border-border bg-card/95 px-6 py-4 sm:flex-row sm:justify-end">
            <button type="button" disabled={isSaving} onClick={onClose}>
              {t.logs.cancel}
            </button>
            <button type="submit" data-dialog-primary="true" disabled={isSaving}>
              {isSaving ? t.logs.saving : t.logs.saveChanges}
            </button>
          </div>
        </form>
      </div>
    </AppDialog>
  )
}