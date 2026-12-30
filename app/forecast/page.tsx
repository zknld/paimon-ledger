'use client'

import Link from 'next/link'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CalendarDays,
  ChevronRight,
  Flag,
  Info,
  LineChart,
  Lock,
  Moon,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Store,
  Sword,
  TrendingUp,
  WalletCards,
} from 'lucide-react'
import { SIDEBAR_DATA_CHANGED_EVENT } from '@/components/sidebar'
import { WishAmount } from '@/components/wish-amount'
import { fetchJson } from '@/lib/client-fetch'
import { interpolate, useLanguage } from '@/lib/i18n/context'
import {
  DEFAULT_FORECAST_SIMULATOR_CONFIG,
  FORECAST_ABYSS_TIERS,
  FORECAST_BP_WISHES_PER_PASS,
  FORECAST_DAILY_COMMISSION_PRIMOS,
  FORECAST_ONSLAUGHT_TIERS,
  FORECAST_PATCH_DAYS,
  FORECAST_PATCH_PRESETS,
  FORECAST_STARDUST_WISHES_PER_MONTH,
  FORECAST_THEATER_TIERS,
  FORECAST_WELKIN_DAILY_PRIMOS,
  FORECAST_WELKIN_GENESIS_CRYSTALS,
  analyzeSavingsPace,
  buildCustomAccountForecast,
  buildForecastScenario,
  calculateProjectedGoalOutcome,
  diffCalendarDays,
  sanitizeSimulatorConfig,
  type ForecastHistoryPoint,
  type ForecastProjectionPoint,
  type ForecastSimulatorConfig,
} from '@/lib/forecast'
import { getWin50Percent, type UserProfileSettings } from '@/lib/user-profile'
import { getTargetVersionTiming, isValidIsoDate } from '@/lib/versions'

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

type ForecastMode = 'real' | 'simulator'
type TargetDateMode = 'version' | 'custom'

type ReferenceLine = {
  id: string
  label: string
  value: number
  stroke: string
  labelClass: string
  dashArray?: string
}

type TrajectoryPoint =
  | {
      kind: 'history'
      date: string
      timestamp: number
      totalWishes: number
      isSpendEvent: boolean
      spendDropWishes: number
      events: string[]
      hasSpecialReset: false
    }
  | {
      kind: 'projected'
      date: string
      timestamp: number
      totalWishes: number
      isSpendEvent: false
      spendDropWishes: 0
      events: string[]
      hasSpecialReset: boolean
    }

const SIMULATOR_STORAGE_KEY = 'paimons-ledger:forecast-simulator-v1'

function getTodayIsoDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const map = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${map.year}-${map.month}-${map.day}`
}

function getProbabilityTone(probability: number) {
  if (probability >= 0.8) {
    return {
      label: 'strongOdds' as const,
      textClass: 'text-emerald-300',
      badgeClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
      panelClass: 'border-emerald-500/25 bg-emerald-500/[0.06]',
      barClass: 'bg-emerald-400',
    }
  }
  if (probability >= 0.5) {
    return {
      label: 'moderateChance' as const,
      textClass: 'text-amber-300',
      badgeClass: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
      panelClass: 'border-amber-500/25 bg-amber-500/[0.06]',
      barClass: 'bg-amber-400',
    }
  }
  return {
    label: 'needsMoreWishes' as const,
    textClass: 'text-rose-300',
    badgeClass: 'border-rose-500/35 bg-rose-500/12 text-rose-300',
    panelClass: 'border-rose-500/25 bg-rose-500/[0.06]',
    barClass: 'bg-rose-400',
  }
}

function getNiceChartStep(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 1
  const exponent = Math.floor(Math.log10(value))
  const magnitude = 10 ** exponent
  const fraction = value / magnitude
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10
  return niceFraction * magnitude
}

export default function ForecastPage() {
  const { t, formatNumber: localizeNumber, formatDate } = useLanguage()
  const formatNumber = (value: number, maximumFractionDigits = 2) =>
    localizeNumber(value, { maximumFractionDigits })
  const formatPercent = (probability: number, maximumFractionDigits = 1) =>
    localizeNumber(probability, { style: 'percent', maximumFractionDigits })
  const [goals, setGoals] = useState<Goal[]>([])
  const [logs, setLogs] = useState<Log[]>([])
  const [userProfile, setUserProfile] = useState<UserProfileSettings | null>(null)
  const [isLoadingGoals, setIsLoadingGoals] = useState(true)
  const [isLoadingLogs, setIsLoadingLogs] = useState(true)
  const [error, setError] = useState('')
  const [todayIso, setTodayIso] = useState<string>(() => getTodayIsoDate())

  // Modes & persisted simulator settings
  const [mode, setMode] = useState<ForecastMode>('simulator')
  const [hasLoadedStorage, setHasLoadedStorage] = useState(false)
  const [realPaceIncludeStardust, setRealPaceIncludeStardust] = useState(true)
  const [targetDateMode, setTargetDateMode] = useState<TargetDateMode>('version')
  const [customTargetDate, setCustomTargetDate] = useState('')
  const [simConfig, setSimConfig] = useState<ForecastSimulatorConfig>(DEFAULT_FORECAST_SIMULATOR_CONFIG)

  const profileSnapshotRef = useRef('')
  const goalsSnapshotRef = useRef('')
  const logsSnapshotRef = useRef('')

  // Load persisted simulator preferences safely after mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SIMULATOR_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>
        if (parsed.simConfig) {
          setSimConfig(sanitizeSimulatorConfig(parsed.simConfig))
        }
        if (parsed.mode === 'real' || parsed.mode === 'simulator') {
          setMode(parsed.mode)
        }
        if (parsed.targetDateMode === 'version' || parsed.targetDateMode === 'custom') {
          setTargetDateMode(parsed.targetDateMode)
        }
        if (typeof parsed.customTargetDate === 'string' && isValidIsoDate(parsed.customTargetDate)) {
          setCustomTargetDate(parsed.customTargetDate)
        }
        if (typeof parsed.realPaceIncludeStardust === 'boolean') {
          setRealPaceIncludeStardust(parsed.realPaceIncludeStardust)
        }
      }
    } catch {
      // Ignore corrupt or unavailable localStorage gracefully.
    } finally {
      setHasLoadedStorage(true)
    }
  }, [])

  // Persist simulator preferences whenever they change
  useEffect(() => {
    if (!hasLoadedStorage) return
    try {
      window.localStorage.setItem(
        SIMULATOR_STORAGE_KEY,
        JSON.stringify({
          mode,
          targetDateMode,
          customTargetDate,
          realPaceIncludeStardust,
          simConfig,
        }),
      )
    } catch {
      // Ignore storage quota errors.
    }
  }, [hasLoadedStorage, mode, targetDateMode, customTargetDate, realPaceIncludeStardust, simConfig])

  useEffect(() => {
    const refreshDate = () => setTodayIso(getTodayIsoDate())
    refreshDate()
    const interval = window.setInterval(refreshDate, 60_000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    let mounted = true
    let requestId = 0

    function loadProfile() {
      const currentRequestId = ++requestId
      fetchJson<UserProfileSettings>('/api/profile')
        .then((nextProfile) => {
          if (!mounted || currentRequestId !== requestId) return
          const snapshot = JSON.stringify(nextProfile)
          if (snapshot !== profileSnapshotRef.current) {
            profileSnapshotRef.current = snapshot
            setUserProfile(nextProfile)
          }
        })
        .catch(() => {
          if (!mounted || currentRequestId !== requestId) return
          if (profileSnapshotRef.current !== 'null') {
            profileSnapshotRef.current = 'null'
            setUserProfile(null)
          }
        })
    }

    loadProfile()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadProfile)
    return () => {
      mounted = false
      window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadProfile)
    }
  }, [])

  useEffect(() => {
    let mounted = true
    let requestId = 0

    function loadGoals() {
      const currentRequestId = ++requestId
      fetchJson<Goal[]>('/api/goals')
        .then((nextGoals) => {
          if (!mounted || currentRequestId !== requestId) return
          const snapshot = JSON.stringify(nextGoals)
          if (snapshot !== goalsSnapshotRef.current) {
            goalsSnapshotRef.current = snapshot
            setGoals(nextGoals)
          }
        })
        .catch(() => {
          if (mounted && currentRequestId === requestId) setError(t.forecast.loadGoalError)
        })
        .finally(() => {
          if (mounted && currentRequestId === requestId) setIsLoadingGoals(false)
        })
    }

    loadGoals()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadGoals)
    return () => {
      mounted = false
      window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadGoals)
    }
  }, [t.forecast.loadGoalError])

  useEffect(() => {
    let mounted = true
    let requestId = 0

    function loadLogs() {
      const currentRequestId = ++requestId
      fetchJson<Log[]>('/api/logs')
        .then((nextLogs) => {
          if (!mounted || currentRequestId !== requestId) return
          const snapshot = JSON.stringify(nextLogs)
          if (snapshot !== logsSnapshotRef.current) {
            logsSnapshotRef.current = snapshot
            setLogs(nextLogs)
          }
        })
        .catch(() => {
          if (mounted && currentRequestId === requestId) setError(t.forecast.loadLogbookError)
        })
        .finally(() => {
          if (mounted && currentRequestId === requestId) setIsLoadingLogs(false)
        })
    }

    loadLogs()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadLogs)
    return () => {
      mounted = false
      window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadLogs)
    }
  }, [t.forecast.loadLogbookError])

  const activeGoal = useMemo(
    () => goals.find((goal) => goal.status === 'active') ?? null,
    [goals],
  )

  const currentLog = logs[0] ?? {
    primos: 0,
    wishes: 0,
    pity: 0,
    guaranteed: false,
    capturingRadianceCounter: 1,
    weaponPity: 0,
    fatePoints: 0,
  }

  const availableWishes = useMemo(
    () => Math.floor(currentLog.primos / 160) + currentLog.wishes,
    [currentLog.primos, currentLog.wishes],
  )

  const exactCurrentWishes = useMemo(
    () => currentLog.primos / 160 + currentLog.wishes,
    [currentLog.primos, currentLog.wishes],
  )

  const versionTiming = useMemo(() => {
    if (!activeGoal?.targetVersion) return null
    return getTargetVersionTiming(activeGoal.targetVersion, new Date(`${todayIso}T12:00:00Z`))
  }, [activeGoal?.targetVersion, todayIso])

  const effectiveTarget = useMemo(() => {
    if (targetDateMode === 'custom' && isValidIsoDate(customTargetDate)) {
      const daysRemaining = diffCalendarDays(todayIso, customTargetDate)
      return {
        mode: 'custom' as const,
        targetDate: customTargetDate,
        daysRemaining: Math.max(0, daysRemaining),
        hasUpcomingTarget: daysRemaining > 0,
        label: interpolate(t.forecast.customDateLabel, { date: formatDate(customTargetDate, { dateStyle: 'medium' }) }),
        shortLabel: formatDate(customTargetDate, { dateStyle: 'medium' }),
      }
    }

    if (versionTiming && versionTiming.status === 'upcoming' && versionTiming.daysRemaining > 0) {
      return {
        mode: 'version' as const,
        targetDate: versionTiming.startsOn,
        daysRemaining: versionTiming.daysRemaining,
        hasUpcomingTarget: true,
        label: interpolate(t.forecast.versionDateLabel, {
          version: activeGoal?.targetVersion ?? '',
          date: formatDate(versionTiming.startsOn, { dateStyle: 'medium' }),
        }),
        shortLabel: `v${activeGoal?.targetVersion ?? ''}`,
      }
    }

    return {
      mode: targetDateMode,
      targetDate: todayIso,
      daysRemaining: 0,
      hasUpcomingTarget: false,
      label: activeGoal?.targetVersion
        ? interpolate(t.forecast.versionLabel, { version: activeGoal.targetVersion })
        : t.forecast.noTargetDate,
      shortLabel: activeGoal?.targetVersion ? `v${activeGoal.targetVersion}` : '—',
    }
  }, [targetDateMode, customTargetDate, todayIso, versionTiming, activeGoal?.targetVersion, formatDate, t.forecast.customDateLabel, t.forecast.versionDateLabel, t.forecast.versionLabel, t.forecast.noTargetDate])

  const paceAnalysis = useMemo(
    () =>
      analyzeSavingsPace(
        logs.map((log) => ({
          id: log.id,
          date: log.date,
          primogems: log.primos,
          directWishes: log.wishes,
        })),
      ),
    [logs],
  )

  const personalCharWin50 = useMemo(
    () => (userProfile ? getWin50Percent(userProfile.characterStats) : undefined),
    [userProfile],
  )
  const personalWeaponWin50 = useMemo(
    () => (userProfile ? getWin50Percent(userProfile.weaponStats) : undefined),
    [userProfile],
  )

  const targetCharacterCopies = activeGoal?.targetCharacterCopies ?? 0
  const targetWeaponCopies = activeGoal?.targetWeaponCopies ?? 0
  const hasBannerTargets = targetCharacterCopies > 0 || targetWeaponCopies > 0

  const goalTargetInput = useMemo(
    () => ({
      characterPity: currentLog.pity,
      characterGuaranteed: currentLog.guaranteed,
      capturingRadianceCounter: currentLog.capturingRadianceCounter,
      targetCharacterCopies,
      characterWin50Percent: personalCharWin50,
      weaponPity: currentLog.weaponPity,
      fatePoints: currentLog.fatePoints,
      targetWeaponCopies,
      weaponWin50Percent: personalWeaponWin50,
    }),
    [
      currentLog.pity,
      currentLog.guaranteed,
      currentLog.capturingRadianceCounter,
      currentLog.weaponPity,
      currentLog.fatePoints,
      targetCharacterCopies,
      targetWeaponCopies,
      personalCharWin50,
      personalWeaponWin50,
    ],
  )

  const currentOutcome = useMemo(
    () => calculateProjectedGoalOutcome(availableWishes, goalTargetInput),
    [availableWishes, goalTargetInput],
  )

  const realPaceScenario = useMemo(() => {
    if (paceAnalysis.status !== 'ready') return null
    return buildForecastScenario({
      startDate: todayIso,
      targetDate: effectiveTarget.targetDate,
      startingWishes: exactCurrentWishes,
      dailyWishes: paceAnalysis.dailyWishes,
      includeStardustShop: realPaceIncludeStardust,
    })
  }, [paceAnalysis, todayIso, effectiveTarget.targetDate, exactCurrentWishes, realPaceIncludeStardust])

  const customSimResult = useMemo(
    () =>
      buildCustomAccountForecast({
        startDate: todayIso,
        targetDate: effectiveTarget.targetDate,
        startingWishes: exactCurrentWishes,
        config: simConfig,
      }),
    [todayIso, effectiveTarget.targetDate, exactCurrentWishes, simConfig],
  )

  const realPaceOutcome = useMemo(
    () => (realPaceScenario ? calculateProjectedGoalOutcome(realPaceScenario.projectedWishes, goalTargetInput) : null),
    [realPaceScenario, goalTargetInput],
  )

  const customSimOutcome = useMemo(
    () => calculateProjectedGoalOutcome(customSimResult.projectedWishes, goalTargetInput),
    [customSimResult.projectedWishes, goalTargetInput],
  )

  // Quick calibrated benchmark comparisons (using same target date & endgame settings as simulator)
  const benchmarks = useMemo(() => {
    const buildBench = (
      id: string,
      label: string,
      sublabel: string,
      overrides: Partial<ForecastSimulatorConfig>,
    ) => {
      const result = buildCustomAccountForecast({
        startDate: todayIso,
        targetDate: effectiveTarget.targetDate,
        startingWishes: exactCurrentWishes,
        config: { ...DEFAULT_FORECAST_SIMULATOR_CONFIG, ...overrides },
      })
      const outcome = calculateProjectedGoalOutcome(result.projectedWishes, goalTargetInput)
      return { id, label, sublabel, result, outcome, overrides }
    }

    return [
      buildBench('dry-f2p', t.forecast.benchmarks.dryF2p, t.forecast.benchmarks.drySublabel, {
        patchPreset: 'dry',
        welkinMode: 'none',
        battlePassMode: 'off',
      }),
      buildBench('avg-f2p', t.forecast.benchmarks.averageF2p, t.forecast.benchmarks.averageSublabel, {
        patchPreset: 'average',
        welkinMode: 'none',
        battlePassMode: 'off',
      }),
      buildBench('avg-welkin', t.forecast.benchmarks.averageWelkin, t.forecast.benchmarks.averageWelkinSublabel, {
        patchPreset: 'average',
        welkinMode: 'always',
        battlePassMode: 'off',
      }),
      buildBench('big-welkin-bp', t.forecast.benchmarks.bigWelkinBp, t.forecast.benchmarks.bigWelkinBpSublabel, {
        patchPreset: 'big',
        welkinMode: 'always',
        battlePassMode: 'every-patch',
      }),
    ]
  }, [todayIso, effectiveTarget.targetDate, exactCurrentWishes, goalTargetInput, t.forecast.benchmarks])

  const activeProjectedWholeWishes =
    mode === 'real' && realPaceScenario
      ? realPaceScenario.projectedWholeWishes
      : customSimResult.projectedWholeWishes

  const activeTotalAddedWishes =
    mode === 'real' && realPaceScenario
      ? realPaceScenario.totalAddedWishes
      : customSimResult.breakdown.totalAddedWishes

  const activeEquivalentDaily =
    mode === 'real' && realPaceScenario
      ? realPaceScenario.dailyWishes
      : customSimResult.breakdown.equivalentDailyWishes

  const activeOutcome =
    mode === 'real' && realPaceOutcome ? realPaceOutcome : customSimOutcome

  const activePoints =
    mode === 'real' && realPaceScenario ? realPaceScenario.points : customSimResult.points

  const activeProbability = useMemo(() => {
    if (!activeGoal) return 0
    if (hasBannerTargets) return activeOutcome.goal.targetProbability
    if (activeGoal.targetWishes <= 0) return 1
    return Math.min(1, activeProjectedWholeWishes / activeGoal.targetWishes)
  }, [activeGoal, activeOutcome, hasBannerTargets, activeProjectedWholeWishes])

  const referenceLines = useMemo<ReferenceLine[]>(() => {
    if (!activeGoal) return []
    if (!hasBannerTargets) {
      if (activeGoal.targetWishes <= 0) return []
      return [
        {
          id: 'target',
          label: t.forecast.goalTarget,
          value: activeGoal.targetWishes,
          stroke: 'var(--accent)',
          labelClass: 'text-accent border-accent/35 bg-accent/10',
          dashArray: '5 4',
        },
      ]
    }
    return [
      {
        id: 'expected',
        label: t.dashboard.expected,
        value: Math.round(currentOutcome.goal.expectedWishes),
        stroke: '#93c5fd',
        labelClass: 'text-sky-300 border-sky-400/35 bg-sky-400/10',
        dashArray: '4 4',
      },
      {
        id: 'recommended',
        label: t.dashboard.recommendedP80,
        value: Math.ceil(currentOutcome.goal.p80Wishes),
        stroke: 'var(--accent)',
        labelClass: 'text-accent border-accent/35 bg-accent/10',
        dashArray: '6 4',
      },
      {
        id: 'max',
        label: t.dashboard.maxPossible,
        value: Math.ceil(currentOutcome.goal.worstCaseWishes),
        stroke: '#fda4af',
        labelClass: 'text-rose-300 border-rose-400/35 bg-rose-400/10',
        dashArray: '2 4',
      },
    ]
  }, [activeGoal, hasBannerTargets, currentOutcome.goal.expectedWishes, currentOutcome.goal.p80Wishes, currentOutcome.goal.worstCaseWishes, t.forecast.goalTarget, t.dashboard.expected, t.dashboard.recommendedP80, t.dashboard.maxPossible])

  function updateSimConfig(patch: Partial<ForecastSimulatorConfig>) {
    setSimConfig((current) => ({ ...current, ...patch }))
  }

  function switchToCustomDate() {
    if (!customTargetDate) {
      const defaultCustom =
        versionTiming && versionTiming.status === 'upcoming'
          ? versionTiming.startsOn
          : new Date(Date.parse(`${todayIso}T00:00:00Z`) + 42 * 86_400_000).toISOString().slice(0, 10)
      setCustomTargetDate(defaultCustom)
    }
    setTargetDateMode('custom')
  }

  const tone = getProbabilityTone(activeProbability)
  const targetP80 = activeGoal
    ? hasBannerTargets
      ? Math.ceil(currentOutcome.goal.p80Wishes)
      : activeGoal.targetWishes
    : 0
  const reachesP80 = activeProjectedWholeWishes >= targetP80

  const entryProgressPercent = Math.min(
    100,
    Math.round((paceAnalysis.distinctEntryCount / paceAnalysis.requiredEntries) * 100),
  )
  const spanProgressPercent = Math.min(
    100,
    Math.round((paceAnalysis.spanDays / paceAnalysis.requiredSpanDays) * 100),
  )

  if (isLoadingGoals || isLoadingLogs) {
    return (
      <main className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
        <div className="flex items-center gap-3">
          <Sparkles className="size-5 animate-spin text-accent" />
          <span>{t.forecast.loading}</span>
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
            <p className="eyebrow">{t.forecast.savingsProjection}</p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">{t.forecast.pageTitle}</h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              {t.forecast.pageDescription}
            </p>
          </div>
          {activeGoal && (
            <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-border/80 bg-muted/40 px-3 py-1.5 text-xs font-medium text-muted-foreground tabular-nums">
              <Flag className="size-3.5 text-accent" />
              <span className="max-w-[200px] truncate text-foreground">{activeGoal.name}</span>
              <span>·</span>
              <span>{effectiveTarget.shortLabel}</span>
            </span>
          )}
        </header>

        {/* Always-visible Disclaimer Banner */}
        <div
          role="note"
          className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] px-4 py-3.5 text-xs leading-relaxed text-amber-100/90 sm:px-5 sm:text-sm"
        >
          <AlertTriangle className="mt-0.5 size-4.5 shrink-0 text-amber-300" />
          <p>
            <strong className="font-semibold text-amber-200">{t.forecast.disclaimerTitle}</strong>{' '}
            {t.forecast.disclaimer}
          </p>
        </div>

        {error && (
          <div role="alert" className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} className="shrink-0 text-xs font-semibold hover:underline">
              {t.forecast.dismiss}
            </button>
          </div>
        )}

        {!activeGoal ? (
          <section className="mt-7">
            <div className="panel flex flex-col items-center justify-center gap-3 border-dashed border-border/80 bg-card/60 px-6 py-14 text-center">
              <div className="grid size-14 place-items-center rounded-2xl bg-accent/10 text-accent ring-1 ring-accent/20">
                <LineChart className="size-6" />
              </div>
              <h2 className="font-display text-xl font-bold">{t.forecast.noActiveGoal}</h2>
              <p className="max-w-md text-sm text-muted-foreground">
                {t.forecast.createOrActivateGoal}
              </p>
              <Link
                href="/goals"
                className="mt-2 inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-transform hover:-translate-y-0.5 active:translate-y-0"
              >
                <Flag className="size-4" /> {t.forecast.openGoals}
              </Link>
            </div>
          </section>
        ) : (
          <>
            {/* Mode Switcher + Target Date Toolbar */}
            <section className="mt-6">
              <div className="panel flex flex-col gap-3.5 border-border/80 bg-card/65 p-3.5 lg:flex-row lg:items-center lg:justify-between">
                {/* Main Mode Tabs */}
                <div
                  role="tablist"
                  aria-label={t.forecast.calculationMode}
                  className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-muted/35 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'simulator'}
                    onClick={() => setMode('simulator')}
                    className={`inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                      mode === 'simulator'
                        ? 'bg-accent text-accent-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <SlidersHorizontal className="size-3.5" />
                    <span>{t.forecast.customAccountSimulator}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'real'}
                    onClick={() => setMode('real')}
                    className={`inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                      mode === 'real'
                        ? 'bg-accent text-accent-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <TrendingUp className="size-3.5" />
                    <span>{t.forecast.realPaceOLS}</span>
                    {paceAnalysis.status === 'insufficient_data' && <Lock className="size-3 opacity-75" />}
                  </button>
                </div>

                {/* Target Date Selector */}
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label={t.forecast.targetDateMode}
                    className="inline-flex rounded-xl border border-border/80 bg-muted/35 p-1"
                  >
                    <button
                      type="button"
                      aria-pressed={targetDateMode === 'version'}
                      onClick={() => setTargetDateMode('version')}
                      className={`h-7 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                        targetDateMode === 'version'
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {t.forecast.targetVersion}{activeGoal.targetVersion ? ` (v${activeGoal.targetVersion})` : ''}
                    </button>
                    <button
                      type="button"
                      aria-pressed={targetDateMode === 'custom'}
                      onClick={switchToCustomDate}
                      className={`h-7 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                        targetDateMode === 'custom'
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {t.forecast.customDate}
                    </button>
                  </div>

                  {targetDateMode === 'custom' && (
                    <input
                      type="date"
                      aria-label={t.forecast.customTargetDate}
                      min={todayIso}
                      value={customTargetDate}
                      onChange={(event) => setCustomTargetDate(event.target.value)}
                      className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground outline-none transition-colors hover:border-accent/40 focus:ring-2 focus:ring-ring tabular-nums"
                    />
                  )}
                </div>
              </div>

              {!effectiveTarget.hasUpcomingTarget && (
                <div className="mt-3 flex flex-col gap-3 rounded-xl border border-accent-secondary/30 bg-accent-secondary/[0.07] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5 text-xs leading-relaxed text-muted-foreground">
                    <Info className="mt-0.5 size-4 shrink-0 text-accent-secondary" />
                    <p>
                      {targetDateMode === 'custom'
                        ? t.forecast.chooseFutureDate
                        : !activeGoal.targetVersion
                          ? t.forecast.goalNoVersion
                          : versionTiming?.status === 'current'
                            ? interpolate(t.forecast.versionLive, { version: activeGoal.targetVersion })
                            : interpolate(t.forecast.versionEnded, { version: activeGoal.targetVersion })}
                    </p>
                  </div>
                  <Link
                    href="/goals"
                    className="inline-flex h-8 w-fit shrink-0 items-center gap-1 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-accent hover:bg-muted"
                  >
                    {t.forecast.openGoals} <ChevronRight className="size-3.5" />
                  </Link>
                </div>
              )}
            </section>

            {/* 1 · Summary Cards */}
            <section aria-labelledby="forecast-summary-heading" className="mt-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 id="forecast-summary-heading" className="eyebrow">{t.forecast.projectionSummary}</h2>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {mode === 'real' ? t.forecast.realPaceOLS : interpolate(t.forecast.simulatorSummary, { preset: t.forecast.presets[customSimResult.breakdown.patchPreset.id] })}
                  {effectiveTarget.hasUpcomingTarget ? ` · ${effectiveTarget.label}` : ''}
                </span>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="panel flex flex-col justify-between border-accent/25 bg-gradient-to-br from-accent/[0.08] via-card/90 to-card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.forecast.projectedWishes}
                    </p>
                    <span className="metric-icon metric-orange rounded-lg">
                      <WalletCards className="size-4" />
                    </span>
                  </div>
                  <div className="mt-3 font-display text-3xl font-bold tracking-tight tabular-nums sm:text-[2.1rem]">
                    <WishAmount value={activeProjectedWholeWishes} iconClassName="size-6" gapClassName="gap-1.5" />
                  </div>
                  <p className="mt-2.5 border-t border-border/50 pt-2.5 text-xs text-muted-foreground tabular-nums">
                    <span className="font-semibold text-emerald-300">
                      {interpolate(t.forecast.newlyProjected, { count: formatNumber(Math.floor(activeTotalAddedWishes), 0) })}
                    </span>{' '}
                    {interpolate(t.forecast.savedToday, { count: formatNumber(availableWishes, 0) })}
                  </p>
                </div>

                <div className={`panel flex flex-col justify-between p-5 ${tone.panelClass}`}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {hasBannerTargets ? t.forecast.estimatedOdds : t.forecast.goalCoverage}
                    </p>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${tone.badgeClass}`}>
                      {t.forecast[tone.label]}
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className={`font-display text-3xl font-bold tracking-tight tabular-nums sm:text-[2.1rem] ${tone.textClass}`}>
                      {formatPercent(activeProbability)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {hasBannerTargets ? t.forecast.onTargetDate : t.forecast.ofManualGoal}
                    </span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-background/60">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${tone.barClass}`}
                      style={{ width: `${Math.min(100, Math.max(2, activeProbability * 100))}%` }}
                    />
                  </div>
                </div>

                <div className="panel flex flex-col justify-between border-border/80 bg-card/70 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.forecast.effectivePace}
                    </p>
                    <span className="metric-icon metric-green rounded-lg">
                      <TrendingUp className="size-4" />
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-display text-3xl font-bold tracking-tight tabular-nums">
                      +{formatNumber(activeEquivalentDaily)}
                    </span>
                    <span className="text-xs font-medium text-muted-foreground">{t.forecast.wishesPerDay}</span>
                  </div>
                  <p className="mt-2.5 border-t border-border/50 pt-2.5 text-xs text-muted-foreground tabular-nums">
                    {interpolate(t.forecast.wishesPerPatch, { count: formatNumber(activeEquivalentDaily * FORECAST_PATCH_DAYS, 1) })}
                    {mode === 'real' && paceAnalysis.status === 'ready' && paceAnalysis.spendingEventsCount > 0 && (
                      <span className="block pt-0.5 text-[11px] text-accent-secondary">
                        {interpolate(paceAnalysis.spendingEventsCount === 1 ? t.forecast.pullDayIsolated : t.forecast.pullDaysIsolated, {
                          count: paceAnalysis.spendingEventsCount,
                          wishes: formatNumber(paceAnalysis.totalSpentWishes, 0),
                        })}
                      </span>
                    )}
                  </p>
                </div>

                <div className="panel flex flex-col justify-between border-border/80 bg-card/70 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.forecast.targetMilestone}
                    </p>
                    <span className="metric-icon metric-blue rounded-lg">
                      <CalendarDays className="size-4" />
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="font-display text-3xl font-bold tracking-tight tabular-nums">
                      {effectiveTarget.hasUpcomingTarget
                        ? interpolate(t.forecast.daysShort, { count: formatNumber(effectiveTarget.daysRemaining, 0) })
                        : '—'}
                    </span>
                    <span className="text-xs font-medium text-muted-foreground">
                      {interpolate(t.forecast.daysToTarget, { target: effectiveTarget.shortLabel })}
                    </span>
                  </div>
                  <p className="mt-2.5 border-t border-border/50 pt-2.5 text-xs text-muted-foreground tabular-nums">
                    {targetP80 > 0 ? (
                      reachesP80 ? (
                        <span className="font-semibold text-emerald-300">
                          {interpolate(t.forecast.meetsTarget, { target: hasBannerTargets ? 'P80' : t.forecast.goal, count: formatNumber(targetP80) })}
                        </span>
                      ) : (
                        <span>
                          {interpolate(t.forecast.shortOfTarget, {
                            target: hasBannerTargets ? 'P80' : t.forecast.goal,
                            count: formatNumber(targetP80 - activeProjectedWholeWishes, 0),
                          })}
                        </span>
                      )
                    ) : (
                      t.forecast.noWishTarget
                    )}
                  </p>
                </div>
              </div>
            </section>

            {/* 2 · Mode-Specific Controls & Breakdown */}
            {mode === 'simulator' ? (
              <section aria-labelledby="forecast-simulator-heading" className="mt-8">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 id="forecast-simulator-heading" className="eyebrow">{t.forecast.simulatorHeading}</h2>
                  <button
                    type="button"
                    onClick={() => setSimConfig(DEFAULT_FORECAST_SIMULATOR_CONFIG)}
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border/80 bg-card px-2.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-accent/40 hover:text-foreground"
                  >
                    <RotateCcw className="size-3" /> {t.forecast.resetDefaults}
                  </button>
                </div>

                <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
                  {/* Controls Panel */}
                  <div className="panel space-y-5 border-border/80 bg-card/70 p-5 sm:p-6">
                    {/* Layer A: Base F2P Patch Content */}
                    <div>
                      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-foreground">
                          {t.forecast.baseF2PIncome}
                        </p>
                        <span className="text-[11px] text-muted-foreground">
                          {interpolate(t.forecast.baseF2PDescription, { count: formatNumber(FORECAST_DAILY_COMMISSION_PRIMOS, 0) })}
                        </span>
                      </div>
                      <div className="grid gap-2.5 sm:grid-cols-3">
                        {FORECAST_PATCH_PRESETS.map((preset) => {
                          const active = simConfig.patchPreset === preset.id
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => updateSimConfig({ patchPreset: preset.id })}
                              className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                                active
                                  ? 'border-accent/60 bg-accent/[0.1] text-foreground'
                                  : 'border-border/80 bg-muted/20 text-muted-foreground hover:border-accent/35 hover:text-foreground'
                              }`}
                            >
                              <div className="flex w-full items-center justify-between gap-2">
                                <span className="text-xs font-bold text-foreground">{t.forecast.presets[preset.id]}</span>
                                <span className="rounded-full bg-background/70 px-2 py-0.5 text-[10px] font-bold text-accent tabular-nums">
                                  {interpolate(t.forecast.wishAmount, {
                                    count: formatNumber(preset.baseWishesPerPatch, 0),
                                    unit: t.forecast.wishAbbreviation,
                                  })}
                                </span>
                              </div>
                              <span className="mt-1 text-[11px] text-muted-foreground">{t.forecast.presetExamples[preset.id === 'dry' ? 'dryExample' : preset.id === 'average' ? 'averageExample' : 'bigExample']}</span>
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {/* Layer B: Endgame & Stardust Shop */}
                    <div className="border-t border-border/60 pt-5">
                      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
                          <Sword className="size-3.5 text-accent-secondary" />
                          {t.forecast.endgameCalendar}
                        </p>
                        <span className="text-[11px] text-muted-foreground">
                          {interpolate(t.forecast.exactResets, {
                            start: formatDate(todayIso, { dateStyle: 'medium' }),
                            end: formatDate(effectiveTarget.targetDate, { dateStyle: 'medium' }),
                          })}
                        </span>
                      </div>

                      <div className="grid gap-3.5 sm:grid-cols-3">
                        <label className="field">
                          <span className="flex items-center justify-between gap-1">
                            <span>{t.forecast.abyssDay}</span>
                            <span className="text-[10px] font-semibold text-accent-secondary tabular-nums">
                              {interpolate(t.forecast.countMultiplier, { count: formatNumber(customSimResult.breakdown.abyssResetDates.length, 0) })}
                            </span>
                          </span>
                          <select
                            value={simConfig.abyssTier}
                            onChange={(event) => updateSimConfig({ abyssTier: event.target.value as ForecastSimulatorConfig['abyssTier'] })}
                          >
                            {FORECAST_ABYSS_TIERS.map((tier) => (
                              <option key={tier.id} value={tier.id}>
                                {t.forecast.abyss[tier.id]} · {formatNumber(tier.primos)}p
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="field">
                          <span className="flex items-center justify-between gap-1">
                            <span>{t.forecast.theaterDay}</span>
                            <span className="text-[10px] font-semibold text-accent-secondary tabular-nums">
                              {interpolate(t.forecast.countMultiplier, { count: formatNumber(customSimResult.breakdown.theaterResetDates.length, 0) })}
                            </span>
                          </span>
                          <select
                            value={simConfig.theaterTier}
                            onChange={(event) => updateSimConfig({ theaterTier: event.target.value as ForecastSimulatorConfig['theaterTier'] })}
                          >
                            {FORECAST_THEATER_TIERS.map((tier) => (
                              <option key={tier.id} value={tier.id}>
                                {t.forecast.theater[tier.id]} · {formatNumber(tier.primos)}p
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="field">
                          <span className="flex items-center justify-between gap-1">
                            <span>{t.forecast.onslaughtCycle}</span>
                            <span className="text-[10px] font-semibold text-accent-secondary tabular-nums">
                              {interpolate(t.forecast.countMultiplier, { count: formatNumber(customSimResult.breakdown.onslaughtDates.length, 0) })}
                            </span>
                          </span>
                          <select
                            value={simConfig.onslaughtTier}
                            onChange={(event) => updateSimConfig({ onslaughtTier: event.target.value as ForecastSimulatorConfig['onslaughtTier'] })}
                          >
                            {FORECAST_ONSLAUGHT_TIERS.map((tier) => (
                              <option key={tier.id} value={tier.id}>
                                {t.forecast.onslaught[tier.id]} · {formatNumber(tier.primos)}p
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <label className="mt-3.5 inline-flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/25 px-3.5 py-2.5 text-xs transition-colors hover:border-accent/35">
                        <span className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={simConfig.includeStardustShop}
                            onChange={(event) => updateSimConfig({ includeStardustShop: event.target.checked })}
                            className="size-4 accent-[var(--accent)]"
                          />
                          <Store className="size-3.5 text-accent-secondary" />
                          <span className="font-semibold text-foreground">
                            {t.forecast.paimonShop}
                          </span>
                        </span>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground tabular-nums whitespace-nowrap">
                          {simConfig.includeStardustShop
                            ? interpolate(t.forecast.stardustStatus, {
                              count: formatNumber(customSimResult.breakdown.stardustWishes, 0),
                              unit: t.forecast.wishAbbreviation,
                              resets: formatNumber(customSimResult.breakdown.stardustResetDates.length, 0),
                            })
                            : t.forecast.off}
                        </span>
                      </label>
                    </div>

                    {/* Layer C: Subscriptions (Welkin & Battle Pass) */}
                    <div className="border-t border-border/60 pt-5">
                      <p className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
                        <Moon className="size-3.5 text-accent" />
                        {t.forecast.subscriptions}
                      </p>

                      {/* Welkin Moon */}
                      <div className="rounded-xl border border-border/75 bg-muted/20 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-foreground">{t.forecast.welkin}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {interpolate(t.forecast.welkinDescription, { count: formatNumber(FORECAST_WELKIN_DAILY_PRIMOS, 0) })}
                            </p>
                          </div>
                          <div className="inline-flex rounded-lg border border-border/80 bg-background/60 p-0.5">
                            {(
                              [
                                { id: 'none', label: t.forecast.none },
                                { id: 'days', label: t.forecast.exactDays },
                                { id: 'always', label: t.forecast.alwaysActive },
                              ] as const
                            ).map((option) => (
                              <button
                                key={option.id}
                                type="button"
                                aria-pressed={simConfig.welkinMode === option.id}
                                onClick={() => updateSimConfig({ welkinMode: option.id })}
                                className={`h-7 rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                                  simConfig.welkinMode === option.id
                                    ? 'bg-accent text-accent-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {simConfig.welkinMode === 'days' && (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <input
                              type="number"
                              min={0}
                              max={1825}
                              aria-label={t.forecast.welkinDays}
                              value={simConfig.welkinDays}
                              onChange={(event) =>
                                updateSimConfig({
                                  welkinDays: Math.max(0, Math.min(1825, Math.trunc(Number(event.target.value) || 0))),
                                })
                              }
                              className="h-9 w-24 rounded-lg border border-border bg-background px-3 text-xs font-semibold tabular-nums outline-none focus:ring-2 focus:ring-ring"
                            />
                            <span className="text-xs text-muted-foreground">{t.forecast.dayCount}</span>
                            <div className="flex flex-wrap gap-1.5 sm:ml-2">
                              {[30, 60, 90].map((presetDays) => (
                                <button
                                  key={presetDays}
                                  type="button"
                                  onClick={() => updateSimConfig({ welkinDays: presetDays })}
                                  className="h-7 rounded-md border border-border/80 bg-card px-2.5 text-[11px] font-semibold text-muted-foreground hover:border-accent/40 hover:text-foreground tabular-nums"
                                >
                                  {interpolate(t.forecast.dayPreset, {
                                    count: formatNumber(presetDays, 0),
                                    months: formatNumber(presetDays / 30, 0),
                                  })}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {simConfig.welkinMode !== 'none' && (
                          <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                            <input
                              type="checkbox"
                              checked={simConfig.includeWelkinGenesis}
                              onChange={(event) => updateSimConfig({ includeWelkinGenesis: event.target.checked })}
                              className="size-3.5 accent-[var(--accent)]"
                            />
                            <span>
                              {interpolate(t.forecast.includeGenesis, { count: formatNumber(FORECAST_WELKIN_GENESIS_CRYSTALS) })}
                              {simConfig.includeWelkinGenesis
                                ? interpolate(t.forecast.welkinGenesisStatus, {
                                  count: formatNumber(customSimResult.breakdown.welkinBlessingsCount, 0),
                                  crystals: formatNumber(customSimResult.breakdown.welkinGenesisCrystals, 0),
                                })
                                : ''}
                            </span>
                          </label>
                        )}
                      </div>

                      {/* Battle Pass */}
                      <div className="mt-3 rounded-xl border border-border/75 bg-muted/20 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-foreground">{t.forecast.battlePass}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {interpolate(t.forecast.battlePassDescription, { count: formatNumber(FORECAST_BP_WISHES_PER_PASS) })}
                            </p>
                          </div>
                          <div className="inline-flex rounded-lg border border-border/80 bg-background/60 p-0.5">
                            {(
                              [
                                { id: 'off', label: t.forecast.off },
                                { id: 'every-patch', label: t.forecast.everyPatch },
                                { id: 'manual', label: t.forecast.manualCount },
                              ] as const
                            ).map((option) => (
                              <button
                                key={option.id}
                                type="button"
                                aria-pressed={simConfig.battlePassMode === option.id}
                                onClick={() => updateSimConfig({ battlePassMode: option.id })}
                                className={`h-7 rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                                  simConfig.battlePassMode === option.id
                                    ? 'bg-accent text-accent-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {simConfig.battlePassMode === 'manual' && (
                          <div className="mt-3 flex items-center gap-2">
                            <input
                              type="number"
                              min={0}
                              max={50}
                              aria-label={t.forecast.battlePassCount}
                              value={simConfig.battlePassCount}
                              onChange={(event) =>
                                updateSimConfig({
                                  battlePassCount: Math.max(0, Math.min(50, Math.trunc(Number(event.target.value) || 0))),
                                })
                              }
                              className="h-9 w-24 rounded-lg border border-border bg-background px-3 text-xs font-semibold tabular-nums outline-none focus:ring-2 focus:ring-ring"
                            />
                            <span className="text-xs text-muted-foreground">
                              {interpolate(simConfig.battlePassCount === 1 ? t.forecast.onePassBeforeTarget : t.forecast.passBeforeTarget, { count: simConfig.battlePassCount })}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Itemized Breakdown Panel */}
                  <aside className="panel flex flex-col justify-between border-border/80 bg-card/70 p-5 sm:p-6">
                    <div>
                      <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
                        <h3 className="font-display text-base font-bold">{t.forecast.incomeBreakdown}</h3>
                        <span className="rounded-full bg-accent/12 px-2.5 py-0.5 text-[10px] font-bold text-accent tabular-nums">
                          {interpolate(t.forecast.daysWindow, { count: formatNumber(customSimResult.daysRemaining, 0) })}
                        </span>
                      </div>

                      <dl className="mt-3 divide-y divide-border/45 text-xs">
                        <BreakdownRow
                          label={t.forecast.dailyCommissions}
                          detail={interpolate(t.forecast.commissionDetail, {
                            days: formatNumber(customSimResult.daysRemaining, 0),
                            primos: formatNumber(FORECAST_DAILY_COMMISSION_PRIMOS, 0),
                          })}
                          wishes={customSimResult.breakdown.dailyCommissionWishes}
                        />
                        <BreakdownRow
                          label={interpolate(t.forecast.patchContent, { patch: t.forecast.presets[customSimResult.breakdown.patchPreset.id] })}
                          detail={t.forecast.eventsQuestsMaintenanceCodes}
                          wishes={customSimResult.breakdown.patchContentWishes}
                        />
                        <BreakdownRow
                          label={t.forecast.abyssTitle}
                          detail={interpolate(t.forecast.resets, { count: formatNumber(customSimResult.breakdown.abyssResetDates.length, 0) })}
                          wishes={customSimResult.breakdown.abyssWishes}
                        />
                        <BreakdownRow
                          label={t.forecast.theaterTitle}
                          detail={interpolate(t.forecast.resetDayOne, { count: formatNumber(customSimResult.breakdown.theaterResetDates.length, 0) })}
                          wishes={customSimResult.breakdown.theaterWishes}
                        />
                        <BreakdownRow
                          label={t.forecast.onslaughtTitle}
                          detail={interpolate(t.forecast.cycles, { count: formatNumber(customSimResult.breakdown.onslaughtDates.length, 0) })}
                          wishes={customSimResult.breakdown.onslaughtWishes}
                        />
                        <BreakdownRow
                          label={t.forecast.paimonShop}
                          detail={interpolate(t.forecast.stardustResets, { count: formatNumber(customSimResult.breakdown.stardustResetDates.length, 0) })}
                          wishes={customSimResult.breakdown.stardustWishes}
                        />
                        <BreakdownRow
                          label={t.forecast.welkin}
                          detail={interpolate(customSimResult.breakdown.welkinActiveDays === 1 ? t.forecast.activeDay : t.forecast.activeDays, {
                            count: customSimResult.breakdown.welkinActiveDays,
                            primos: FORECAST_WELKIN_DAILY_PRIMOS,
                          })}
                          wishes={customSimResult.breakdown.welkinWishes}
                        />
                        {customSimResult.breakdown.welkinGenesisWishes > 0 && (
                          <BreakdownRow
                            label={t.forecast.genesisCrystals}
                            detail={interpolate(t.forecast.genesisDetails, {
                              count: formatNumber(customSimResult.breakdown.welkinBlessingsCount, 0),
                              crystals: formatNumber(FORECAST_WELKIN_GENESIS_CRYSTALS, 0),
                            })}
                            wishes={customSimResult.breakdown.welkinGenesisWishes}
                          />
                        )}
                        <BreakdownRow
                          label={t.forecast.battlePass}
                          detail={interpolate(customSimResult.breakdown.battlePassCount === 1 ? t.forecast.battlePassOne : t.forecast.battlePasses, {
                            count: customSimResult.breakdown.battlePassCount,
                          })}
                          wishes={customSimResult.breakdown.battlePassWishes}
                        />
                      </dl>
                    </div>

                    <div className="mt-4 rounded-xl border border-accent/30 bg-accent/[0.08] p-4">
                      <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                        <span>{t.forecast.totalProjectedGain}</span>
                        <span className="font-display text-lg font-bold text-emerald-300 tabular-nums">
                          {interpolate(t.forecast.wishAmount, {
                            count: `+${formatNumber(customSimResult.breakdown.totalAddedWishes, 1)}`,
                            unit: t.forecast.wishAbbreviation,
                          })}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-baseline justify-between gap-2 border-t border-border/50 pt-1.5 text-xs">
                        <span className="font-semibold text-foreground">{interpolate(t.forecast.finalTotal, { count: formatNumber(availableWishes, 0) })}</span>
                        <span className="font-display text-lg font-bold text-accent tabular-nums">
                          {interpolate(t.forecast.wishAmount, {
                            count: formatNumber(customSimResult.projectedWholeWishes, 0),
                            unit: t.forecast.wishAbbreviation,
                          })}
                        </span>
                      </div>
                    </div>
                  </aside>
                </div>
              </section>
            ) : (
              /* My Real Pace (OLS) Section */
              <section aria-labelledby="forecast-realpace-heading" className="mt-8">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 id="forecast-realpace-heading" className="eyebrow">{t.forecast.realPaceHeading}</h2>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border/80 bg-card/70 px-3 py-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={realPaceIncludeStardust}
                      onChange={(event) => setRealPaceIncludeStardust(event.target.checked)}
                      className="size-3.5 accent-[var(--accent)]"
                    />
                    <Store className="size-3.5 text-accent-secondary" />
                    <span className="font-semibold text-foreground">
                      {interpolate(t.forecast.stardustPerMonth, { count: formatNumber(FORECAST_STARDUST_WISHES_PER_MONTH, 0) })}
                    </span>
                  </label>
                </div>

                {paceAnalysis.status === 'insufficient_data' ? (
                  <div className="panel border-border/80 bg-card/70 p-5 sm:p-6">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="max-w-2xl">
                        <h3 className="font-display text-lg font-bold">{t.forecast.moreHistory}</h3>
                        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                          {interpolate(t.forecast.minimumHistory, {
                            entries: paceAnalysis.requiredEntries,
                            days: paceAnalysis.requiredSpanDays,
                          })}
                        </p>
                        <p className="mt-2 text-xs font-medium text-amber-200">
                          {paceAnalysis.missingEntries > 0 && paceAnalysis.missingSpanDays > 0
                            ? interpolate(t.forecast.missingDatesAndDays, {
                              entries: paceAnalysis.missingEntries,
                              days: paceAnalysis.missingSpanDays,
                            })
                            : paceAnalysis.missingEntries > 0
                              ? interpolate(t.forecast.missingDates, { count: formatNumber(paceAnalysis.missingEntries, 0) })
                              : interpolate(t.forecast.missingDays, { count: formatNumber(paceAnalysis.missingSpanDays, 0) })}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setMode('simulator')}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
                        >
                          <SlidersHorizontal className="size-3.5" /> {t.forecast.openSimulator}
                        </button>
                        <Link
                          href="/logs"
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-foreground hover:bg-muted"
                        >
                          {t.forecast.logbook} <ChevronRight className="size-3.5" />
                        </Link>
                      </div>
                    </div>

                    <div className="mt-5 grid gap-4 sm:grid-cols-2">
                      <div className="rounded-xl border border-border/70 bg-muted/25 p-4">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-foreground">{t.forecast.distinctLoggedDates}</span>
                          <span className="font-semibold text-muted-foreground tabular-nums">
                            {formatNumber(paceAnalysis.distinctEntryCount, 0)} / {formatNumber(paceAnalysis.requiredEntries, 0)}
                          </span>
                        </div>
                        <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-background/70">
                          <div
                            className={`h-full rounded-full ${paceAnalysis.missingEntries === 0 ? 'bg-emerald-400' : 'bg-amber-400'}`}
                            style={{ width: `${entryProgressPercent}%` }}
                          />
                        </div>
                      </div>
                      <div className="rounded-xl border border-border/70 bg-muted/25 p-4">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-foreground">{t.forecast.spanFromEntries}</span>
                          <span className="font-semibold text-muted-foreground tabular-nums">
                            {formatNumber(paceAnalysis.spanDays, 0)} / {formatNumber(paceAnalysis.requiredSpanDays, 0)} {t.forecast.dayCount}
                          </span>
                        </div>
                        <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-background/70">
                          <div
                            className={`h-full rounded-full ${paceAnalysis.missingSpanDays === 0 ? 'bg-emerald-400' : 'bg-amber-400'}`}
                            style={{ width: `${spanProgressPercent}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="panel grid gap-4 border-border/80 bg-card/70 p-5 sm:grid-cols-3 sm:p-6">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t.forecast.historyWindow}</p>
                      <p className="mt-1 font-display text-2xl font-bold tabular-nums">{interpolate(t.forecast.daysPlural, { count: formatNumber(paceAnalysis.spanDays, 0) })}</p>
                      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                        {interpolate(t.forecast.distinctEntriesDiscarded, { count: formatNumber(paceAnalysis.distinctEntryCount, 0) })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t.forecast.isolatedSpendDays}</p>
                      <p className="mt-1 font-display text-2xl font-bold tabular-nums">{formatNumber(paceAnalysis.spendingEventsCount, 0)}</p>
                      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                        {interpolate(t.forecast.excludedFromSlope, { count: formatNumber(paceAnalysis.totalSpentWishes, 1) })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t.forecast.stardustBonusAdded}</p>
                      <p className="mt-1 font-display text-2xl font-bold text-accent-secondary tabular-nums">
                        {interpolate(t.forecast.wishAmount, {
                          count: `+${formatNumber(realPaceScenario?.stardustBonusWishes ?? 0, 0)}`,
                          unit: t.forecast.wishAbbreviation,
                        })}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                        {interpolate(t.forecast.resetCountDayOne, {
                          count: formatNumber(realPaceScenario?.stardustResetDates.length ?? 0, 0),
                        })}
                      </p>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* 3 · Trajectory Chart */}
            <section aria-labelledby="forecast-chart-heading" className="mt-8">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 id="forecast-chart-heading" className="eyebrow">{t.forecast.trajectoryChart}</h2>
                <span className="text-xs text-muted-foreground">
                  {t.forecast.actualAndProjection}
                </span>
              </div>

              <div className="panel border-border/80 bg-card/70 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold">
                      {interpolate(t.forecast.wishTrajectory, { target: effectiveTarget.shortLabel })}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {t.forecast.chartInstructions}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-2.5 py-1 text-foreground">
                      <span className="h-0.5 w-4 rounded-full bg-accent" /> {t.forecast.actual}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-2.5 py-1 text-foreground">
                      <span className="h-0 w-4 border-t-2 border-dashed border-accent-secondary" /> {t.forecast.projected}
                    </span>
                    {referenceLines.map((line) => (
                      <span
                        key={line.id}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium tabular-nums whitespace-nowrap ${line.labelClass}`}
                      >
                        {interpolate(t.forecast.wishAmount, {
                          count: formatNumber(line.value, 0),
                          unit: t.forecast.wishAbbreviation,
                        })}
                      </span>
                    ))}
                  </div>
                </div>

                {paceAnalysis.history.length > 0 || activePoints.length > 1 ? (
                  <ForecastTrajectoryChart
                    history={paceAnalysis.history}
                    projection={activePoints}
                    referenceLines={referenceLines}
                  />
                ) : (
                  <div className="mt-4 rounded-xl border border-dashed border-border/80 bg-muted/10 px-5 py-12 text-center text-sm text-muted-foreground">
                    {t.forecast.renderTrajectory}
                  </div>
                )}
              </div>
            </section>

            {/* 4 · Quick Benchmark Comparison */}
            <section aria-labelledby="forecast-benchmarks-heading" className="mt-8">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 id="forecast-benchmarks-heading" className="eyebrow">{t.forecast.calibratedBenchmarks}</h2>
                <span className="text-xs text-muted-foreground">
                  {t.forecast.loadPreset}
                </span>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                {benchmarks.map((item) => {
                  const prob = hasBannerTargets
                    ? item.outcome.goal.targetProbability
                    : activeGoal.targetWishes > 0
                      ? Math.min(1, item.result.projectedWholeWishes / activeGoal.targetWishes)
                      : 1
                  const itemTone = getProbabilityTone(prob)

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSimConfig({ ...DEFAULT_FORECAST_SIMULATOR_CONFIG, ...item.overrides })
                        setMode('simulator')
                      }}
                      className="panel flex flex-col justify-between border-border/80 bg-card/70 p-4 text-left transition-colors hover:border-accent/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-display text-sm font-bold text-foreground">{item.label}</p>
                          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{item.sublabel}</p>
                        </div>
                        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums whitespace-nowrap ${itemTone.badgeClass}`}>
                          {formatPercent(prob, 0)}
                        </span>
                      </div>
                      <div className="mt-4 flex items-baseline justify-between gap-2">
                        <span className="font-display text-2xl font-bold tabular-nums text-foreground">
                          {formatNumber(item.result.projectedWholeWishes, 0)}
                          <span className="ml-1 text-xs font-medium text-muted-foreground">{t.forecast.wishes}</span>
                        </span>
                        <span className="text-xs font-semibold text-emerald-300 tabular-nums">
                          {interpolate(t.forecast.wishAmount, {
                            count: `+${formatNumber(Math.floor(item.result.breakdown.totalAddedWishes), 0)}`,
                            unit: t.forecast.wishAbbreviation,
                          })}
                        </span>
                      </div>
                      <p className="mt-2 border-t border-border/50 pt-2 text-[11px] text-muted-foreground tabular-nums">
                        {interpolate(t.forecast.patchPer42Days, { count: formatNumber(item.result.breakdown.equivalentPatchWishes, 1) })}
                      </p>
                    </button>
                  )
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  )
}

function BreakdownRow({
  label,
  detail,
  wishes,
}: {
  label: string
  detail: string
  wishes: number
}) {
  const { t, formatNumber: localizeNumber } = useLanguage()
  const formatNumber = (value: number, maximumFractionDigits = 2) =>
    localizeNumber(value, { maximumFractionDigits })
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <dt className="truncate font-semibold text-foreground">{label}</dt>
        <dd className="truncate text-[11px] text-muted-foreground">{detail}</dd>
      </div>
      <span className={`shrink-0 font-semibold tabular-nums ${wishes > 0 ? 'text-foreground' : 'text-muted-foreground/60'}`}>
        {interpolate(t.forecast.wishAmount, {
          count: `+${formatNumber(wishes, 2)}`,
          unit: t.forecast.wishAbbreviation,
        })}
      </span>
    </div>
  )
}

const ForecastTrajectoryChart = memo(function ForecastTrajectoryChart({
  history,
  projection,
  referenceLines,
}: {
  history: ForecastHistoryPoint[]
  projection: ForecastProjectionPoint[]
  referenceLines: ReferenceLine[]
}) {
  const { t, formatNumber: localizeNumber, formatDate } = useLanguage()
  const formatNumber = (value: number, maximumFractionDigits = 2) =>
    localizeNumber(value, { maximumFractionDigits })
  const translateEvent = (eventLabel: string) => {
    const wishAmount = eventLabel.match(/\+([\d.]+)w/)?.[1]
    const primoAmount = eventLabel.match(/\+([\d.]+)p/)?.[1]
    const crystalAmount = eventLabel.match(/\+([\d.]+) GC/)?.[1]
    const itemCount = eventLabel.match(/×([\d.]+)/)?.[1]
    if (eventLabel.startsWith('Stardust Shop') && wishAmount) {
      return interpolate(t.forecast.stardustEvent, { count: formatNumber(Number(wishAmount)) })
    }
    if (eventLabel.startsWith('Welkin Crystals') && crystalAmount) {
      return interpolate(t.forecast.welkinCrystalsEvent, { count: formatNumber(Number(crystalAmount)) })
    }
    if (eventLabel.startsWith('Battle Pass') && wishAmount && itemCount) {
      return interpolate(t.forecast.battlePassEvent, {
        count: formatNumber(Number(itemCount), 0),
        wishes: formatNumber(Number(wishAmount)),
      })
    }
    if (eventLabel.startsWith('Imaginarium Theater') && primoAmount) {
      return interpolate(t.forecast.theaterEvent, { count: formatNumber(Number(primoAmount), 0) })
    }
    if (eventLabel.startsWith('Spiral Abyss') && primoAmount) {
      return interpolate(t.forecast.abyssEvent, { count: formatNumber(Number(primoAmount), 0) })
    }
    if (eventLabel.startsWith('Stygian Onslaught') && primoAmount) {
      return interpolate(t.forecast.onslaughtEvent, { count: formatNumber(Number(primoAmount), 0) })
    }
    return eventLabel
  }
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const combined = useMemo(() => {
    const historyPoints: TrajectoryPoint[] = history.map((point) => ({
      kind: 'history',
      date: point.date,
      timestamp: Date.parse(`${point.date}T00:00:00Z`),
      totalWishes: point.totalWishes,
      isSpendEvent: point.isSpendEvent,
      spendDropWishes: point.spendDropWishes,
      events: [],
      hasSpecialReset: false,
    }))

    const projectionPoints: TrajectoryPoint[] = projection.map((point) => {
      const events = point.events ?? []
      return {
        kind: 'projected',
        date: point.date,
        timestamp: Date.parse(`${point.date}T00:00:00Z`),
        totalWishes: point.projectedWishes,
        isSpendEvent: false,
        spendDropWishes: 0,
        events,
        hasSpecialReset: events.length > 0,
      }
    })

    const allPoints = [...historyPoints, ...projectionPoints]
    const allValues = [
      ...allPoints.map((p) => p.totalWishes),
      ...referenceLines.map((line) => line.value),
    ]
    const minimum = allValues.length > 0 ? Math.min(0, ...allValues) : 0
    const maximum = allValues.length > 0 ? Math.max(10, ...allValues) : 100
    const step = getNiceChartStep((maximum - minimum || 10) / 4)
    const domainMin = Math.max(0, Math.floor(minimum / step) * step)
    const domainMax = Math.max(domainMin + step, Math.ceil((maximum + step * 0.25) / step) * step)
    const ticks = Array.from(
      { length: Math.max(1, Math.round((domainMax - domainMin) / step) + 1) },
      (_, index) => domainMin + index * step,
    )

    const timestamps = allPoints.map((p) => p.timestamp)
    const minTimestamp = timestamps.length > 0 ? Math.min(...timestamps) : 0
    const maxTimestamp = timestamps.length > 0 ? Math.max(...timestamps) : minTimestamp
    const timeRange = maxTimestamp - minTimestamp

    const toX = (ts: number) => (timeRange <= 0 ? 50 : ((ts - minTimestamp) / timeRange) * 100)
    const toY = (value: number) => 92 - ((value - domainMin) / (domainMax - domainMin)) * 84

    const positionedHistory = historyPoints.map((point) => ({
      ...point,
      x: toX(point.timestamp),
      y: toY(point.totalWishes),
    }))
    const positionedProjection = projectionPoints.map((point) => ({
      ...point,
      x: toX(point.timestamp),
      y: toY(point.totalWishes),
    }))

    const connectorPoints =
      positionedHistory.length > 0 && positionedProjection.length > 0
        ? [positionedHistory[positionedHistory.length - 1], positionedProjection[0]]
        : []

    return {
      ticks,
      toY,
      positionedHistory,
      positionedProjection,
      connectorLine: connectorPoints.map((p) => `${p.x},${p.y}`).join(' '),
      historyLine: positionedHistory.map((p) => `${p.x},${p.y}`).join(' '),
      projectionLine: positionedProjection.map((p) => `${p.x},${p.y}`).join(' '),
      projectionArea:
        positionedProjection.length > 1
          ? `${positionedProjection[0].x},92 ${positionedProjection.map((p) => `${p.x},${p.y}`).join(' ')} ${positionedProjection[positionedProjection.length - 1].x},92`
          : '',
      positionedAll: [...positionedHistory, ...positionedProjection],
      firstDate: allPoints.length > 0 ? allPoints.reduce((min, p) => (p.timestamp < min.timestamp ? p : min)).date : null,
      lastDate: allPoints.length > 0 ? allPoints.reduce((max, p) => (p.timestamp > max.timestamp ? p : max)).date : null,
      todaySplitX: positionedProjection.length > 0 && positionedHistory.length > 0 ? positionedProjection[0].x : null,
    }
  }, [history, projection, referenceLines])

  const activePoint = activeIndex === null ? null : combined.positionedAll[activeIndex] ?? null

  function selectNearestPoint(pointerXPercent: number) {
    if (combined.positionedAll.length === 0) return
    let nearestIndex = 0
    let nearestDistance = Number.POSITIVE_INFINITY
    combined.positionedAll.forEach((point, index) => {
      const distance = Math.abs(point.x - pointerXPercent)
      if (distance < nearestDistance) {
        nearestIndex = index
        nearestDistance = distance
      }
    })
    setActiveIndex(nearestIndex)
  }

  function moveActivePoint(direction: number) {
    if (combined.positionedAll.length === 0) return
    setActiveIndex((current) => {
      const start = current ?? (direction > 0 ? -1 : combined.positionedAll.length)
      return (start + direction + combined.positionedAll.length) % combined.positionedAll.length
    })
  }

  return (
    <div className="mt-4">
      <div className="chart-surface flex overflow-hidden rounded-xl border border-border/70 bg-muted/20">
        <div className="relative h-72 w-13 shrink-0" aria-hidden="true">
          {combined.ticks.map((tick) => {
            const y = combined.toY(tick)
            return (
              <span
                key={tick}
                className="absolute right-2 -translate-y-1/2 text-[10px] tabular-nums text-muted-foreground"
                style={{ top: `${y}%` }}
              >
                {formatNumber(tick, 0)}
              </span>
            )
          })}
        </div>

        <div
          className="chart-plot relative h-72 min-w-0 flex-1 cursor-crosshair touch-pan-y focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-ring"
          role="group"
          tabIndex={combined.positionedAll.length > 0 ? 0 : -1}
          aria-label={t.forecast.chartAria}
          onPointerDown={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            selectNearestPoint(((event.clientX - bounds.left) / bounds.width) * 100)
          }}
          onPointerMove={(event) => {
            if (event.pointerType === 'touch') return
            const bounds = event.currentTarget.getBoundingClientRect()
            selectNearestPoint(((event.clientX - bounds.left) / bounds.width) * 100)
          }}
          onPointerLeave={(event) => {
            if (event.pointerType !== 'touch') setActiveIndex(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault()
              moveActivePoint(event.key === 'ArrowRight' ? 1 : -1)
            }
          }}
          onBlur={() => setActiveIndex(null)}
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="forecast-projected-area" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--accent-secondary)" stopOpacity="0.16" />
                <stop offset="100%" stopColor="var(--accent-secondary)" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {combined.ticks.map((tick) => {
              const y = combined.toY(tick)
              return (
                <line
                  key={tick}
                  x1="0"
                  x2="100"
                  y1={y}
                  y2={y}
                  stroke="var(--border)"
                  strokeOpacity="0.5"
                  strokeDasharray="1 1"
                  vectorEffect="non-scaling-stroke"
                />
              )
            })}

            {combined.todaySplitX !== null && (
              <line
                x1={combined.todaySplitX}
                x2={combined.todaySplitX}
                y1="8"
                y2="92"
                stroke="var(--muted-foreground)"
                strokeOpacity="0.35"
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {referenceLines.map((line) => {
              const y = combined.toY(line.value)
              return (
                <line
                  key={line.id}
                  x1="0"
                  x2="100"
                  y1={y}
                  y2={y}
                  stroke={line.stroke}
                  strokeOpacity="0.7"
                  strokeWidth="1.25"
                  strokeDasharray={line.dashArray ?? '5 4'}
                  vectorEffect="non-scaling-stroke"
                />
              )
            })}

            {combined.projectionArea && (
              <polygon points={combined.projectionArea} fill="url(#forecast-projected-area)" />
            )}

            {combined.positionedHistory.length > 1 && (
              <polyline
                points={combined.historyLine}
                fill="none"
                stroke="var(--accent)"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.2"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {combined.connectorLine && (
              <polyline
                points={combined.connectorLine}
                fill="none"
                stroke="var(--accent-secondary)"
                strokeOpacity="0.55"
                strokeWidth="1.5"
                strokeDasharray="3 4"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {combined.positionedProjection.length > 1 && (
              <polyline
                points={combined.projectionLine}
                fill="none"
                stroke="var(--accent-secondary)"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.2"
                strokeDasharray="5 4"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {activePoint && (
              <line
                x1={activePoint.x}
                x2={activePoint.x}
                y1="8"
                y2="92"
                stroke={activePoint.kind === 'history' ? 'var(--accent)' : 'var(--accent-secondary)'}
                strokeOpacity="0.6"
                strokeDasharray="2 2"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>

          {referenceLines.map((line) => {
            const y = combined.toY(line.value)
            if (y < 6 || y > 94) return null
            return (
              <span
                key={`label-${line.id}`}
                aria-hidden="true"
                className="pointer-events-none absolute left-2 -translate-y-full pb-0.5 text-[9px] font-semibold uppercase tracking-wide opacity-80"
                style={{ top: `${y}%`, color: line.stroke }}
              >
                {line.label}
              </span>
            )
          })}

          {combined.positionedHistory
            .filter((point) => point.isSpendEvent)
            .map((point) => (
              <span
                key={`spend-${point.date}`}
                aria-hidden="true"
                title={interpolate(t.forecast.pullDay, { count: formatNumber(point.spendDropWishes, 1) })}
                className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-card bg-rose-400"
                style={{ left: `${point.x}%`, top: `${point.y}%` }}
              />
            ))}

          {combined.positionedProjection
            .filter((point) => point.hasSpecialReset)
            .map((point) => (
              <span
                key={`reset-${point.date}`}
                aria-hidden="true"
                title={point.events.map(translateEvent).join(' · ')}
                className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-card bg-accent-secondary"
                style={{ left: `${point.x}%`, top: `${point.y}%` }}
              />
            ))}

          {activePoint && (
            <span
              aria-hidden="true"
              className="chart-point-marker absolute"
              style={{
                left: `${activePoint.x}%`,
                top: `${activePoint.y}%`,
                background: activePoint.kind === 'history' ? 'var(--accent)' : 'var(--accent-secondary)',
                boxShadow:
                  activePoint.kind === 'history'
                    ? '0 0 0 2px var(--accent), 0 0 0 6px color-mix(in srgb, var(--accent) 25%, transparent)'
                    : '0 0 0 2px var(--accent-secondary), 0 0 0 6px color-mix(in srgb, var(--accent-secondary) 25%, transparent)',
              }}
            />
          )}

          {activePoint && (
            <div
              role="status"
              className="pointer-events-none absolute right-3 top-3 z-10 max-w-[260px] rounded-lg border border-border bg-card/95 px-3 py-2 shadow-lg backdrop-blur-md"
            >
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-semibold text-muted-foreground tabular-nums">
                  {formatDate(activePoint.date, { dateStyle: 'medium' })}
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                    activePoint.kind === 'history'
                      ? 'bg-accent/15 text-accent'
                      : 'bg-accent-secondary/15 text-accent-secondary'
                  }`}
                >
                  {activePoint.kind === 'history' ? t.forecast.logged : t.forecast.projected}
                </span>
              </div>
              <p className="mt-1 text-xs font-bold text-foreground tabular-nums">
                {interpolate(t.dashboard.wishEquivalents, { count: formatNumber(activePoint.totalWishes) })}
              </p>
              {activePoint.isSpendEvent && (
                <p className="mt-0.5 text-[10px] font-medium text-rose-300 tabular-nums">
                  {interpolate(t.forecast.isolatedPullDrop, { count: formatNumber(activePoint.spendDropWishes, 1) })}
                </p>
              )}
              {activePoint.events.length > 0 && (
                <ul className="mt-1 space-y-0.5 border-t border-border/50 pt-1 text-[10px] font-medium text-accent-secondary">
                  {activePoint.events.map((eventLabel) => (
                    <li key={eventLabel}>{translateEvent(eventLabel)}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {combined.firstDate && combined.lastDate && (
        <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-muted-foreground tabular-nums">
          <span>{formatDate(combined.firstDate, { dateStyle: 'medium' })}</span>
          {combined.todaySplitX !== null && (
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground/80">
              {t.forecast.todaySplit}
            </span>
          )}
          <span>{formatDate(combined.lastDate, { dateStyle: 'medium' })}</span>
        </div>
      )}
    </div>
  )
})
