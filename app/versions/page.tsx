'use client'

import { useMemo, useRef, useState } from 'react'
import { CalendarDays, CheckCircle2, ChevronDown, Clock, Info, Sparkles } from 'lucide-react'
import { interpolate, useLanguage } from '@/lib/i18n/context'
import { gameVersions, getVersionStatus, type GameVersion, type VersionStatus } from '@/lib/versions'

type StatusFilter = 'all' | VersionStatus

type VersionGroup = {
  version: string
  phases: Array<{ data: GameVersion; status: VersionStatus }>
  status: VersionStatus
}

function getStatusMeta(status: VersionStatus, t: ReturnType<typeof useLanguage>['t']) {
  if (status === 'current') {
    return {
      label: t.versions.current,
      badgeClass: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300',
      dotClass: 'bg-emerald-400',
      cardClass: 'border-accent/45 bg-accent/[0.06] hover:border-accent/60',
      iconWrapClass: 'bg-accent/15 text-accent ring-accent/25',
    }
  }
  if (status === 'upcoming') {
    return {
      label: t.versions.estimatedDate,
      badgeClass: 'border-accent-secondary/30 bg-accent-secondary/12 text-accent-secondary',
      dotClass: 'bg-accent-secondary',
      cardClass: 'border-border/80 bg-card/70 hover:border-accent-secondary/40',
      iconWrapClass: 'bg-accent-secondary/12 text-accent-secondary ring-accent-secondary/20',
    }
  }
  return {
    label: t.versions.ended,
    badgeClass: 'border-border/70 bg-muted/60 text-muted-foreground',
    dotClass: 'bg-muted-foreground/70',
    cardClass: 'border-border/70 bg-card/50 hover:border-border',
    iconWrapClass: 'bg-muted/60 text-muted-foreground ring-border/50',
  }
}

export default function VersionsPage() {
  const { t, formatDate, formatNumber } = useLanguage()
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [showEarlier, setShowEarlier] = useState(false)
  const [showLater, setShowLater] = useState(false)
  const earlierPillRef = useRef<HTMLButtonElement>(null)
  const laterPillRef = useRef<HTMLButtonElement>(null)

  function toggleCollapsible(
    isCurrentlyOpen: boolean,
    setOpen: (value: boolean) => void,
    pillRef: React.RefObject<HTMLButtonElement | null>,
  ) {
    const nextOpen = !isCurrentlyOpen
    setOpen(nextOpen)
    if (!nextOpen && pillRef.current) {
      const rect = pillRef.current.getBoundingClientRect()
      if (rect.top < 16 || rect.bottom > window.innerHeight - 16) {
        const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        pillRef.current.scrollIntoView({
          behavior: prefersReduced ? 'auto' : 'smooth',
          block: 'nearest',
        })
      }
    }
  }

  const enrichedVersions = useMemo(
    () => gameVersions.map((data) => ({ data, status: getVersionStatus(data) })),
    [],
  )

  const counts = useMemo(() => {
    let current = 0
    let upcoming = 0
    let past = 0
    for (const item of enrichedVersions) {
      if (item.status === 'current') current++
      else if (item.status === 'upcoming') upcoming++
      else past++
    }
    return { all: enrichedVersions.length, current, upcoming, past }
  }, [enrichedVersions])

  const currentPhase = useMemo(
    () => enrichedVersions.find((item) => item.status === 'current')?.data ?? null,
    [enrichedVersions],
  )

  const nextPhase = useMemo(
    () => enrichedVersions.find((item) => item.status === 'upcoming')?.data ?? null,
    [enrichedVersions],
  )

  const filteredVersions = useMemo(
    () => (statusFilter === 'all' ? enrichedVersions : enrichedVersions.filter((item) => item.status === statusFilter)),
    [enrichedVersions, statusFilter],
  )

  const groupedVersions = useMemo<VersionGroup[]>(() => {
    const groups: VersionGroup[] = []
    for (const item of filteredVersions) {
      const existing = groups[groups.length - 1]
      if (existing && existing.version === item.data.version) {
        existing.phases.push(item)
        if (item.status === 'current') existing.status = 'current'
        else if (existing.status === 'past' && item.status === 'upcoming') existing.status = 'upcoming'
      } else {
        groups.push({
          version: item.data.version,
          phases: [item],
          status: item.status,
        })
      }
    }
    return groups
  }, [filteredVersions])

  const uniqueVersionCount = useMemo(
    () => new Set(gameVersions.map((item) => item.version)).size,
    [],
  )

  const { earlierGroups, focusGroups, laterGroups } = useMemo(() => {
    if (statusFilter !== 'all') {
      return { earlierGroups: [] as VersionGroup[], focusGroups: groupedVersions, laterGroups: [] as VersionGroup[] }
    }
    const currentIndex = groupedVersions.findIndex((group) => group.status === 'current')
    if (currentIndex === -1) {
      return { earlierGroups: [] as VersionGroup[], focusGroups: groupedVersions, laterGroups: [] as VersionGroup[] }
    }
    const visibleStart = Math.max(0, currentIndex - 1)
    const visibleEnd = Math.min(groupedVersions.length, currentIndex + 2)
    return {
      earlierGroups: groupedVersions.slice(0, visibleStart),
      focusGroups: groupedVersions.slice(visibleStart, visibleEnd),
      laterGroups: groupedVersions.slice(visibleEnd),
    }
  }, [groupedVersions, statusFilter])

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-[1280px] px-5 py-6 sm:px-8 lg:px-10 lg:py-9">
        {/* Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">{t.versions.releaseSchedule}</p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">{t.versions.pageTitle}</h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              {t.versions.pageDescription}
            </p>
          </div>
          <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-border/80 bg-muted/40 px-3 py-1.5 text-xs font-medium text-muted-foreground tabular-nums">
            <CalendarDays className="size-3.5 text-accent" />
            <span>{interpolate(t.versions.countSummary, {
              versions: formatNumber(uniqueVersionCount),
              phases: formatNumber(counts.all),
            })}</span>
          </span>
        </header>

        {/* 1 · Overview */}
        <section aria-labelledby="versions-overview-heading" className="mt-7">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="versions-overview-heading" className="eyebrow">{t.versions.overview}</h2>
            {currentPhase && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {interpolate(t.versions.activePhase, {
                  version: currentPhase.version,
                  phase: formatNumber(currentPhase.phase),
                })}
              </span>
            )}
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {/* Current Phase Hero Card */}
            <div className="panel flex flex-col justify-between border-accent/25 bg-gradient-to-br from-accent/[0.08] via-card/90 to-card p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t.versions.currentPhase}
                </p>
                <span className="metric-icon metric-orange rounded-lg">
                  <Sparkles className="size-4" />
                </span>
              </div>
              {currentPhase ? (
                <>
                  <div className="mt-2.5 flex flex-wrap items-baseline gap-2">
                    <span className="font-display text-3xl font-bold tracking-tight tabular-nums">
                      {currentPhase.version}
                    </span>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                      {interpolate(t.versions.phase, { phase: formatNumber(currentPhase.phase) })}
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground tabular-nums">
                    {formatDate(currentPhase.startsOn, { dateStyle: 'medium' })} – {formatDate(currentPhase.endsOn, { dateStyle: 'medium' })}
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-2.5 font-display text-2xl font-bold text-muted-foreground">—</p>
                  <p className="mt-2 text-[11px] text-muted-foreground">{t.versions.noActivePhase}</p>
                </>
              )}
            </div>

            {/* Next Phase Card */}
            <div className="panel flex flex-col justify-between border-border/80 bg-card/70 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t.versions.nextPhase}
                </p>
                <span className="metric-icon metric-blue rounded-lg">
                  <Clock className="size-4" />
                </span>
              </div>
              {nextPhase ? (
                <>
                  <div className="mt-2.5 flex flex-wrap items-baseline gap-2">
                    <span className="font-display text-3xl font-bold tracking-tight tabular-nums">
                      {nextPhase.version}
                    </span>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                      {interpolate(t.versions.phase, { phase: formatNumber(nextPhase.phase) })}
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground tabular-nums">
                    {interpolate(t.versions.starts, {
                      date: formatDate(nextPhase.startsOn, { dateStyle: 'medium' }),
                    })}
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-2.5 font-display text-2xl font-bold text-muted-foreground">—</p>
                  <p className="mt-2 text-[11px] text-muted-foreground">{t.versions.noUpcomingPhase}</p>
                </>
              )}
            </div>

            {/* Upcoming Count */}
            <div className="panel flex flex-col justify-between border-border/80 bg-card/70 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t.versions.upcoming}
                </p>
                <span className="metric-icon metric-purple rounded-lg">
                  <CalendarDays className="size-4" />
                </span>
              </div>
              <p className="mt-2.5 font-display text-3xl font-bold tracking-tight tabular-nums">
                {formatNumber(counts.upcoming)}
              </p>
              <p className="mt-2 text-[11px] text-muted-foreground">
                {interpolate(t.versions.estimatedFuturePhases, {
                  plural: counts.upcoming === 1 ? '' : 's',
                })}
              </p>
            </div>

            {/* Ended Count */}
            <div className="panel flex flex-col justify-between border-border/80 bg-card/70 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t.versions.ended}
                </p>
                <span className="metric-icon metric-green rounded-lg">
                  <CheckCircle2 className="size-4" />
                </span>
              </div>
              <p className="mt-2.5 font-display text-3xl font-bold tracking-tight tabular-nums">
                {formatNumber(counts.past)}
              </p>
              <p className="mt-2 text-[11px] text-muted-foreground">
                {interpolate(t.versions.completedPhases, {
                  plural: counts.past === 1 ? '' : 's',
                })}
              </p>
            </div>
          </div>
        </section>

        {/* 2 · Configured Phases */}
        <section aria-labelledby="versions-schedule-heading" className="mt-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="versions-schedule-heading" className="eyebrow">{t.versions.configuredPhases}</h2>
            <span className="text-xs text-muted-foreground tabular-nums">
              {statusFilter === 'all'
                ? interpolate(t.versions.totalPhases, {
                    count: formatNumber(counts.all),
                    plural: counts.all === 1 ? '' : 's',
                  })
                : interpolate(t.versions.showingPhases, {
                    shown: formatNumber(filteredVersions.length),
                    total: formatNumber(counts.all),
                  })}
            </span>
          </div>

          {/* Filter Toolbar */}
          <div className="panel flex flex-col gap-3 border-border/80 bg-card/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div
              className="flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-muted/35 p-1"
              role="group"
              aria-label={t.versions.filterByStatus}
            >
              {(
                [
                  { key: 'all', label: t.versions.all, count: counts.all },
                  { key: 'current', label: t.versions.current, count: counts.current },
                  { key: 'upcoming', label: t.versions.upcomingFilter, count: counts.upcoming },
                  { key: 'past', label: t.versions.endedFilter, count: counts.past },
                ] as const
              )
                .filter((item) => item.key === 'all' || item.count > 0)
                .map((item) => {
                  const active = statusFilter === item.key
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(item.key)}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                        active
                          ? 'bg-accent text-accent-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <span>{item.label}</span>
                      <span className={`rounded-full px-1.5 text-[10px] tabular-nums ${active ? 'bg-black/15' : 'bg-muted'}`}>
                        {formatNumber(item.count)}
                      </span>
                    </button>
                  )
                })}
            </div>

            {statusFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className="inline-flex h-8 w-fit items-center rounded-lg border border-border/80 bg-background px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {t.versions.showAllPhases}
              </button>
            )}
          </div>

          {/* Grouped Version List */}
          {groupedVersions.length > 0 ? (
            <div className="mt-5 space-y-6">
              {earlierGroups.length > 0 && (
                <div>
                  <div className="flex justify-center">
                    <button
                      ref={earlierPillRef}
                      type="button"
                      aria-expanded={showEarlier}
                      aria-controls="earlier-versions-panel"
                      onClick={() => toggleCollapsible(showEarlier, setShowEarlier, earlierPillRef)}
                      className="inline-flex h-9 items-center gap-2 rounded-full border border-border/80 bg-card/70 px-4 text-xs font-semibold text-muted-foreground shadow-sm transition-[transform,color,border-color,background-color] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:border-accent/40 hover:bg-card hover:text-foreground active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
                    >
                      <span>
                        {showEarlier
                          ? t.versions.hideEarlier
                          : interpolate(t.versions.showEarlier, {
                              count: formatNumber(earlierGroups.length),
                              plural: earlierGroups.length === 1 ? '' : 's',
                            })}
                      </span>
                      <ChevronDown
                        aria-hidden="true"
                        className={`size-3.5 transition-transform ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
                          showEarlier ? 'rotate-180 duration-[420ms]' : 'duration-[300ms]'
                        }`}
                      />
                    </button>
                  </div>
                  <div
                    id="earlier-versions-panel"
                    aria-hidden={!showEarlier}
                    inert={!showEarlier ? true : undefined}
                    className={`grid transition-[grid-template-rows] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
                      showEarlier ? 'grid-rows-[1fr] duration-[460ms]' : 'grid-rows-[0fr] duration-[320ms]'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="space-y-6 pt-5">
                        {earlierGroups.map((group, index) => {
                          const total = Math.min(earlierGroups.length, 6)
                          const clamped = Math.min(index, 5)
                          const delayMs = showEarlier ? clamped * 35 : (total - 1 - clamped) * 24
                          return (
                            <div
                              key={group.version}
                              style={{ transitionDelay: `${delayMs}ms` }}
                              className={`origin-top transition-[opacity,transform] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transform-none motion-reduce:transition-none ${
                                showEarlier
                                  ? 'translate-y-0 scale-100 opacity-100 duration-[440ms]'
                                  : '-translate-y-2.5 scale-[0.97] opacity-0 duration-[280ms]'
                              }`}
                            >
                              <VersionGroupBlock group={group} />
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {focusGroups.map((group) => (
                <VersionGroupBlock key={group.version} group={group} />
              ))}

              {laterGroups.length > 0 && (
                <div>
                  <div
                    id="upcoming-versions-panel"
                    aria-hidden={!showLater}
                    inert={!showLater ? true : undefined}
                    className={`grid transition-[grid-template-rows] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
                      showLater ? 'grid-rows-[1fr] duration-[460ms]' : 'grid-rows-[0fr] duration-[320ms]'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="space-y-6 pb-5">
                        {laterGroups.map((group, index) => {
                          const total = Math.min(laterGroups.length, 6)
                          const clamped = Math.min(index, 5)
                          const delayMs = showLater ? clamped * 35 : (total - 1 - clamped) * 24
                          return (
                            <div
                              key={group.version}
                              style={{ transitionDelay: `${delayMs}ms` }}
                              className={`origin-bottom transition-[opacity,transform] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transform-none motion-reduce:transition-none ${
                                showLater
                                  ? 'translate-y-0 scale-100 opacity-100 duration-[440ms]'
                                  : '-translate-y-2.5 scale-[0.97] opacity-0 duration-[280ms]'
                              }`}
                            >
                              <VersionGroupBlock group={group} />
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-center">
                    <button
                      ref={laterPillRef}
                      type="button"
                      aria-expanded={showLater}
                      aria-controls="upcoming-versions-panel"
                      onClick={() => toggleCollapsible(showLater, setShowLater, laterPillRef)}
                      className="inline-flex h-9 items-center gap-2 rounded-full border border-border/80 bg-card/70 px-4 text-xs font-semibold text-muted-foreground shadow-sm transition-[transform,color,border-color,background-color] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:border-accent/40 hover:bg-card hover:text-foreground active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
                    >
                      <span>
                        {showLater
                          ? t.versions.hideUpcoming
                          : interpolate(t.versions.showUpcoming, {
                              count: formatNumber(laterGroups.length),
                              plural: laterGroups.length === 1 ? '' : 's',
                            })}
                      </span>
                      <ChevronDown
                        aria-hidden="true"
                        className={`size-3.5 transition-transform ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
                          showLater ? 'rotate-180 duration-[420ms]' : 'duration-[300ms]'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-5 flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border/80 bg-muted/10 px-5 py-12 text-center">
              <p className="text-sm text-muted-foreground">{t.versions.noMatchingPhases}</p>
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className="inline-flex h-8 items-center rounded-lg border border-border bg-card px-3 text-xs font-semibold text-accent hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {t.versions.clearFilter}
              </button>
            </div>
          )}

          {/* Subtle Estimate Note */}
          <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-accent-secondary/25 bg-accent-secondary/[0.06] px-4 py-3 text-xs leading-relaxed text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0 text-accent-secondary" />
            <p>
              {t.versions.estimateNote}
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}

function VersionGroupBlock({ group }: { group: VersionGroup }) {
  const { t, formatDate, formatNumber } = useLanguage()
  const groupMeta = getStatusMeta(group.status, t)
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-border/80 bg-muted/50 px-2.5 py-1 text-xs font-semibold text-foreground tabular-nums">
            {interpolate(t.versions.versionLabel, { version: group.version })}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {interpolate(t.versions.phaseCount, {
              count: formatNumber(group.phases.length),
              plural: group.phases.length === 1 ? '' : 's',
            })}
          </span>
        </div>
        {group.status === 'current' && (
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${groupMeta.badgeClass}`}>
            <span className={`size-1.5 rounded-full ${groupMeta.dotClass}`} />
            {t.versions.liveVersion}
          </span>
        )}
      </div>

      <ol className="grid gap-2.5" aria-label={interpolate(t.versions.phasesForVersion, { version: group.version })}>
        {group.phases.map(({ data: version, status }) => {
          const meta = getStatusMeta(status, t)
          const StatusIcon = status === 'current' ? Sparkles : status === 'upcoming' ? Clock : CheckCircle2
          return (
            <li
              key={version.id}
              className={`panel flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${meta.cardClass}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className={`grid size-9 shrink-0 place-items-center rounded-xl ring-1 ${meta.iconWrapClass}`}>
                  <StatusIcon aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-foreground tabular-nums">
                      {version.version}
                    </span>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {interpolate(t.versions.phase, { phase: formatNumber(version.phase) })}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {formatDate(version.startsOn, { dateStyle: 'medium' })} – {formatDate(version.endsOn, { dateStyle: 'medium' })}
                  </p>
                </div>
              </div>

              <span
                className={`inline-flex w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold ${meta.badgeClass}`}
              >
                <span aria-hidden="true" className={`size-1.5 rounded-full ${meta.dotClass}`} />
                {meta.label}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
