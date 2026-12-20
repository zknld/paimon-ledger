'use client'

import Link from 'next/link'
import { useContext, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import {
  CalendarDays,
  ChevronRight,
  Plus,
  ShieldCheck,
  Sparkles,
  Sword,
  TrendingUp,
  UsersRound,
  WalletCards,
  Zap,
} from 'lucide-react'
import { DashboardReadyContext, notifySidebarDataChanged, SIDEBAR_DATA_CHANGED_EVENT } from '@/components/sidebar'
import { AppDialog } from '@/components/app-dialog'
import { PrimogemAmount } from '@/components/primogem-amount'
import { WishAmount } from '@/components/wish-amount'
import { fetchJson } from '@/lib/client-fetch'
import { sortLogsNewestFirst } from '@/lib/daily-log-query'
import { getEffectiveCurrentVersion, formatDayFirstDate, formatVersionDate, getTargetVersionTiming, getVersionLabel, getVersionSchedule, getVersionStatus, getVersionWindow, parseDayFirstDate, type TargetVersionTiming } from '@/lib/versions'
import { calculateAverageDailyPrimogemChange, calculateGachaProjection, calculateGoalProjection, calculateWeaponGuaranteedCost, getCapturingRadianceEstimateLabel, getCapturingRadiancePercentageLabel, summarizeBalanceChange } from '@/lib/calculations'
import { getWin50Percent, hasPersonalGachaStats, type UserProfileSettings } from '@/lib/user-profile'

type Goal = {
  id: number
  name: string
  targetWishes: number
  targetCharacterCopies: number
  targetWeaponCopies: number
  targetWeaponName: string | null
  characters?: Array<{ name: string }>
  targetVersion: string | null
  status: 'active' | 'archived' | 'completed'
}

type Log = {
  id: number
  goalId: number
  goalName: string
  date: string
  version: string
  primos: number
  wishes: number
  pity: number
  guaranteed: boolean
  capturingRadianceCounter: number
  weaponPity: number
  fatePoints: number
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)
}

export default function Page() {
  const notifyDashboardReady = useContext(DashboardReadyContext)
  const [goals, setGoals] = useState<Goal[]>([])
  const [activeGoal, setActiveGoal] = useState<Goal | null>(null)
  const [logs, setLogs] = useState<Log[]>([])
  const [userProfile, setUserProfile] = useState<UserProfileSettings | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [hasLoadedProfile, setHasLoadedProfile] = useState(false)
  const [logsLoadedForGoalId, setLogsLoadedForGoalId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [showLogForm, setShowLogForm] = useState(false)
  const [isSavingLog, setIsSavingLog] = useState(false)
  const [logFormError, setLogFormError] = useState('')
  const [primos, setPrimos] = useState('')
  const [wishes, setWishes] = useState('')
  const [pity, setPity] = useState('')
  const [guaranteed, setGuaranteed] = useState(false)
  const [capturingRadianceCounter, setCapturingRadianceCounter] = useState('1')
  const [weaponPity, setWeaponPity] = useState('0')
  const [fatePoints, setFatePoints] = useState('0')
  const [logDate, setLogDate] = useState(formatDayFirstDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())))

  useEffect(() => {
    function loadProfile() {
      fetchJson<UserProfileSettings>('/api/profile')
        .then(setUserProfile)
        .catch(() => setUserProfile(null))
        .finally(() => setHasLoadedProfile(true))
    }

    loadProfile()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadProfile)
    return () => window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadProfile)
  }, [])

  useEffect(() => {
    function loadGoals() {
      fetchJson<Goal[]>('/api/goals')
        .then((nextGoals) => {
          setGoals(nextGoals)
          setActiveGoal((currentGoal) => nextGoals.find((goal) => goal.id === currentGoal?.id) ?? nextGoals[0] ?? null)
        })
        .catch(() => setError('Could not load your goals.'))
        .finally(() => setIsLoading(false))
    }

    loadGoals()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadGoals)
    return () => window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadGoals)
  }, [])

  useEffect(() => {
    if (!activeGoal) {
      setLogs([])
      return
    }
    const goalId = activeGoal.id
    let active = true

    function loadLogs() {
      fetchJson<Log[]>(`/api/logs?goalId=${goalId}`)
        .then((nextLogs) => {
          if (!active) return
          setLogs(nextLogs)
          setLogsLoadedForGoalId(goalId)
        })
        .catch(() => {
          if (!active) return
          setError('Could not load logs for this goal.')
          setLogsLoadedForGoalId(goalId)
        })
    }

    loadLogs()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadLogs)
    return () => {
      active = false
      window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadLogs)
    }
  }, [activeGoal])

  const hasLoadedInitialDashboardData = !isLoading && hasLoadedProfile && (!activeGoal || logsLoadedForGoalId === activeGoal.id)

  useEffect(() => {
    if (hasLoadedInitialDashboardData) notifyDashboardReady()
  }, [hasLoadedInitialDashboardData, notifyDashboardReady])

  const activeLogs = activeGoal && logsLoadedForGoalId === activeGoal.id ? logs : []
  const current = activeLogs[0] ?? { primos: 0, wishes: 0, pity: 0, guaranteed: false, capturingRadianceCounter: 1, weaponPity: 0, fatePoints: 0 }
  const todayLabel = formatDayFirstDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()))
  const available = Math.floor(current.primos / 160) + current.wishes
  const usesPersonalCharacterStats = userProfile ? hasPersonalGachaStats(userProfile.characterStats) : false
  const usesPersonalWeaponStats = userProfile ? hasPersonalGachaStats(userProfile.weaponStats) : false
  const characterProjectionInput = {
    characterPity: current.pity,
    characterGuaranteed: current.guaranteed,
    capturingRadianceCounter: current.capturingRadianceCounter,
    targetCharacterCopies: activeGoal?.targetCharacterCopies ?? 0,
    characterProfile: userProfile && usesPersonalCharacterStats
      ? {
          pityAverage: userProfile.characterStats.pityAverage,
          win50Percent: getWin50Percent(userProfile.characterStats),
        }
      : undefined,
  }
  const weaponProjectionInput = {
    weaponPity: current.weaponPity,
    fatePoints: current.fatePoints,
    targetCopies: activeGoal?.targetWeaponCopies ?? 0,
    weaponProfile: userProfile && usesPersonalWeaponStats
      ? {
          pityAverage: userProfile.weaponStats.pityAverage,
          win50Percent: getWin50Percent(userProfile.weaponStats),
        }
      : undefined,
  }
  const projection = calculateGachaProjection({ ...characterProjectionInput, primogems: current.primos, directWishes: current.wishes })
  const weaponProjection = calculateWeaponGuaranteedCost({ ...weaponProjectionInput, availableWishes: available })
  const goalProjection = calculateGoalProjection({ availableWishes: available, character: characterProjectionInput, weapon: weaponProjectionInput })
  const progress = activeGoal ? Math.min(100, Math.round((available / activeGoal.targetWishes) * 100)) : 0
  const versionSchedule = getVersionSchedule()
  const chartPoints = useMemo(() => {
    return [...activeLogs].reverse().map((log) => ({
      id: log.id,
      date: log.date,
      primogems: log.primos,
      directWishes: log.wishes,
      totalWishes: log.primos / 160 + log.wishes,
    }))
  }, [activeLogs])
  const averageDailyPrimogemGain = useMemo(() => calculateAverageDailyPrimogemChange(activeLogs.map((log) => ({
    date: log.date,
    primogems: log.primos,
  }))), [activeLogs])

  async function activateGoal(goal: Goal) {
    if (goal.status === 'active') {
      setActiveGoal(goal)
      return true
    }
    try {
      const response = await fetch(`/api/goals?id=${goal.id}`, { method: 'PATCH' })
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null
        setError(result?.error ?? 'Could not activate the goal.')
        return false
      }
      const activatedGoal = await response.json() as Goal
      setGoals((currentGoals) => currentGoals.map((currentGoal) => currentGoal.id === activatedGoal.id ? activatedGoal : { ...currentGoal, status: currentGoal.status === 'active' ? 'archived' : currentGoal.status }))
      setActiveGoal(activatedGoal)
      setError('')
      notifySidebarDataChanged()
      return true
    } catch {
      setError('Could not reach the server to activate the goal.')
      return false
    }
  }

  async function openLogForm() {
    if (activeGoal?.status !== 'active') {
      if (!activeGoal) return
      const activated = await activateGoal(activeGoal)
      if (!activated) return
    }
    setPrimos(String(current.primos))
    setWishes(String(current.wishes))
    setPity(String(current.pity))
    setGuaranteed(current.guaranteed)
    setCapturingRadianceCounter(String(current.capturingRadianceCounter))
    setWeaponPity(String(current.weaponPity))
    setFatePoints(String(current.fatePoints))
    setLogDate(formatDayFirstDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())))
    setLogFormError('')
    setShowLogForm(true)
  }

  async function addLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!activeGoal || isSavingLog) return
    setLogFormError('')
    const storedDate = parseDayFirstDate(logDate)
    if (!storedDate) {
      setLogFormError('Enter a valid date in DD/MM/YYYY format.')
      return
    }
    setIsSavingLog(true)
    try {
      const response = await fetch('/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goalId: activeGoal.id,
          date: storedDate,
          version: getVersionLabel(getEffectiveCurrentVersion()),
          primos: Number(primos),
          wishes: Number(wishes),
          pity: Number(pity),
          guaranteed,
          capturingRadianceCounter: Number(capturingRadianceCounter),
          weaponPity: Number(weaponPity),
          fatePoints: Number(fatePoints),
        }),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null
        setLogFormError(result?.error ?? 'Could not save the log entry.')
        return
      }
      const log = await response.json() as Log
      setLogs((currentLogs) => sortLogsNewestFirst([log, ...currentLogs]))
      setLogsLoadedForGoalId(activeGoal.id)
      setError('')
      notifySidebarDataChanged()
      setShowLogForm(false)
      setLogDate(formatDayFirstDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())))
    } catch {
      setLogFormError('Could not reach the server. Please try again.')
    } finally {
      setIsSavingLog(false)
    }
  }

  if (isLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
        <div className="flex items-center gap-3">
          <Sparkles className="size-5 animate-spin text-accent" />
          <span>Loading dashboard...</span>
        </div>
      </main>
    )
  }

  if (!activeGoal) {
    return (
      <main className="min-h-screen bg-background text-foreground">
        <div className="flex min-h-screen w-full pb-24 lg:pb-0">
          <section className="flex min-w-0 flex-1 items-center justify-center px-5 py-10 sm:px-8 lg:px-12">
            <div className="max-w-lg text-center">
              <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-accent/10 text-accent ring-1 ring-accent/20">
                <Sparkles className="size-7" />
              </div>
              <p className="eyebrow mt-6">Savings Hub</p>
              <h1 className="mt-2 font-display text-4xl font-bold tracking-tight">Start with a goal.</h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Create a goal to track your Primogems, monitor pity, and forecast your odds for upcoming banners.
              </p>
              <Link
                href="/goals"
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition-transform hover:-translate-y-0.5 active:translate-y-0"
              >
                <Plus className="size-4" /> Create your first goal
              </Link>
              {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
            </div>
          </section>
        </div>
      </main>
    )
  }

  const hasCharacterTarget = activeGoal.targetCharacterCopies > 0
  const hasWeaponTarget = activeGoal.targetWeaponCopies > 0

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen w-full pb-24 lg:pb-0">
        <section className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-12 lg:py-10">
          {/* Main Header */}
          <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-muted/40 px-3 py-1 text-xs text-muted-foreground">
                <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Dashboard</span>
                <span>·</span>
                <span>{todayLabel}</span>
              </div>
              <h1 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">
                Your savings at a glance
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Track your accumulation pace and banner readiness in real time.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="sr-only" htmlFor="dashboard-goal">
                Selected goal
              </label>
              <select
                id="dashboard-goal"
                value={activeGoal.id}
                onChange={(event) => {
                  const goal = goals.find((item) => item.id === Number(event.target.value))
                  if (goal) setActiveGoal(goal)
                }}
                className="h-10 min-w-[210px] max-w-[280px] truncate rounded-xl border border-border/80 bg-card px-3.5 text-sm font-semibold shadow-sm outline-none transition-all hover:border-accent/40 focus:ring-2 focus:ring-accent/20"
              >
                <optgroup label="Active Goals">
                  {goals
                    .filter((goal) => goal.status === 'active')
                    .map((goal) => (
                      <option key={goal.id} value={goal.id}>
                        {goal.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Archived Goals">
                  {goals
                    .filter((goal) => goal.status !== 'active')
                    .map((goal) => (
                      <option key={goal.id} value={goal.id}>
                        {goal.name}
                      </option>
                    ))}
                </optgroup>
              </select>
              <button
                onClick={openLogForm}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-md transition-all hover:-translate-y-0.5 active:translate-y-0"
              >
                <Plus className="size-4" /> Log today
              </button>
            </div>
          </header>

          {error && (
            <div role="alert" className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              <span>{error}</span>
              <button type="button" onClick={() => setError('')} className="shrink-0 text-xs font-semibold hover:underline">
                Dismiss
              </button>
            </div>
          )}

          {/* Top KPI Metrics Grid */}
          <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Available Wishes"
              value={<WishAmount value={available} iconClassName="size-6" />}
              detail="From primogems + wishes"
              icon={WalletCards}
              accent="orange"
            />
            <MetricCard
              label="Primogems"
              value={<PrimogemAmount value={current.primos} iconClassName="size-6" />}
              detail={`+ ${current.wishes} Intertwined Fate${current.wishes === 1 ? '' : 's'}`}
              icon={Sparkles}
              accent="purple"
            />
            <MetricCard
              label="Character Pity"
              value={`${current.pity}`}
              detail={current.guaranteed ? 'Guaranteed next 5★' : 'Hard pity at 90'}
              icon={Zap}
              accent="purple"
            />
            <MetricCard
              label="Daily Pace"
              value={averageDailyPrimogemGain === null ? '—' : <PrimogemAmount value={formatNumber(Math.abs(averageDailyPrimogemGain))} iconClassName="size-6" />}
              detail={averageDailyPrimogemGain === null ? 'Requires at least 3 logs on different dates' : averageDailyPrimogemGain > 0 ? 'Average primogems gained per day' : averageDailyPrimogemGain < 0 ? 'Average primogems spent per day' : 'No average primogem change per day'}
              icon={TrendingUp}
              accent="orange"
            />
          </div>

          {/* Row 1: Goal Progress + Character Forecast */}
          <div className="mt-4 grid items-stretch gap-4 xl:grid-cols-[1.5fr_1fr]">
            <section className="panel flex flex-col justify-between border-border/80 bg-card/60 p-6 backdrop-blur-sm sm:p-7">
              <div>
                <div className="flex items-center justify-between">
                  <p className="eyebrow">Goal Progress</p>
                  <span className="rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-semibold text-accent">
                    {progress}% Reached
                  </span>
                </div>
                <h2 className="mt-2 font-display text-2xl font-bold tracking-tight">Total Savings</h2>
              </div>

              <div className="my-6">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-5xl font-bold tracking-tight">{available}</span>
                    <span className="text-sm font-medium text-muted-foreground">/ {activeGoal.targetWishes} wishes</span>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">Needed</p>
                    <p className="font-semibold text-foreground">{Math.max(0, activeGoal.targetWishes - available)} wishes</p>
                  </div>
                </div>

                <div className="mt-4 h-3.5 overflow-hidden rounded-full bg-muted/60 p-0.5 ring-1 ring-border/40">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-accent via-accent-mid to-accent-secondary shadow-sm transition-all duration-500"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>

              {activeGoal.targetVersion && <TargetVersionCountdown targetVersion={activeGoal.targetVersion} />}
            </section>

            <GoalProjectionCard
              projection={goalProjection}
              usesPersonalProfile={usesPersonalCharacterStats}
              usesPersonalWeaponProfile={usesPersonalWeaponStats}
              capturingRadianceCounter={current.capturingRadianceCounter}
              characterGuaranteed={current.guaranteed}
              hasCharacterTarget={hasCharacterTarget}
              hasWeaponTarget={hasWeaponTarget}
            />
          </div>

          {(hasCharacterTarget || hasWeaponTarget) && (
            <div className="mt-4 grid gap-4">
              {hasCharacterTarget && (
                <CharacterProjectionCard
                  projection={projection}
                  characterNames={activeGoal.characters?.map((character) => character.name) ?? []}
                  capturingRadianceCounter={current.capturingRadianceCounter}
                />
              )}
              {hasWeaponTarget && (
                <WeaponProjectionCard
                  projection={weaponProjection}
                  weaponName={activeGoal.targetWeaponName}
                  currentWeaponPity={current.weaponPity}
                  currentFatePoints={current.fatePoints}
                />
              )}
            </div>
          )}

          {/* Row 3: Growth Chart — full width */}
          <section className="panel mt-4 border-border/80 bg-card/60 p-6 backdrop-blur-sm sm:p-7">
            <div className="flex items-center justify-between">
              <div>
                <p className="eyebrow">Wish History</p>
                <h2 className="mt-1 font-display text-xl font-bold">Accumulation Trend</h2>
              </div>
            </div>
            {activeLogs.length > 1 ? (
              <GrowthChart allPoints={chartPoints} />
            ) : (
              <EmptyPanel text="Log at least two entries to unlock your wish growth chart over time." />
            )}
          </section>

          {/* Row 4: Recent Entries + Version Roadmap */}
          <div className="mt-4 grid gap-4 xl:grid-cols-[1.35fr_1fr]">
            <section className="panel order-2 flex flex-col justify-between border-border/80 bg-card/60 p-6 backdrop-blur-sm sm:order-2 sm:p-7 xl:order-2">
              <div>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="eyebrow">Activity</p>
                    <h2 className="mt-1 font-display text-xl font-bold">Recent Entries</h2>
                  </div>
                  <Link href="/logs" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
                    View all <ChevronRight className="size-3" />
                  </Link>
                </div>

                {activeLogs.length > 0 ? (
                  <div className="mt-5 flex flex-col divide-y divide-border/50">
                    {activeLogs.slice(0, 4).map((log, index) => {
                      const previousLog = activeLogs[index + 1] ?? null
                      const change = summarizeBalanceChange(log, previousLog)
                      const changeLabel = change.kind === 'gain'
                        ? 'Gained:'
                        : change.kind === 'spend'
                          ? 'Spent:'
                          : change.kind === 'mixed'
                            ? 'Changed:'
                            : 'No change'
                      const changeColor = change.kind === 'gain'
                        ? 'text-accent'
                        : change.kind === 'spend'
                          ? 'text-destructive'
                          : 'text-muted-foreground'

                      return (
                        <div key={log.id} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
                          <div className="flex items-center gap-3">
                            <div className="grid size-9 place-items-center rounded-xl bg-muted/60 text-muted-foreground ring-1 ring-border/50">
                              <CalendarDays className="size-4" />
                            </div>
                            <div>
                              <p className="text-sm font-semibold">{formatDayFirstDate(log.date)}</p>
                              <p className="text-xs text-muted-foreground">{log.version}</p>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="flex items-center justify-end gap-1 text-xs font-semibold text-foreground">
                              <PrimogemAmount value={log.primos} className="text-xs font-semibold" iconClassName="size-3" />
                              <span className="text-xs text-muted-foreground">+</span>
                              <WishAmount value={log.wishes} className="text-xs font-semibold" iconClassName="size-3" />
                            </div>
                            <p className="mt-1 flex flex-wrap items-center justify-end gap-1 text-[10px] font-medium">
                              <span className={changeColor}>{changeLabel}</span>
                              {change.deltaWishes !== 0 && (
                                <WishAmount
                                  value={`${change.kind === 'mixed' && change.deltaWishes > 0 ? '+' : change.kind === 'spend' || change.deltaWishes < 0 ? '-' : ''}${formatNumber(Math.abs(change.deltaWishes))}`}
                                  className="text-[10px] font-medium text-muted-foreground"
                                  iconClassName="size-2.5"
                                />
                              )}
                              {change.deltaPrimogems !== 0 && change.deltaWishes !== 0 && <span className="text-muted-foreground">·</span>}
                              {change.deltaPrimogems !== 0 && (
                                <PrimogemAmount
                                  value={`${change.kind === 'mixed' && change.deltaPrimogems > 0 ? '+' : change.kind === 'spend' || change.deltaPrimogems < 0 ? '-' : ''}${formatNumber(Math.abs(change.deltaPrimogems))}`}
                                  className="text-[10px] font-medium text-muted-foreground"
                                  iconClassName="size-2.5"
                                />
                              )}
                            </p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <EmptyPanel text="No entries logged for this goal yet." />
                )}
              </div>
            </section>

            <section className="panel order-1 flex min-h-0 flex-col border-border/80 bg-card/60 p-6 backdrop-blur-sm sm:order-1 sm:p-7 xl:order-1" aria-labelledby="version-schedule-title">
              <div className="flex items-center justify-between">
                <div>
                  <p className="eyebrow">Version Roadmap</p>
                  <h2 id="version-schedule-title" className="mt-1 font-display text-xl font-bold">
                    Banner Windows
                  </h2>
                </div>
              </div>

              <div className="mt-5 grid flex-1 auto-rows-fr gap-3 sm:grid-cols-2">
                {versionSchedule.map((version, index) => {
                  const slotLabel = index === 0 ? 'Previous' : index === 1 ? 'Current' : 'Upcoming'
                  if (!version) {
                    return (
                      <div key={`empty-${index}`} className="rounded-xl border border-dashed border-border/80 bg-muted/10 p-4">
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Version {slotLabel}</p>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Define in <code className="rounded bg-muted px-1 py-0.5 text-[10px]">lib/versions.ts</code>
                        </p>
                      </div>
                    )
                  }

                  const status = getVersionStatus(version)
                  return (
                    <div
                      key={version.id}
                      className={`rounded-xl border p-4 transition-all ${
                        status === 'current'
                          ? 'border-accent/60 bg-accent/10 shadow-sm ring-1 ring-accent/20'
                          : status === 'upcoming'
                          ? 'border-accent-secondary/30 bg-accent-secondary/5 hover:border-accent-secondary/50'
                          : 'border-border/70 bg-card/50 hover:border-border'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-bold">{getVersionLabel(version)}</p>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                            status === 'current'
                              ? 'bg-accent text-accent-foreground'
                              : status === 'upcoming'
                              ? 'border border-accent-secondary/20 bg-accent-secondary/10 text-accent-secondary'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {status === 'current' ? 'Current' : status === 'upcoming' ? 'Upcoming' : 'Past'}
                        </span>
                      </div>
                      <p className="mt-3 text-xs font-medium text-muted-foreground">{getVersionWindow(version)}</p>
                    </div>
                  )
                })}
              </div>
            </section>
          </div>
        </section>
      </div>

      {showLogForm && (
        <LogForm
          onSubmit={addLog}
          onClose={() => setShowLogForm(false)}
          isSaving={isSavingLog}
          error={logFormError}
          date={logDate}
          setDate={setLogDate}
          primos={primos}
          setPrimos={setPrimos}
          wishes={wishes}
          setWishes={setWishes}
          pity={pity}
          setPity={setPity}
          guaranteed={guaranteed}
          setGuaranteed={setGuaranteed}
          capturingRadianceCounter={capturingRadianceCounter}
          setCapturingRadianceCounter={setCapturingRadianceCounter}
          weaponPity={weaponPity}
          setWeaponPity={setWeaponPity}
          fatePoints={fatePoints}
          setFatePoints={setFatePoints}
        />
      )}
    </main>
  )
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  accent,
}: {
  label: string
  value: ReactNode
  detail?: ReactNode
  icon: typeof Sparkles
  accent: string
}) {
  return (
    <div className="panel border-border/80 bg-card/60 p-5 backdrop-blur-sm transition-all hover:border-accent/40 hover:shadow-md">
      <div className="flex items-center justify-between">
        <p className="eyebrow">{label}</p>
        <span className={`metric-icon metric-${accent} rounded-xl bg-accent/10 p-2 text-accent`}>
          <Icon className={`size-4 ${accent === 'blue' ? 'text-accent-secondary' : ''}`} />
        </span>
      </div>
      <div className="mt-3 font-display text-3xl font-bold tracking-tight">{value}</div>
      {detail && <p className="mt-1 text-xs font-medium text-muted-foreground">{detail}</p>}
    </div>
  )
}

function TargetVersionCountdown({ targetVersion }: { targetVersion: string }) {
  const [timing, setTiming] = useState<TargetVersionTiming | null>(() => getTargetVersionTiming(targetVersion))

  useEffect(() => {
    const refreshTiming = () => setTiming(getTargetVersionTiming(targetVersion))
    refreshTiming()
    const interval = window.setInterval(refreshTiming, 60_000)
    return () => window.clearInterval(interval)
  }, [targetVersion])

  const countdownLabel = !timing
    ? 'Schedule unavailable'
    : timing.status === 'upcoming'
      ? `${timing.daysRemaining} day${timing.daysRemaining === 1 ? '' : 's'} remaining`
      : timing.status === 'current'
        ? 'Version is live'
        : 'Version has ended'
  const detail = timing?.status === 'upcoming'
    ? `Starts ${formatVersionDate(timing.startsOn)}`
    : timing?.status === 'current'
      ? 'Your target version is underway'
      : timing?.status === 'past'
        ? 'Choose a future target version to see a countdown'
        : 'No release date is available for this custom version'

  return (
    <div className="mt-6 flex items-center justify-between gap-3 border-t border-border/60 pt-4" aria-label={`Countdown to target version ${targetVersion}`}>
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-accent-secondary/20 bg-accent-secondary/10 text-accent-secondary">
          <CalendarDays className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="eyebrow">Target version</p>
          <p className="mt-1 truncate text-sm font-semibold text-foreground">Version {targetVersion}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>
        </div>
      </div>
      <p className="shrink-0 text-right font-display text-lg font-bold text-accent sm:text-xl">{countdownLabel}</p>
    </div>
  )
}

function GoalProjectionCard({ projection, usesPersonalProfile, usesPersonalWeaponProfile, capturingRadianceCounter, characterGuaranteed, hasCharacterTarget, hasWeaponTarget }: { projection: ReturnType<typeof calculateGoalProjection>; usesPersonalProfile: boolean; usesPersonalWeaponProfile: boolean; capturingRadianceCounter: number; characterGuaranteed: boolean; hasCharacterTarget: boolean; hasWeaponTarget: boolean }) {
  const percentage = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 }).format(
    projection.targetProbability
  )
  const hasTargets = hasCharacterTarget || hasWeaponTarget
  const expectedCostDetail = hasCharacterTarget && hasWeaponTarget
    ? 'Characters + weapon'
    : hasCharacterTarget
      ? 'Character targets'
      : 'Weapon target'
  const radianceDetail = !hasCharacterTarget
    ? ''
    : characterGuaranteed
      ? `CR ${capturingRadianceCounter} · ${getCapturingRadianceEstimateLabel(capturingRadianceCounter)} held for a future 50/50`
      : `CR ${capturingRadianceCounter}: ${getCapturingRadianceEstimateLabel(capturingRadianceCounter)} if you lose the 50/50`

  return (
    <section className="panel flex flex-col justify-between border-border/80 bg-card/60 p-6 backdrop-blur-sm sm:p-7">
      <div>
        <div className="flex items-center justify-between">
          <div>
            <p className="eyebrow">Goal Outlook</p>
            <h2 className="mt-1 font-display text-xl font-bold">Goal Forecast</h2>
          </div>
          <div className="rounded-xl bg-accent/10 p-2 text-accent">
            <ShieldCheck className="size-5" />
          </div>
        </div>

        {hasTargets ? (
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <ProjectionMetric label="Success Probability" value={percentage} detail={`All targets with ${formatNumber(projection.totalWishes)} available wishes`} />
            <ProjectionMetric
              label="Expected Total Cost"
              value={<WishAmount value={formatNumber(projection.expectedWishes)} iconClassName="size-4" />}
              detail={expectedCostDetail}
            />
            <ProjectionMetric
              label="80% Odds Ceiling"
              value={<WishAmount value={formatNumber(projection.p80Wishes)} iconClassName="size-4" />}
              detail="For all active targets"
            />
            <ProjectionMetric
              label="Hard Pity Worst Case"
              value={<WishAmount value={formatNumber(projection.worstCaseWishes)} iconClassName="size-4" />}
              detail={`${formatNumber(projection.missingWorstCase)} wishes missing for guarantee`}
            />
          </div>
        ) : (
          <p className="mt-5 text-sm text-muted-foreground">Set character or weapon targets to see the completion forecast.</p>
        )}
      </div>

      {hasTargets && (
        <p className="mt-4 border-t border-border/50 pt-3 text-[11px] leading-relaxed text-muted-foreground">
          {hasCharacterTarget ? usesPersonalProfile ? 'Uses your historical character pity average and 50:50 win rate as a personal estimate; your in-game odds are unchanged.' : 'Uses the default character model.' : ''}{' '}
          {hasWeaponTarget ? usesPersonalWeaponProfile ? 'Uses your historical weapon pity average and target success rate.' : 'Uses the default weapon model.' : ''}{' '}
          {hasCharacterTarget && radianceDetail ? `${radianceDetail}. ` : ''}{hasCharacterTarget && hasWeaponTarget ? 'Character and weapon costs share one wish budget. ' : ''}The forecast is not a guarantee.
        </p>
      )}
    </section>
  )
}

function CharacterProjectionCard({ projection, characterNames, capturingRadianceCounter }: { projection: ReturnType<typeof calculateGachaProjection>; characterNames: string[]; capturingRadianceCounter: number }) {
  const percentage = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 }).format(projection.characterTargetProbability)
  const title = characterNames.join(', ') || `${projection.targetCharacterCopies} target ${projection.targetCharacterCopies === 1 ? 'copy' : 'copies'}`
  const capturingRadianceDetail = `CR ${capturingRadianceCounter} (${getCapturingRadiancePercentageLabel(capturingRadianceCounter)})`

  return (
    <section className="panel border-border/80 bg-card/60 p-6 backdrop-blur-sm sm:p-7">
      <div className="grid gap-5 lg:grid-cols-[minmax(240px,0.85fr)_minmax(0,2fr)] lg:items-center">
        <div className="flex items-center gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/10 text-accent ring-1 ring-accent/20">
            <UsersRound className="size-6" />
          </span>
          <div className="min-w-0">
            <p className="eyebrow">Character Plan</p>
            <h2 title={title} className="dashboard-plan-title mt-1 min-w-0 break-words font-display text-xl font-bold leading-tight">{title}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {projection.targetCharacterCopies} target {projection.targetCharacterCopies === 1 ? 'copy' : 'copies'} · Pity {projection.characterPity} · {projection.characterPromoGuaranteed ? 'Promotional 5★ guaranteed' : 'Not guaranteed'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{capturingRadianceDetail}</p>
          </div>
        </div>

        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <ProjectionMetric square label="Max Cost" value={<WishAmount value={projection.characterWorstCaseWishes} iconClassName="size-4" />} detail="Hard pity limit" />
          <ProjectionMetric square label="Expected Cost" value={<WishAmount value={formatNumber(projection.expectedCharacterWishes)} iconClassName="size-4" />} detail="Average target cost" />
          <ProjectionMetric square label="Success Probability" value={percentage} detail="Character targets only" />
          <ProjectionMetric square label="Guaranteed Copies" value={`${projection.guaranteedCharacterCopies}`} detail="With current savings" />
          <ProjectionMetric square label="Wishes Missing" value={<WishAmount value={projection.missingWorstCase} iconClassName="size-4" />} detail="For absolute guarantee" />
        </div>
      </div>
    </section>
  )
}

function ProjectionMetric({ label, value, detail, square = false }: { label: string; value: ReactNode; detail: string; square?: boolean }) {
  return (
    <div className={`grid grid-rows-[2rem_2.25rem_1fr] gap-y-1 rounded-xl border border-border/60 bg-muted/30 p-3 ${square ? 'xl:aspect-square' : ''}`}>
      <p className="text-[11px] font-semibold uppercase leading-4 tracking-wider text-muted-foreground">{label}</p>
      <div className="flex items-center font-display text-2xl font-bold">{value}</div>
      <p className="text-[11px] leading-4 text-muted-foreground">{detail}</p>
    </div>
  )
}

function formatProbability(probability: number) {
  return new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 0 }).format(probability)
}

function WeaponProjectionCard({
  projection,
  weaponName,
  currentWeaponPity,
  currentFatePoints,
}: {
  projection: ReturnType<typeof calculateWeaponGuaranteedCost>
  weaponName: string | null
  currentWeaponPity: number
  currentFatePoints: number
}) {
  const targetProbability = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 }).format(projection.targetProbability)

  return (
    <section className="panel border-border/80 bg-card/60 p-6 backdrop-blur-sm sm:p-7">
      <div className="grid gap-5 lg:grid-cols-[minmax(240px,0.85fr)_minmax(0,2fr)] lg:items-center">
        <div className="flex items-center gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/10 text-accent ring-1 ring-accent/20">
            <Sword className="size-6" />
          </span>
          <div className="min-w-0">
            <p className="eyebrow">Weapon Plan</p>
            <h2 title={weaponName || 'Target Weapon'} className="dashboard-plan-title mt-1 min-w-0 break-words font-display text-xl font-bold leading-tight">{weaponName || 'Target Weapon'}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Pity {currentWeaponPity} · {currentFatePoints > 0 ? 'Guaranteed (1 fate point)' : 'No fate points'}
            </p>
          </div>
        </div>

        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <ProjectionMetric
            square
            label="Max Cost"
            value={<WishAmount value={projection.worstCaseWishes} iconClassName="size-4" />}
            detail="Hard pity limit"
          />
          <ProjectionMetric
            square
            label="Expected Cost"
            value={<WishAmount value={formatNumber(projection.expectedWishes)} iconClassName="size-4" />}
            detail="Average target cost"
          />
          <ProjectionMetric
            square
            label="Success Probability"
            value={targetProbability}
            detail="Weapon target only"
          />
          <ProjectionMetric
            square
            label="Guaranteed Copies"
            value={`${projection.guaranteedCopies}`}
            detail="With current savings"
          />
          <ProjectionMetric
            square
            label="Wishes Missing"
            value={<WishAmount value={projection.missingWorstCase} iconClassName="size-4" />}
            detail="For absolute guarantee"
          />
        </div>
      </div>
    </section>
  )
}

function GrowthChart({
  allPoints,
}: {
  allPoints: Array<{ id: number; date: string; primogems: number; directWishes: number; totalWishes: number }>
}) {
  const [range, setRange] = useState<GrowthRange>('30d')
  const [activePointIndex, setActivePointIndex] = useState<number | null>(null)
  const rangeDays = range === '7d' ? 7 : range === '14d' ? 14 : range === '30d' ? 30 : range === '90d' ? 90 : range === '1y' ? 365 : null
  const latestTimestamp = allPoints.length > 0 ? Date.parse(`${allPoints[allPoints.length - 1].date}T00:00:00Z`) : 0
  const points = useMemo(() => rangeDays === null
    ? allPoints
    : allPoints.filter((point) => Date.parse(`${point.date}T00:00:00Z`) >= latestTimestamp - (rangeDays - 1) * 86_400_000), [allPoints, latestTimestamp, rangeDays])
  const minimum = points.length > 0 ? Math.min(...points.map((point) => point.totalWishes)) : 0
  const maximum = points.length > 0 ? Math.max(...points.map((point) => point.totalWishes)) : 0
  const step = getNiceChartStep((maximum - minimum || Math.max(Math.abs(maximum) * 0.2, 1)) / 4)
  const padding = Math.max((maximum - minimum) * 0.08, step / 2)
  const domainMin = Math.max(0, Math.floor((minimum - padding) / step) * step)
  const domainMax = Math.max(domainMin + step, Math.ceil((maximum + padding) / step) * step)
  const ticks = Array.from(
    { length: Math.max(1, Math.round((domainMax - domainMin) / step) + 1) },
    (_, index) => domainMin + index * step,
  )
  const firstTimestamp = points.length > 0 ? Date.parse(`${points[0].date}T00:00:00Z`) : 0
  const lastTimestamp = points.length > 0 ? Date.parse(`${points[points.length - 1].date}T00:00:00Z`) : 0
  const positionedPoints = useMemo(() => points.map((point) => {
    const timestamp = Date.parse(`${point.date}T00:00:00Z`)
    return {
      ...point,
      x: firstTimestamp === lastTimestamp ? 50 : ((timestamp - firstTimestamp) / (lastTimestamp - firstTimestamp)) * 100,
      y: 92 - ((point.totalWishes - domainMin) / (domainMax - domainMin)) * 84,
    }
  }), [points, firstTimestamp, lastTimestamp, domainMin, domainMax])
  const line = positionedPoints.map((point) => `${point.x},${point.y}`).join(' ')
  const area = `0,92 ${line} 100,92`
  const activePoint = activePointIndex === null ? null : positionedPoints[activePointIndex] ?? null
  const change = points.length > 1 ? points[points.length - 1].totalWishes - points[0].totalWishes : 0

  function selectNearestPoint(pointerXPercent: number) {
    let nearestIndex = 0
    let nearestDistance = Number.POSITIVE_INFINITY
    positionedPoints.forEach((point, index) => {
      const distance = Math.abs(point.x - pointerXPercent)
      if (distance < nearestDistance) {
        nearestIndex = index
        nearestDistance = distance
      }
    })

    if (activePointIndex !== null && activePointIndex !== nearestIndex && positionedPoints[activePointIndex]) {
      const activeDistance = Math.abs(positionedPoints[activePointIndex].x - pointerXPercent)
      if (activeDistance - nearestDistance < 0.8) nearestIndex = activePointIndex
    }

    setActivePointIndex(nearestIndex)
  }

  function moveActivePoint(direction: number) {
    setActivePointIndex((currentIndex) => {
      const current = currentIndex ?? (direction > 0 ? -1 : positionedPoints.length)
      return (current + direction + positionedPoints.length) % positionedPoints.length
    })
  }

  return (
    <div className="mt-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-border/70 bg-muted/30 p-1" role="group" aria-label="Chart date range">
          {growthRanges.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={range === option.value}
              onClick={() => {
                setRange(option.value)
                setActivePointIndex(null)
              }}
              className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${range === option.value ? 'bg-accent text-accent-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="text-xs font-medium text-muted-foreground" aria-live="polite">
          {points.length} {points.length === 1 ? 'entry' : 'entries'}
          {points.length > 1 && <span> · {change > 0 ? '+' : ''}{formatNumber(change)} wishes</span>}
        </p>
      </div>

      <div className="chart-surface flex overflow-hidden rounded-xl border border-border/70 bg-muted/20">
        <div className="relative h-64 w-14 shrink-0" aria-hidden="true">
          {ticks.map((tick) => {
            const y = 92 - ((tick - domainMin) / (domainMax - domainMin)) * 84
            return (
              <span key={tick} className="absolute right-2 -translate-y-1/2 text-[10px] tabular-nums text-muted-foreground" style={{ top: `${y}%` }}>
                {formatNumber(tick)}
              </span>
            )
          })}
        </div>
        <div
          className="chart-plot relative h-64 min-w-0 flex-1 cursor-crosshair touch-pan-y focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-ring"
          role="group"
          tabIndex={positionedPoints.length > 0 ? 0 : -1}
          aria-label="Accumulation trend. Use the left and right arrow keys to inspect entries."
          onPointerDown={(event) => {
            if (positionedPoints.length === 0) return
            const bounds = event.currentTarget.getBoundingClientRect()
            const pointerX = ((event.clientX - bounds.left) / bounds.width) * 100
            selectNearestPoint(pointerX)
          }}
          onPointerMove={(event) => {
            if (positionedPoints.length === 0 || event.pointerType === 'touch') return
            const bounds = event.currentTarget.getBoundingClientRect()
            const pointerX = ((event.clientX - bounds.left) / bounds.width) * 100
            selectNearestPoint(pointerX)
          }}
          onPointerLeave={(event) => {
            if (event.pointerType !== 'touch') {
              setActivePointIndex(null)
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault()
              moveActivePoint(event.key === 'ArrowRight' ? 1 : -1)
            }
          }}
          onBlur={() => {
            setActivePointIndex(null)
          }}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
            <defs>
              <linearGradient id="accumulation-area" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.2" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {ticks.map((tick) => {
              const y = 92 - ((tick - domainMin) / (domainMax - domainMin)) * 84
              return <line key={tick} x1="0" x2="100" y1={y} y2={y} stroke="var(--border)" strokeOpacity="0.55" strokeDasharray="1 1" vectorEffect="non-scaling-stroke" />
            })}
            {positionedPoints.length === 1 && (
              <circle cx={positionedPoints[0].x} cy={positionedPoints[0].y} r="1.1" fill="var(--accent)" vectorEffect="non-scaling-stroke" />
            )}
            {positionedPoints.length > 1 && <polygon points={area} fill="url(#accumulation-area)" />}
            {positionedPoints.length > 1 && (
              <polyline points={line} fill="none" stroke="var(--accent)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            )}
            {activePoint && (
              <line x1={activePoint.x} x2={activePoint.x} y1="8" y2="92" stroke="var(--accent)" strokeOpacity="0.55" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
            )}
          </svg>

          {activePoint && (
            <span
              aria-hidden="true"
              className="chart-point-marker absolute"
              style={{ left: `${activePoint.x}%`, top: `${activePoint.y}%` }}
            />
          )}

          {activePoint && (
            <div role="status" className="pointer-events-none absolute right-3 top-3 z-10 rounded-lg border border-border bg-card/95 px-3 py-2 shadow-lg backdrop-blur-md">
              <p className="text-[10px] font-semibold text-muted-foreground">{formatDayFirstDate(activePoint.date)}</p>
              <p className="mt-0.5 text-xs font-bold text-foreground">
                {formatNumber(activePoint.primogems)} Primos + {formatNumber(activePoint.directWishes)} Wishes
              </p>
              <p className="mt-0.5 text-xs font-bold text-accent">{formatNumber(activePoint.totalWishes)} Wish equivalents</p>
            </div>
          )}
        </div>
      </div>
      <div className="mt-2.5 flex justify-between text-[11px] font-medium text-muted-foreground">
        <span>{points[0] ? formatDayFirstDate(points[0].date) : 'No entries'}</span>
        <span>{points.length > 0 ? formatDayFirstDate(points[points.length - 1].date) : ''}</span>
      </div>
    </div>
  )
}

type GrowthRange = '7d' | '14d' | '30d' | '90d' | '1y' | 'all'

const growthRanges: Array<{ value: GrowthRange; label: string }> = [
  { value: '7d', label: '7D' },
  { value: '14d', label: '14D' },
  { value: '30d', label: '30D' },
  { value: '90d', label: '90D' },
  { value: '1y', label: '1Y' },
  { value: 'all', label: 'All' },
]

function getNiceChartStep(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 1
  const exponent = Math.floor(Math.log10(value))
  const magnitude = 10 ** exponent
  const fraction = value / magnitude
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10
  return niceFraction * magnitude
}

function EmptyPanel({ text }: { text: string }) {
  return (
    <div className="mt-5 rounded-xl border border-dashed border-border/80 bg-muted/10 px-5 py-8 text-center text-sm text-muted-foreground">
      {text}
    </div>
  )
}

type LogFormProps = {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onClose: () => void
  isSaving: boolean
  error: string
  date: string
  setDate: (value: string) => void
  primos: string
  setPrimos: (value: string) => void
  wishes: string
  setWishes: (value: string) => void
  pity: string
  setPity: (value: string) => void
  guaranteed: boolean
  setGuaranteed: (value: boolean) => void
  capturingRadianceCounter: string
  setCapturingRadianceCounter: (value: string) => void
  weaponPity: string
  setWeaponPity: (value: string) => void
  fatePoints: string
  setFatePoints: (value: string) => void
}

function LogForm({
  onSubmit,
  onClose,
  isSaving,
  error,
  date,
  setDate,
  primos,
  setPrimos,
  wishes,
  setWishes,
  pity,
  setPity,
  guaranteed,
  setGuaranteed,
  capturingRadianceCounter,
  setCapturingRadianceCounter,
  weaponPity,
  setWeaponPity,
  fatePoints,
  setFatePoints,
}: LogFormProps) {
  const capturingRadianceProbability = getCapturingRadianceEstimateLabel(Number(capturingRadianceCounter))

  return (
    <Modal title="Log Savings" eyebrow="Daily Entry" onClose={onClose}>
      <form onSubmit={onSubmit} className="mt-6 grid gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field">
            <span>Entry date</span>
            <input required type="text" inputMode="numeric" maxLength={10} pattern="[0-9]{2}/[0-9]{2}/[0-9]{4}" placeholder="DD/MM/YYYY" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <div className="field">
            <span>Game version</span>
            <div className="flex h-10 items-center rounded-lg border border-border bg-muted/40 px-3 text-sm">{getVersionLabel(getEffectiveCurrentVersion())}</div>
          </div>
        </div>

        <section className="grid gap-3 border-t border-border pt-4">
          <p className="eyebrow">Savings</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field">
              <span className="inline-flex items-center gap-1.5">Primogems <img src="/assets/primogem.png" alt="" aria-hidden="true" className="block size-4 object-contain" /></span>
              <input required min="0" type="number" value={primos} onChange={(event) => setPrimos(event.target.value)} />
            </label>
            <label className="field">
              <span>Direct wishes</span>
              <input required min="0" type="number" value={wishes} onChange={(event) => setWishes(event.target.value)} />
            </label>
          </div>
        </section>

        <section className="grid gap-3 border-t border-border pt-4">
          <p className="eyebrow">Character banner</p>
          <div className="grid items-end gap-4 sm:grid-cols-2">
            <label className="field">
              <span>Character pity</span>
              <input required min="0" max="89" type="number" value={pity} onChange={(event) => setPity(event.target.value)} />
            </label>
            <fieldset className="min-w-0 sm:col-span-2">
              <legend className="text-xs font-medium">Was your last 5★ on the character banner the featured character or a standard character?</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="flex min-h-11 items-center gap-2.5 rounded-lg border border-border bg-background px-3 text-sm">
                  <input type="radio" name="lastCharacterFiveStar" value="promotional" checked={!guaranteed} onChange={() => setGuaranteed(false)} className="size-4 accent-[var(--accent)]" />
                  Featured character
                </label>
                <label className="flex min-h-11 items-center gap-2.5 rounded-lg border border-border bg-background px-3 text-sm">
                  <input type="radio" name="lastCharacterFiveStar" value="standard" checked={guaranteed} onChange={() => setGuaranteed(true)} className="size-4 accent-[var(--accent)]" />
                  Standard character
                </label>
              </div>
            </fieldset>
            {guaranteed ? (
              <p role="status" className="rounded-lg border border-accent-secondary/25 bg-accent-secondary/5 px-3 py-3 text-sm leading-relaxed text-foreground sm:col-span-2">
                You have an active guarantee. Your next 5★ will be the featured character by guarantee. Capturing Radiance does not apply. Guaranteed featured characters do not count as 50/50 wins and do not break the streak.
                <span className="mt-1 block text-xs text-muted-foreground">CR {capturingRadianceCounter} · {capturingRadianceProbability} held for a future lost 50/50.</span>
              </p>
            ) : (
              <label className="field sm:col-span-2">
                <span>How many times have you lost the 50/50 since your last 50/50 WIN?</span>
                <select value={capturingRadianceCounter} onChange={(event) => setCapturingRadianceCounter(event.target.value)}>
                  <option value="1">None</option>
                  <option value="2">Once</option>
                  <option value="3">Twice</option>
                </select>
                <span className="text-[11px] font-normal leading-relaxed text-muted-foreground">CR {capturingRadianceCounter} · Activation chance: {capturingRadianceProbability}</span>
                <span className="text-[11px] font-normal leading-relaxed text-muted-foreground">Note: Wins obtained through a guarantee do NOT count as 50/50 wins and do NOT break the streak.</span>
              </label>
            )}
          </div>
        </section>

        <details className="border-t border-border pt-4">
          <summary className="cursor-pointer select-none text-sm font-semibold">Weapon banner</summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="field"><span>Weapon pity</span><input min="0" max="79" type="number" value={weaponPity} onChange={(event) => setWeaponPity(event.target.value)} /></label>
            <label className="field">
              <span>Weapon fate points</span>
              <select value={fatePoints} onChange={(event) => setFatePoints(event.target.value)}>
                <option value="0">0 points</option><option value="1">1 · Guaranteed</option>
              </select>
            </label>
          </div>
        </details>

        {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-col-reverse gap-2 border-t border-border bg-card/95 px-6 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Save Entry'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function Modal({ eyebrow, title, onClose, children }: { eyebrow: string; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <AppDialog ariaLabel={`${eyebrow}: ${title}`} onClose={onClose}>
      <div className="mx-auto my-auto w-full max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-2xl backdrop-blur-md">
        <div>
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h2 className="mt-1 font-display text-2xl font-bold">{title}</h2>
          </div>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </AppDialog>
  )
}