'use client'

import Link from 'next/link'
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  Archive,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Flag,
  HelpCircle,
  Plus,
  RotateCcw,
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
import {
  formatDayFirstDate,
  formatVersionDate,
  getEffectiveCurrentVersion,
  getTargetVersionTiming,
  getVersionLabel,
  getVersionSchedule,
  getVersionStatus,
  getVersionWindow,
  parseDayFirstDate,
  type TargetVersionTiming,
} from '@/lib/versions'
import {
  calculateAverageDailyPrimogemChange,
  calculateGachaProjection,
  calculateGoalProjection,
  calculateWeaponGuaranteedCost,
  getCapturingRadianceEstimateLabel,
  getCapturingRadiancePercentageLabel,
  summarizeBalanceChange,
} from '@/lib/calculations'
import { getWin50Percent, type UserProfileSettings } from '@/lib/user-profile'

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

type ForecastTab = 'combined' | 'character' | 'weapon'

type GrowthRange = '7d' | '14d' | '30d' | '90d' | '1y' | 'all'

type ChartPoint = {
  id: number
  date: string
  primogems: number
  directWishes: number
  totalWishes: number
}

const growthRanges: Array<{ value: GrowthRange; label: string; description: string }> = [
  { value: '7d', label: '7D', description: 'Last 7 days' },
  { value: '14d', label: '14D', description: 'Last 14 days' },
  { value: '30d', label: '30D', description: 'Last 30 days' },
  { value: '90d', label: '90D', description: 'Last 90 days' },
  { value: '1y', label: '1Y', description: 'Last year' },
  { value: 'all', label: 'All', description: 'All logged entries' },
]

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)
}

function formatPercent(probability: number, maximumFractionDigits = 1) {
  return new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits }).format(probability)
}

function getTodayFormatted() {
  return formatDayFirstDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()))
}

function getProbabilityTone(probability: number) {
  if (probability >= 0.8) {
    return {
      label: 'Strong odds',
      textClass: 'text-emerald-300',
      badgeClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
      panelClass: 'border-emerald-500/25 bg-emerald-500/[0.06]',
      barClass: 'bg-emerald-400',
    }
  }
  if (probability >= 0.5) {
    return {
      label: 'Moderate chance',
      textClass: 'text-amber-300',
      badgeClass: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
      panelClass: 'border-amber-500/25 bg-amber-500/[0.06]',
      barClass: 'bg-amber-400',
    }
  }
  return {
    label: 'Needs more wishes',
    textClass: 'text-rose-300',
    badgeClass: 'border-rose-500/35 bg-rose-500/12 text-rose-300',
    panelClass: 'border-rose-500/25 bg-rose-500/[0.06]',
    barClass: 'bg-rose-400',
  }
}

export default function Page() {
  const notifyDashboardReady = useContext(DashboardReadyContext)
  const [goals, setGoals] = useState<Goal[]>([])
  const [selectedGoalId, setSelectedGoalId] = useState<number | null>(null)
  const [logs, setLogs] = useState<Log[]>([])
  const [userProfile, setUserProfile] = useState<UserProfileSettings | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [hasLoadedProfile, setHasLoadedProfile] = useState(false)
  const [hasLoadedLogs, setHasLoadedLogs] = useState(false)
  const [error, setError] = useState('')
  const [forecastTab, setForecastTab] = useState<ForecastTab>('combined')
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
  const [logDate, setLogDate] = useState(getTodayFormatted)

  const profileSnapshotRef = useRef('')
  const goalsSnapshotRef = useRef('')
  const logsSnapshotRef = useRef('')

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
        .finally(() => {
          if (mounted && currentRequestId === requestId) setHasLoadedProfile((loaded) => (loaded ? loaded : true))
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
            setSelectedGoalId((currentId) => {
              if (currentId !== null && nextGoals.some((goal) => goal.id === currentId)) return currentId
              const firstActive = nextGoals.find((goal) => goal.status === 'active')
              return (firstActive ?? nextGoals[0])?.id ?? null
            })
          }
        })
        .catch(() => {
          if (mounted && currentRequestId === requestId) setError('Could not load your goals.')
        })
        .finally(() => {
          if (mounted && currentRequestId === requestId) setIsLoading((loading) => (loading ? false : loading))
        })
    }

    loadGoals()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadGoals)
    return () => {
      mounted = false
      window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadGoals)
    }
  }, [])

  const activeGoal = useMemo(
    () => goals.find((goal) => goal.id === selectedGoalId) ?? goals.find((goal) => goal.status === 'active') ?? goals[0] ?? null,
    [goals, selectedGoalId],
  )

  const primaryActiveGoal = useMemo(
    () => goals.find((goal) => goal.status === 'active') ?? null,
    [goals],
  )

  useEffect(() => {
    let active = true
    let requestId = 0
    function loadLogs() {
      const currentRequestId = ++requestId
      fetchJson<Log[]>('/api/logs')
        .then((nextLogs) => {
          if (!active || currentRequestId !== requestId) return
          const snapshot = JSON.stringify(nextLogs)
          if (snapshot !== logsSnapshotRef.current) {
            logsSnapshotRef.current = snapshot
            setLogs(nextLogs)
          }
          setHasLoadedLogs(true)
        })
        .catch(() => {
          if (!active || currentRequestId !== requestId) return
          setError('Could not load the logbook.')
          setHasLoadedLogs(true)
        })
    }

    loadLogs()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadLogs)
    return () => {
      active = false
      window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadLogs)
    }
  }, [])

  const hasLoadedInitialDashboardData = !isLoading && hasLoadedProfile && hasLoadedLogs

  useEffect(() => {
    if (hasLoadedInitialDashboardData) notifyDashboardReady()
  }, [hasLoadedInitialDashboardData, notifyDashboardReady])

  const hasCharacterTarget = (activeGoal?.targetCharacterCopies ?? 0) > 0
  const hasWeaponTarget = (activeGoal?.targetWeaponCopies ?? 0) > 0
  const hasBothTargets = hasCharacterTarget && hasWeaponTarget

  useEffect(() => {
    if (hasBothTargets) return
    if (hasCharacterTarget) {
      setForecastTab('character')
    } else if (hasWeaponTarget) {
      setForecastTab('weapon')
    } else {
      setForecastTab('combined')
    }
  }, [activeGoal?.id, hasBothTargets, hasCharacterTarget, hasWeaponTarget])

  const activeLogs = hasLoadedLogs ? logs : []

  const current = activeLogs[0] ?? {
    primos: 0,
    wishes: 0,
    pity: 0,
    guaranteed: false,
    capturingRadianceCounter: 1,
    weaponPity: 0,
    fatePoints: 0,
  }

  const available = Math.floor(current.primos / 160) + current.wishes
  const leftoverPrimos = current.primos % 160
  const wishesFromPrimos = Math.floor(current.primos / 160)

  const personalCharWin50 = useMemo(
    () => (userProfile ? getWin50Percent(userProfile.characterStats) : undefined),
    [userProfile],
  )
  const personalWeaponWin50 = useMemo(
    () => (userProfile ? getWin50Percent(userProfile.weaponStats) : undefined),
    [userProfile],
  )
  const usesPersonalCharacterStats = personalCharWin50 !== undefined
  const usesPersonalWeaponStats = personalWeaponWin50 !== undefined

  const targetCharacterCopies = activeGoal?.targetCharacterCopies ?? 0
  const targetWeaponCopies = activeGoal?.targetWeaponCopies ?? 0

  const characterProjection = useMemo(
    () =>
      calculateGachaProjection({
        primogems: current.primos,
        directWishes: current.wishes,
        characterPity: current.pity,
        characterGuaranteed: current.guaranteed,
        capturingRadianceCounter: current.capturingRadianceCounter,
        targetCharacterCopies,
        characterProfile: personalCharWin50 !== undefined ? { win50Percent: personalCharWin50 } : undefined,
      }),
    [current.primos, current.wishes, current.pity, current.guaranteed, current.capturingRadianceCounter, targetCharacterCopies, personalCharWin50],
  )

  const weaponProjection = useMemo(
    () =>
      calculateWeaponGuaranteedCost({
        availableWishes: available,
        weaponPity: current.weaponPity,
        fatePoints: current.fatePoints,
        targetCopies: targetWeaponCopies,
        weaponProfile: personalWeaponWin50 !== undefined ? { win50Percent: personalWeaponWin50 } : undefined,
      }),
    [available, current.weaponPity, current.fatePoints, targetWeaponCopies, personalWeaponWin50],
  )

  const goalProjection = useMemo(
    () =>
      calculateGoalProjection({
        availableWishes: available,
        character: {
          characterPity: current.pity,
          characterGuaranteed: current.guaranteed,
          capturingRadianceCounter: current.capturingRadianceCounter,
          targetCharacterCopies,
          characterProfile: personalCharWin50 !== undefined ? { win50Percent: personalCharWin50 } : undefined,
        },
        weapon: {
          weaponPity: current.weaponPity,
          fatePoints: current.fatePoints,
          targetCopies: targetWeaponCopies,
          weaponProfile: personalWeaponWin50 !== undefined ? { win50Percent: personalWeaponWin50 } : undefined,
        },
      }),
    [
      available,
      current.pity,
      current.guaranteed,
      current.capturingRadianceCounter,
      targetCharacterCopies,
      personalCharWin50,
      current.weaponPity,
      current.fatePoints,
      targetWeaponCopies,
      personalWeaponWin50,
    ],
  )

  const characterOnlyP80 = useMemo(() => {
    if (!hasCharacterTarget) return 0
    if (!hasWeaponTarget) return goalProjection.p80Wishes
    return calculateGoalProjection({
      availableWishes: available,
      character: {
        characterPity: current.pity,
        characterGuaranteed: current.guaranteed,
        capturingRadianceCounter: current.capturingRadianceCounter,
        targetCharacterCopies,
        characterProfile: personalCharWin50 !== undefined ? { win50Percent: personalCharWin50 } : undefined,
      },
      weapon: {
        weaponPity: 0,
        fatePoints: 0,
        targetCopies: 0,
      },
    }).p80Wishes
  }, [
    hasCharacterTarget,
    hasWeaponTarget,
    goalProjection.p80Wishes,
    available,
    current.pity,
    current.guaranteed,
    current.capturingRadianceCounter,
    targetCharacterCopies,
    personalCharWin50,
  ])

  const weaponOnlyP80 = useMemo(() => {
    if (!hasWeaponTarget) return 0
    if (!hasCharacterTarget) return goalProjection.p80Wishes
    return calculateGoalProjection({
      availableWishes: available,
      character: {
        targetCharacterCopies: 0,
      },
      weapon: {
        weaponPity: current.weaponPity,
        fatePoints: current.fatePoints,
        targetCopies: targetWeaponCopies,
        weaponProfile: personalWeaponWin50 !== undefined ? { win50Percent: personalWeaponWin50 } : undefined,
      },
    }).p80Wishes
  }, [
    hasWeaponTarget,
    hasCharacterTarget,
    goalProjection.p80Wishes,
    available,
    current.weaponPity,
    current.fatePoints,
    targetWeaponCopies,
    personalWeaponWin50,
  ])

  const progress = activeGoal && activeGoal.targetWishes > 0
    ? Math.min(100, Math.round((available / activeGoal.targetWishes) * 100))
    : 0

  const versionSchedule = useMemo(() => getVersionSchedule(), [])

  const chartPoints = useMemo<ChartPoint[]>(
    () =>
      [...activeLogs].reverse().map((log) => ({
        id: log.id,
        date: log.date,
        primogems: log.primos,
        directWishes: log.wishes,
        totalWishes: log.primos / 160 + log.wishes,
      })),
    [activeLogs],
  )

  const averageDailyPrimogemGain = useMemo(
    () =>
      calculateAverageDailyPrimogemChange(
        activeLogs.map((log) => ({
          date: log.date,
          primogems: log.primos,
          directWishes: log.wishes,
        })),
      ),
    [activeLogs],
  )

  const todayLabel = useMemo(() => getTodayFormatted(), [])

  const activateGoal = useCallback(async (goal: Goal) => {
    if (goal.status === 'active') {
      setSelectedGoalId(goal.id)
      return true
    }
    try {
      const response = await fetch(`/api/goals?id=${goal.id}`, { method: 'PATCH' })
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as { error?: string } | null
        setError(result?.error ?? 'Could not activate the goal.')
        return false
      }
      const activatedGoal = (await response.json()) as Goal
      setGoals((currentGoals) => {
        const nextGoals = currentGoals.map((item) =>
          item.id === activatedGoal.id
            ? activatedGoal
            : { ...item, status: item.status === 'active' ? ('archived' as const) : item.status },
        )
        goalsSnapshotRef.current = JSON.stringify(nextGoals)
        return nextGoals
      })
      setSelectedGoalId(activatedGoal.id)
      setError('')
      notifySidebarDataChanged()
      return true
    } catch {
      setError('Could not reach the server to activate the goal.')
      return false
    }
  }, [])

  function openLogForm() {
    setPrimos(String(current.primos))
    setWishes(String(current.wishes))
    setPity(String(current.pity))
    setGuaranteed(current.guaranteed)
    setCapturingRadianceCounter(String(current.capturingRadianceCounter))
    setWeaponPity(String(current.weaponPity))
    setFatePoints(String(current.fatePoints))
    setLogDate(getTodayFormatted())
    setLogFormError('')
    setShowLogForm(true)
  }

  async function addLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSavingLog) return
    setLogFormError('')
    const storedDate = parseDayFirstDate(logDate.trim())
    if (!storedDate) {
      setLogFormError('Enter a valid date in DD/MM/YYYY format.')
      return
    }
    const parsedPrimos = Number(primos)
    const parsedWishes = Number(wishes)
    const parsedPity = Number(pity)
    const parsedWeaponPity = Number(weaponPity)
    if (!Number.isInteger(parsedPrimos) || parsedPrimos < 0 || !Number.isInteger(parsedWishes) || parsedWishes < 0) {
      setLogFormError('Primogems and wishes must be whole numbers of 0 or higher.')
      return
    }
    if (!Number.isInteger(parsedPity) || parsedPity < 0 || parsedPity > 89) {
      setLogFormError('Character pity must be a whole number between 0 and 89.')
      return
    }
    if (!Number.isInteger(parsedWeaponPity) || parsedWeaponPity < 0 || parsedWeaponPity > 79) {
      setLogFormError('Weapon pity must be a whole number between 0 and 79.')
      return
    }
    setIsSavingLog(true)
    try {
      const response = await fetch('/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: storedDate,
          version: getVersionLabel(getEffectiveCurrentVersion()),
          primos: parsedPrimos,
          wishes: parsedWishes,
          pity: parsedPity,
          guaranteed,
          capturingRadianceCounter: Number(capturingRadianceCounter),
          weaponPity: parsedWeaponPity,
          fatePoints: Number(fatePoints),
        }),
      })
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as { error?: string } | null
        setLogFormError(result?.error ?? 'Could not save the log entry.')
        return
      }
      const log = (await response.json()) as Log
      setLogs((currentLogs) => {
        const nextLogs = sortLogsNewestFirst([log, ...currentLogs])
        logsSnapshotRef.current = JSON.stringify(nextLogs)
        return nextLogs
      })
      setHasLoadedLogs(true)
      setError('')
      notifySidebarDataChanged()
      setShowLogForm(false)
      setLogDate(getTodayFormatted())
    } catch {
      setLogFormError('Could not reach the server. Please try again.')
    } finally {
      setIsSavingLog(false)
    }
  }

  if (isLoading || !hasLoadedLogs) {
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
      <main className="flex min-h-screen items-center justify-center px-5 py-10 sm:px-8 lg:px-12">
        <div className="max-w-lg text-center">
          <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-accent/10 text-accent ring-1 ring-accent/20">
            <Sparkles className="size-7" />
          </div>
          <p className="eyebrow mt-6">Savings Hub</p>
          <h1 className="mt-2 font-display text-4xl font-bold tracking-tight">Start with your savings logbook.</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Your savings logbook is shared across goals. You can start recording balances now, then create goals to use them in forecasts.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={openLogForm}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition-transform hover:-translate-y-0.5 active:translate-y-0"
            >
              <Plus className="size-4" /> Log savings
            </button>
            <Link
              href="/goals"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-3 text-sm font-semibold text-foreground hover:bg-muted"
            >
              <Plus className="size-4" /> Create your first goal
            </Link>
          </div>
          {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        </div>
        {showLogForm && (
          <LogForm
            onSubmit={addLog}
            onClose={() => { if (!isSavingLog) setShowLogForm(false) }}
            isSaving={isSavingLog}
            error={logFormError}
            previousTotalWishes={activeLogs.length > 0 ? Math.floor(current.primos / 160) + current.wishes : null}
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

  const isViewingNonActiveGoal = activeGoal.status !== 'active'
  const effectiveForecastTab: ForecastTab = hasBothTargets
    ? forecastTab
    : hasCharacterTarget
      ? 'character'
      : hasWeaponTarget
        ? 'weapon'
        : 'combined'

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-[1280px] px-5 py-6 sm:px-8 lg:px-10 lg:py-9">
        {/* Top Bar & Goal Selector */}
        <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-muted/40 px-3 py-1 text-xs text-muted-foreground">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              <span>Dashboard</span>
              <span>·</span>
              <span>{todayLabel}</span>
            </div>
            <h1 className="mt-2.5 font-display text-3xl font-bold tracking-tight sm:text-4xl">
              {activeGoal.name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Your wish balance, banner odds, and savings trend at a glance.
            </p>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2.5 md:w-auto md:flex-nowrap">
            <GoalSelector
              goals={goals}
              selectedGoal={activeGoal}
              onSelect={(goal) => setSelectedGoalId(goal.id)}
            />
            <button
              type="button"
              onClick={openLogForm}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-md transition-transform hover:-translate-y-0.5 active:translate-y-0"
            >
              <Plus className="size-4" /> Log today
            </button>
          </div>
        </header>

        {/* Banner when viewing archived / completed goal */}
        {isViewingNonActiveGoal && (
          <div
            role="status"
            className="mt-4 flex flex-col gap-3 rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              {activeGoal.status === 'completed' ? (
                <CheckCircle2 className="mt-0.5 size-4.5 shrink-0 text-emerald-300" />
              ) : (
                <Archive className="mt-0.5 size-4.5 shrink-0 text-amber-300" />
              )}
              <div className="text-sm">
                <p className="font-semibold text-foreground">
                  Viewing {activeGoal.status === 'completed' ? 'a completed' : 'an archived'} goal
                </p>
                <p className="text-xs text-muted-foreground">
                  Saving a new entry updates the shared logbook and does not change this goal's status.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {primaryActiveGoal && (
                <button
                  type="button"
                  onClick={() => setSelectedGoalId(primaryActiveGoal.id)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <Flag className="size-3.5 text-accent" /> Back to active
                </button>
              )}
              <button
                type="button"
                onClick={() => void activateGoal(activeGoal)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
              >
                <RotateCcw className="size-3.5" /> Reactivate goal
              </button>
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} className="shrink-0 text-xs font-semibold hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {/* ============================================================
            LEVEL 1: WHAT I HAVE TODAY
        ============================================================ */}
        <section aria-labelledby="tier-today-heading" className="mt-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="tier-today-heading" className="eyebrow">1 · What I Have Today</h2>
            {activeLogs[0] && (
              <span className="text-xs text-muted-foreground">
                Last logged {formatDayFirstDate(activeLogs[0].date)}
              </span>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr_1fr_0.95fr]">
            {/* Hero Balance Card */}
            <div className="panel flex flex-col justify-between border-accent/25 bg-gradient-to-br from-accent/[0.08] via-card/90 to-card p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Available Wishes</p>
                <span className="metric-icon metric-orange rounded-lg">
                  <WalletCards className="size-4" />
                </span>
              </div>
              <div className="mt-3 font-display text-4xl font-bold tracking-tight sm:text-[2.6rem]">
                <WishAmount value={available} iconClassName="size-7" gapClassName="gap-2" />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border/50 pt-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  <PrimogemAmount value={current.primos} className="text-xs font-semibold" iconClassName="size-3.5" gapClassName="gap-1" />
                  <span className="font-normal text-muted-foreground">({wishesFromPrimos} wishes)</span>
                </span>
                <span>+</span>
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  <WishAmount value={current.wishes} className="text-xs font-semibold" iconClassName="size-3.5" gapClassName="gap-1" />
                  <span className="font-normal text-muted-foreground">direct</span>
                </span>
                {leftoverPrimos > 0 && (
                  <span className="text-[11px] text-muted-foreground/80">
                    · {leftoverPrimos} leftover primogems kept
                  </span>
                )}
              </div>
            </div>

            {/* Character Pity Card */}
            <div className="panel flex flex-col justify-between border-border/80 bg-card/70 p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Character Pity</p>
                <span className="metric-icon metric-purple rounded-lg">
                  <Zap className="size-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="font-display text-3xl font-bold tracking-tight tabular-nums">{current.pity}</span>
                <span className="text-xs font-medium text-muted-foreground">/ 90 hard pity</span>
              </div>
              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-muted/70">
                <div
                  className="h-full rounded-full bg-accent transition-[width]"
                  style={{ width: `${Math.min(100, (current.pity / 90) * 100)}%` }}
                />
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {current.guaranteed ? (
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                    Guaranteed next 5★
                  </span>
                ) : (
                  <>
                    <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-semibold text-foreground">
                      50/50 active
                    </span>
                    <span
                      title="Capturing Radiance loss counter (0–3). Reaching 3 guarantees your next 50/50."
                      className="rounded-full border border-accent-secondary/25 bg-accent-secondary/10 px-2 py-0.5 text-[11px] font-medium text-accent-secondary"
                    >
                      Radiance {current.capturingRadianceCounter}/3
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Weapon Pity Card */}
            <div className="panel flex flex-col justify-between border-border/80 bg-card/70 p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Weapon Pity</p>
                <span className="metric-icon metric-blue rounded-lg">
                  <Sword className="size-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="font-display text-3xl font-bold tracking-tight tabular-nums">{current.weaponPity}</span>
                <span className="text-xs font-medium text-muted-foreground">/ 80 hard pity</span>
              </div>
              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-muted/70">
                <div
                  className="h-full rounded-full bg-accent-secondary transition-[width]"
                  style={{ width: `${Math.min(100, (current.weaponPity / 80) * 100)}%` }}
                />
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {current.fatePoints > 0 ? (
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                    1/1 Fate Point · Guaranteed
                  </span>
                ) : (
                  <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    0/1 Fate Points
                  </span>
                )}
              </div>
            </div>

            {/* Daily Pace Card */}
            <div className="panel flex flex-col justify-between border-border/80 bg-card/70 p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Daily Pace</p>
                <span className="metric-icon metric-green rounded-lg">
                  <TrendingUp className="size-4" />
                </span>
              </div>
              <div className="mt-3 font-display text-3xl font-bold tracking-tight">
                {averageDailyPrimogemGain === null ? (
                  <span className="text-muted-foreground">—</span>
                ) : (
                  <span className={averageDailyPrimogemGain < 0 ? 'text-rose-300' : ''}>
                    {averageDailyPrimogemGain > 0 ? '+' : averageDailyPrimogemGain < 0 ? '-' : ''}
                    <PrimogemAmount value={formatNumber(Math.abs(averageDailyPrimogemGain))} iconClassName="size-5" gapClassName="gap-1.5" />
                  </span>
                )}
              </div>
              <p className="mt-3 border-t border-border/50 pt-3 text-xs leading-relaxed text-muted-foreground">
                {averageDailyPrimogemGain === null
                  ? 'Log at least 3 different days to calculate your pace.'
                  : averageDailyPrimogemGain > 0
                    ? `About +${formatNumber((averageDailyPrimogemGain * 7) / 160)} wishes/week on average.`
                    : averageDailyPrimogemGain < 0
                      ? 'Spending faster than saving recently.'
                      : 'Balance has stayed flat on average.'}
              </p>
            </div>
          </div>
        </section>

        {/* ============================================================
            LEVEL 2: WILL I REACH MY GOAL? (GOAL FORECAST)
        ============================================================ */}
        <section aria-labelledby="tier-forecast-heading" className="mt-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="tier-forecast-heading" className="eyebrow">2 · Will I Reach My Goal? (Goal Forecast)</h2>
            {hasBothTargets && (
              <div
                role="tablist"
                aria-label="Forecast breakdown view"
                className="inline-flex rounded-xl border border-border/80 bg-muted/40 p-1"
              >
                <ForecastTabButton
                  active={effectiveForecastTab === 'combined'}
                  onClick={() => setForecastTab('combined')}
                  icon={ShieldCheck}
                  label="Combined"
                />
                <ForecastTabButton
                  active={effectiveForecastTab === 'character'}
                  onClick={() => setForecastTab('character')}
                  icon={UsersRound}
                  label="Character"
                />
                <ForecastTabButton
                  active={effectiveForecastTab === 'weapon'}
                  onClick={() => setForecastTab('weapon')}
                  icon={Sword}
                  label="Weapon"
                />
              </div>
            )}
          </div>

          <div className="panel overflow-hidden border-border/80 bg-card/70 p-5 sm:p-6">
            {/* Progress & Countdown Strip */}
            <div className="grid gap-5 border-b border-border/60 pb-5 lg:grid-cols-[1.5fr_1fr] lg:items-center">
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-2xl font-bold tabular-nums">{available}</span>
                    <span className="text-sm text-muted-foreground">/ {activeGoal.targetWishes} target wishes</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded-full bg-accent/12 px-2.5 py-0.5 font-semibold text-accent">
                      {progress}% saved
                    </span>
                    <span className="text-muted-foreground">
                      {available >= activeGoal.targetWishes
                        ? 'Wish goal reached!'
                        : `${formatNumber(activeGoal.targetWishes - available)} wishes to go`}
                    </span>
                  </div>
                </div>
                <div className="mt-3 h-3 overflow-hidden rounded-full bg-muted/70 p-0.5 ring-1 ring-border/40">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-accent via-accent-mid to-accent-secondary transition-all duration-500"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>

              <div className="lg:border-l lg:border-border/60 lg:pl-5">
                {activeGoal.targetVersion ? (
                  <TargetVersionCountdown targetVersion={activeGoal.targetVersion} />
                ) : (
                  <div className="flex items-center gap-3 text-sm text-muted-foreground">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-muted/40">
                      <CalendarDays className="size-4" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Target version</p>
                      <p className="mt-0.5 text-xs">
                        No target version set. <Link href="/goals" className="font-semibold text-accent hover:underline">Add one in Goals</Link>.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Forecast Body */}
            <ForecastDetails
              tab={effectiveForecastTab}
              hasCharacterTarget={hasCharacterTarget}
              hasWeaponTarget={hasWeaponTarget}
              availableWishes={available}
              goalProjection={goalProjection}
              characterProjection={characterProjection}
              weaponProjection={weaponProjection}
              characterOnlyP80={characterOnlyP80}
              weaponOnlyP80={weaponOnlyP80}
              targetWeaponCopies={targetWeaponCopies}
              characterNames={activeGoal.characters?.map((c) => c.name) ?? []}
              weaponName={activeGoal.targetWeaponName}
              capturingRadianceCounter={current.capturingRadianceCounter}
              characterGuaranteed={current.guaranteed}
              weaponPity={current.weaponPity}
              fatePoints={current.fatePoints}
              usesPersonalCharacterStats={usesPersonalCharacterStats}
              usesPersonalWeaponStats={usesPersonalWeaponStats}
            />
          </div>
        </section>

        {/* ============================================================
            LEVEL 3: PROGRESS & HISTORY
        ============================================================ */}
        <section aria-labelledby="tier-history-heading" className="mt-8">
          <h2 id="tier-history-heading" className="eyebrow mb-3">3 · Progress & History</h2>

          <div className="grid gap-4 xl:grid-cols-[1.65fr_1fr]">
            <section className="panel border-border/80 bg-card/70 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold">Accumulation Trend</h3>
                  <p className="text-xs text-muted-foreground">Total wish equivalents saved over time.</p>
                </div>
              </div>
              {activeLogs.length > 1 ? (
                <GrowthChart allPoints={chartPoints} />
              ) : (
                <EmptyPanel text="Log at least two entries to unlock your wish growth chart over time." />
              )}
            </section>

            <section className="panel flex flex-col border-border/80 bg-card/70 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold">Recent Logbook</h3>
                  <p className="text-xs text-muted-foreground">Latest shared savings updates.</p>
                </div>
                <Link href="/logs" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-accent hover:underline">
                  View all <ChevronRight className="size-3.5" />
                </Link>
              </div>

              {activeLogs.length > 0 ? (
                <div className="mt-4 flex flex-col divide-y divide-border/50">
                  {activeLogs.slice(0, 4).map((log, index) => {
                    const previousLog = activeLogs[index + 1] ?? null
                    const change = summarizeBalanceChange(log, previousLog)
                    const changeLabel =
                      change.kind === 'gain'
                        ? 'Gained:\u00a0'
                        : change.kind === 'spend'
                          ? 'Spent:\u00a0'
                          : change.kind === 'mixed'
                            ? 'Changed:\u00a0'
                            : 'No change'
                    const changeColor =
                      change.kind === 'gain'
                        ? 'text-emerald-300'
                        : change.kind === 'spend'
                          ? 'text-rose-300'
                          : 'text-muted-foreground'

                    return (
                      <div key={log.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted/60 text-muted-foreground ring-1 ring-border/50">
                            <CalendarDays className="size-3.5" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{formatDayFirstDate(log.date)}</p>
                            <p className="truncate text-[11px] text-muted-foreground">{log.version}</p>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="flex items-center justify-end gap-1 text-xs font-semibold text-foreground">
                            {log.primos > 0 && (
                              <PrimogemAmount value={log.primos} className="text-xs font-semibold" iconClassName="size-3" gapClassName="gap-1" />
                            )}
                            {log.primos > 0 && log.wishes > 0 && <span className="text-muted-foreground">+</span>}
                            {log.wishes > 0 && (
                              <WishAmount value={log.wishes} className="text-xs font-semibold" iconClassName="size-3" gapClassName="gap-1" />
                            )}
                          </div>
                          <p className="mt-1.5 flex flex-wrap items-center justify-end gap-x-2.5 gap-y-1.5 text-[10px] font-medium">
                            <span className={changeColor}>{changeLabel}</span>
                            {change.deltaWishes !== 0 && (
                              <WishAmount
                                value={`${change.kind === 'mixed' && change.deltaWishes > 0 ? '+' : change.kind === 'spend' || change.deltaWishes < 0 ? '-' : ''}${formatNumber(Math.abs(change.deltaWishes))}`}
                                className="text-[10px] font-medium text-muted-foreground"
                                iconClassName="size-3"
                                gapClassName="gap-1"
                              />
                            )}
                            {change.deltaPrimogems !== 0 && change.deltaWishes !== 0 && <span className="px-1 text-muted-foreground">·</span>}
                            {change.deltaPrimogems !== 0 && (
                              <PrimogemAmount
                                value={`${change.kind === 'mixed' && change.deltaPrimogems > 0 ? '+' : change.kind === 'spend' || change.deltaPrimogems < 0 ? '-' : ''}${formatNumber(Math.abs(change.deltaPrimogems))}`}
                                className="text-[10px] font-medium text-muted-foreground"
                                iconClassName="size-3 relative -top-px"
                                gapClassName="gap-1"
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
            </section>
          </div>
        </section>

        {/* Secondary Collapsible Block: Banner Windows */}
        <BannerWindowsCollapsible versionSchedule={versionSchedule} />
      </div>

      {showLogForm && (
        <LogForm
          onSubmit={addLog}
          onClose={() => { if (!isSavingLog) setShowLogForm(false) }}
          isSaving={isSavingLog}
          error={logFormError}
          previousTotalWishes={activeLogs.length > 0 ? Math.floor(current.primos / 160) + current.wishes : null}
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

function GoalSelector({
  goals,
  selectedGoal,
  onSelect,
}: {
  goals: Goal[]
  selectedGoal: Goal
  onSelect: (goal: Goal) => void
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handleOutsideClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const activeGoals = goals.filter((goal) => goal.status === 'active')
  const archivedGoals = goals.filter((goal) => goal.status === 'archived')
  const completedGoals = goals.filter((goal) => goal.status === 'completed')

  const statusMeta = (status: Goal['status']) =>
    status === 'active'
      ? { label: 'Active', dotClass: 'bg-emerald-400', badgeClass: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300' }
      : status === 'completed'
        ? { label: 'Completed', dotClass: 'bg-accent-secondary', badgeClass: 'border-accent-secondary/30 bg-accent-secondary/12 text-accent-secondary' }
        : { label: 'Archived', dotClass: 'bg-amber-300', badgeClass: 'border-amber-500/30 bg-amber-500/12 text-amber-300' }

  const currentMeta = statusMeta(selectedGoal.status)

  return (
    <div ref={containerRef} className="relative min-w-0 flex-1 sm:flex-none">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Selected goal: ${selectedGoal.name} (${currentMeta.label})`}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex h-10 w-full items-center justify-between gap-2.5 rounded-xl border px-3 text-sm font-semibold shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-w-[220px] sm:max-w-[300px] ${
          selectedGoal.status === 'active'
            ? 'border-border/80 bg-card hover:border-accent/45'
            : selectedGoal.status === 'completed'
              ? 'border-accent-secondary/40 bg-accent-secondary/[0.08] hover:border-accent-secondary/60'
              : 'border-amber-500/40 bg-amber-500/[0.08] hover:border-amber-500/60'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className={`size-2 shrink-0 rounded-full ${currentMeta.dotClass}`} />
          <span className="truncate">{selectedGoal.name}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${currentMeta.badgeClass}`}>
            {currentMeta.label}
          </span>
          <ChevronDown className={`size-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Choose a goal"
          className="absolute right-0 z-30 mt-2 w-[300px] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-xl border border-border bg-popover p-1.5 shadow-2xl"
        >
          {activeGoals.length > 0 && (
            <GoalOptionGroup title="Active goal" goals={activeGoals} selectedId={selectedGoal.id} onSelect={(goal) => { onSelect(goal); setOpen(false) }} statusMeta={statusMeta} />
          )}
          {archivedGoals.length > 0 && (
            <GoalOptionGroup title="Archived goals" goals={archivedGoals} selectedId={selectedGoal.id} onSelect={(goal) => { onSelect(goal); setOpen(false) }} statusMeta={statusMeta} />
          )}
          {completedGoals.length > 0 && (
            <GoalOptionGroup title="Completed goals" goals={completedGoals} selectedId={selectedGoal.id} onSelect={(goal) => { onSelect(goal); setOpen(false) }} statusMeta={statusMeta} />
          )}
          <div className="mt-1 border-t border-border/60 pt-1">
            <Link
              href="/goals"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold text-accent transition-colors hover:bg-muted/60"
            >
              <span>Manage all goals</span>
              <ChevronRight className="size-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}

function GoalOptionGroup({
  title,
  goals,
  selectedId,
  onSelect,
  statusMeta,
}: {
  title: string
  goals: Goal[]
  selectedId: number
  onSelect: (goal: Goal) => void
  statusMeta: (status: Goal['status']) => { label: string; dotClass: string; badgeClass: string }
}) {
  return (
    <div className="py-1">
      <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</p>
      {goals.map((goal) => {
        const isSelected = goal.id === selectedId
        const meta = statusMeta(goal.status)
        return (
          <button
            key={goal.id}
            type="button"
            role="option"
            aria-selected={isSelected}
            onClick={() => onSelect(goal)}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
              isSelected ? 'bg-accent/15 text-foreground font-semibold' : 'text-foreground/85 hover:bg-muted/60'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className={`size-2 shrink-0 rounded-full ${meta.dotClass}`} />
              <span className="truncate">{goal.name}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="text-[11px] font-normal text-muted-foreground">{goal.targetWishes}w</span>
              {isSelected && <Check className="size-3.5 text-accent" />}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function ForecastTabButton({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean
  onClick: () => void
  icon: typeof ShieldCheck
  label: string
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
        active
          ? 'bg-accent text-accent-foreground shadow-sm'
          : 'text-muted-foreground hover:text-foreground'
      }`}
    >
      <Icon className="size-3.5" />
      <span>{label}</span>
    </button>
  )
}

function ForecastDetails({
  tab,
  hasCharacterTarget,
  hasWeaponTarget,
  availableWishes,
  goalProjection,
  characterProjection,
  weaponProjection,
  characterOnlyP80,
  weaponOnlyP80,
  targetWeaponCopies,
  characterNames,
  weaponName,
  capturingRadianceCounter,
  characterGuaranteed,
  weaponPity,
  fatePoints,
  usesPersonalCharacterStats,
  usesPersonalWeaponStats,
}: {
  tab: ForecastTab
  hasCharacterTarget: boolean
  hasWeaponTarget: boolean
  availableWishes: number
  goalProjection: ReturnType<typeof calculateGoalProjection>
  characterProjection: ReturnType<typeof calculateGachaProjection>
  weaponProjection: ReturnType<typeof calculateWeaponGuaranteedCost>
  characterOnlyP80: number
  weaponOnlyP80: number
  targetWeaponCopies: number
  characterNames: string[]
  weaponName: string | null
  capturingRadianceCounter: number
  characterGuaranteed: boolean
  weaponPity: number
  fatePoints: number
  usesPersonalCharacterStats: boolean
  usesPersonalWeaponStats: boolean
}) {
  if (!hasCharacterTarget && !hasWeaponTarget) {
    return (
      <div className="mt-5 flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-border bg-muted/15 p-5 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm font-semibold">Manual wish goal only</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Add character or weapon targets to unlock exact pull odds, recommended budgets, and worst-case guarantees.
          </p>
        </div>
        <Link href="/goals" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-semibold text-accent hover:bg-muted">
          Configure targets <ChevronRight className="size-3.5" />
        </Link>
      </div>
    )
  }

  let probability = goalProjection.targetProbability
  let expected = goalProjection.expectedWishes
  let recommended = goalProjection.p80Wishes
  let maxPossible = goalProjection.worstCaseWishes
  let subtitle = [
    characterNames.length > 0 ? characterNames.join(', ') : `${characterProjection.targetCharacterCopies} character ${characterProjection.targetCharacterCopies === 1 ? 'copy' : 'copies'}`,
    weaponName || `${targetWeaponCopies} weapon ${targetWeaponCopies === 1 ? 'copy' : 'copies'}`,
  ].join(' + ')
  let badgeIcon = ShieldCheck
  let guaranteedCopies: number | null = null
  let extraMeta = 'Shared wish budget across all targets.'

  if (tab === 'character') {
    probability = characterProjection.characterTargetProbability
    expected = characterProjection.expectedCharacterWishes
    recommended = characterOnlyP80
    maxPossible = characterProjection.characterWorstCaseWishes
    subtitle = characterNames.join(', ') || `${characterProjection.targetCharacterCopies} character ${characterProjection.targetCharacterCopies === 1 ? 'copy' : 'copies'}`
    badgeIcon = UsersRound
    guaranteedCopies = characterProjection.guaranteedCharacterCopies
    extraMeta = characterGuaranteed
      ? `Next 5★ is guaranteed · Radiance ${capturingRadianceCounter}/3 held for future 50/50.`
      : `50/50 active · Radiance ${capturingRadianceCounter}/3 (${getCapturingRadianceEstimateLabel(capturingRadianceCounter)}).`
  } else if (tab === 'weapon') {
    probability = weaponProjection.targetProbability
    expected = weaponProjection.expectedWishes
    recommended = weaponOnlyP80
    maxPossible = weaponProjection.worstCaseWishes
    subtitle = weaponName || `${targetWeaponCopies} weapon ${targetWeaponCopies === 1 ? 'copy' : 'copies'}`
    badgeIcon = Sword
    guaranteedCopies = weaponProjection.guaranteedCopies
    extraMeta = `Weapon pity ${weaponPity}/80 · ${fatePoints > 0 ? '1/1 Fate Point (guaranteed)' : '0/1 Fate Points'}.`
  }

  const tone = getProbabilityTone(probability)
  const BadgeIcon = badgeIcon
  const missingRecommended = Math.max(0, Math.ceil(recommended) - availableWishes)
  const missingMax = Math.max(0, Math.ceil(maxPossible) - availableWishes)

  const rateNote =
    tab === 'character'
      ? usesPersonalCharacterStats
        ? 'Using your personal 50/50 win rate from Settings.'
        : 'Using standard 50% banner rate (+ Capturing Radiance).'
      : tab === 'weapon'
        ? usesPersonalWeaponStats
          ? 'Using your personal target weapon rate from Settings.'
          : 'Using standard 37.5% target weapon rate.'
        : usesPersonalCharacterStats || usesPersonalWeaponStats
          ? 'Using your custom success rates from Settings where configured.'
          : 'Using standard HoYoverse banner rates (soft pity fixed).'

  return (
    <div className="mt-5 grid gap-4 lg:grid-cols-[0.95fr_1.55fr] lg:items-stretch">
      {/* Probability Highlight Card */}
      <div className={`flex flex-col justify-between rounded-xl border p-5 ${tone.panelClass}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <BadgeIcon className="size-3.5 text-accent" />
              <span className="truncate">{tab === 'combined' ? 'Combined Odds' : tab === 'character' ? 'Character Odds' : 'Weapon Odds'}</span>
            </p>
            <p title={subtitle} className="mt-1 truncate text-sm font-semibold text-foreground">{subtitle}</p>
          </div>
          <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${tone.badgeClass}`}>
            {tone.label}
          </span>
        </div>

        <div className="my-4 flex items-baseline gap-3">
          <span className={`font-display text-5xl font-bold tracking-tight tabular-nums ${tone.textClass}`}>
            {formatPercent(probability)}
          </span>
          <span className="text-xs leading-snug text-muted-foreground">
            chance with your current {formatNumber(availableWishes)} wishes
          </span>
        </div>

        <div className="h-2 overflow-hidden rounded-full bg-background/60">
          <div
            className={`h-full rounded-full transition-all duration-500 ${tone.barClass}`}
            style={{ width: `${Math.min(100, Math.max(2, probability * 100))}%` }}
          />
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">{extraMeta}</p>
      </div>

      {/* Cost Breakdown: Expected / Recommended (P80) / Max Possible */}
      <div className="flex flex-col justify-between gap-3">
        <div className="grid flex-1 gap-3 sm:grid-cols-3">
          <ForecastTierCard
            label="Expected"
            sublabel="Average cost"
            tooltip="Average number of wishes needed across all possible outcomes (~50% chance)."
            value={Math.round(expected)}
            available={availableWishes}
            highlight={false}
          />
          <ForecastTierCard
            label="Recommended (P80)"
            sublabel="80% chance to win"
            tooltip="Safe planning target: 80% of outcomes finish at or below this number of wishes."
            value={Math.ceil(recommended)}
            available={availableWishes}
            missing={missingRecommended}
            highlight
          />
          <ForecastTierCard
            label="Max Possible"
            sublabel="Hard pity worst case"
            tooltip="Absolute maximum wishes if every 5★ hits hard pity and every 50/50 or weapon roll misses."
            value={Math.ceil(maxPossible)}
            available={availableWishes}
            missing={missingMax}
            highlight={false}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-muted/25 px-3.5 py-2 text-[11px] text-muted-foreground">
          <span>{rateNote}</span>
          {guaranteedCopies !== null && (
            <span className="font-semibold text-foreground">
              {guaranteedCopies} {guaranteedCopies === 1 ? 'copy' : 'copies'} guaranteed now
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function ForecastTierCard({
  label,
  sublabel,
  tooltip,
  value,
  available,
  missing,
  highlight,
}: {
  label: string
  sublabel: string
  tooltip: string
  value: number
  available: number
  missing?: number
  highlight: boolean
}) {
  const covered = available >= value
  const actualMissing = missing ?? Math.max(0, value - available)

  return (
    <div
      className={`flex flex-col justify-between rounded-xl border p-4 ${
        highlight
          ? 'border-accent/40 bg-accent/[0.07]'
          : 'border-border/70 bg-muted/25'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-1.5">
          <p className={`text-[11px] font-semibold uppercase tracking-wider ${highlight ? 'text-accent' : 'text-muted-foreground'}`}>
            {label}
          </p>
          <span title={tooltip} className="shrink-0 text-muted-foreground/70 hover:text-foreground">
            <HelpCircle className="size-3.5" />
          </span>
        </div>
        <p className="mt-0.5 text-[11px] text-muted-foreground">{sublabel}</p>
      </div>

      <div className="my-3 font-display text-2xl font-bold tracking-tight tabular-nums">
        <WishAmount value={value} iconClassName="size-4.5" gapClassName="gap-1.5" />
      </div>

      <p className={`text-[11px] font-medium ${covered ? 'text-emerald-300' : 'text-muted-foreground'}`}>
        {covered ? 'Covered by current savings' : `Need ${formatNumber(actualMissing)} more`}
      </p>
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
      ? `${timing.daysRemaining} day${timing.daysRemaining === 1 ? '' : 's'} left`
      : timing.status === 'current'
        ? 'Live now'
        : 'Ended'
  const detail =
    timing?.status === 'upcoming'
      ? `Starts ${formatVersionDate(timing.startsOn)}`
      : timing?.status === 'current'
        ? 'Target version is currently underway'
        : timing?.status === 'past'
          ? 'Pick a future version in Goals'
          : 'No release date for this version'

  return (
    <div className="flex items-center justify-between gap-3" aria-label={`Countdown to target version ${targetVersion}`}>
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-accent-secondary/25 bg-accent-secondary/10 text-accent-secondary">
          <CalendarDays className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Target version</p>
          <p className="truncate text-sm font-semibold text-foreground">Version {targetVersion}</p>
          <p className="truncate text-[11px] text-muted-foreground">{detail}</p>
        </div>
      </div>
      <p className="shrink-0 text-right font-display text-lg font-bold text-accent sm:text-xl">{countdownLabel}</p>
    </div>
  )
}

function BannerWindowsCollapsible({ versionSchedule }: { versionSchedule: ReturnType<typeof getVersionSchedule> }) {
  const currentVersion = versionSchedule.find((v) => v && getVersionStatus(v) === 'current')
  const upcomingVersion = versionSchedule.find((v) => v && getVersionStatus(v) === 'upcoming')

  return (
    <details className="panel group mt-6 border-border/70 bg-card/45">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 select-none hover:bg-muted/20">
        <div className="flex min-w-0 items-center gap-3">
          <CalendarDays className="size-4 shrink-0 text-muted-foreground group-open:text-accent" />
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
            <span className="text-sm font-semibold">Banner Windows</span>
            <span className="text-xs text-muted-foreground">
              {currentVersion ? `Now: ${getVersionLabel(currentVersion)}` : 'Version schedule'}
              {upcomingVersion ? ` · Next: ${getVersionLabel(upcomingVersion)}` : ''}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="hidden sm:inline group-open:hidden">Show dates</span>
          <span className="hidden sm:group-open:inline">Hide dates</span>
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
        </div>
      </summary>

      <div className="border-t border-border/60 px-5 pt-4 pb-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {versionSchedule.map((version, index) => {
            const slotLabel = index === 0 ? 'Previous' : index === 1 ? 'Current' : 'Upcoming'
            if (!version) {
              return (
                <div key={`empty-${index}`} className="rounded-xl border border-dashed border-border/70 bg-muted/10 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{slotLabel}</p>
                  <p className="mt-1.5 text-xs text-muted-foreground">Not configured</p>
                </div>
              )
            }
            const status = getVersionStatus(version)
            return (
              <div
                key={version.id}
                className={`rounded-xl border p-3.5 ${
                  status === 'current'
                    ? 'border-accent/50 bg-accent/10'
                    : status === 'upcoming'
                      ? 'border-accent-secondary/30 bg-accent-secondary/[0.06]'
                      : 'border-border/60 bg-background/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold">{getVersionLabel(version)}</p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      status === 'current'
                        ? 'bg-accent text-accent-foreground'
                        : status === 'upcoming'
                          ? 'border border-accent-secondary/25 bg-accent-secondary/10 text-accent-secondary'
                          : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {status === 'current' ? 'Current' : status === 'upcoming' ? 'Next' : 'Past'}
                  </span>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{getVersionWindow(version)}</p>
              </div>
            )
          })}
        </div>
        <div className="mt-3 flex justify-end">
          <Link href="/versions" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
            Open full version calendar <ChevronRight className="size-3.5" />
          </Link>
        </div>
      </div>
    </details>
  )
}

const GrowthChart = memo(function GrowthChart({ allPoints }: { allPoints: ChartPoint[] }) {
  const [range, setRange] = useState<GrowthRange>('30d')
  const [activePointIndex, setActivePointIndex] = useState<number | null>(null)
  const selectedRangeOption = growthRanges.find((item) => item.value === range) ?? growthRanges[2]
  const rangeDays = range === '7d' ? 7 : range === '14d' ? 14 : range === '30d' ? 30 : range === '90d' ? 90 : range === '1y' ? 365 : null
  const latestTimestamp = allPoints.length > 0 ? Date.parse(`${allPoints[allPoints.length - 1].date}T00:00:00Z`) : 0

  const points = useMemo(
    () =>
      rangeDays === null
        ? allPoints
        : allPoints.filter((point) => Date.parse(`${point.date}T00:00:00Z`) >= latestTimestamp - (rangeDays - 1) * 86_400_000),
    [allPoints, latestTimestamp, rangeDays],
  )

  const { positionedPoints, ticks, domainMin, domainMax, line, area, change } = useMemo(() => {
    const minimum = points.length > 0 ? Math.min(...points.map((point) => point.totalWishes)) : 0
    const maximum = points.length > 0 ? Math.max(...points.map((point) => point.totalWishes)) : 0
    const step = getNiceChartStep((maximum - minimum || Math.max(Math.abs(maximum) * 0.2, 1)) / 4)
    const padding = Math.max((maximum - minimum) * 0.08, step / 2)
    const nextDomainMin = Math.max(0, Math.floor((minimum - padding) / step) * step)
    const nextDomainMax = Math.max(nextDomainMin + step, Math.ceil((maximum + padding) / step) * step)
    const nextTicks = Array.from(
      { length: Math.max(1, Math.round((nextDomainMax - nextDomainMin) / step) + 1) },
      (_, index) => nextDomainMin + index * step,
    )
    const firstTimestamp = points.length > 0 ? Date.parse(`${points[0].date}T00:00:00Z`) : 0
    const lastTimestamp = points.length > 0 ? Date.parse(`${points[points.length - 1].date}T00:00:00Z`) : 0
    const nextPositionedPoints = points.map((point) => {
      const timestamp = Date.parse(`${point.date}T00:00:00Z`)
      return {
        ...point,
        x: firstTimestamp === lastTimestamp ? 50 : ((timestamp - firstTimestamp) / (lastTimestamp - firstTimestamp)) * 100,
        y: 92 - ((point.totalWishes - nextDomainMin) / (nextDomainMax - nextDomainMin)) * 84,
      }
    })
    const nextLine = nextPositionedPoints.map((point) => `${point.x},${point.y}`).join(' ')
    const nextArea = `0,92 ${nextLine} 100,92`
    const nextChange = points.length > 1 ? points[points.length - 1].totalWishes - points[0].totalWishes : 0

    return {
      positionedPoints: nextPositionedPoints,
      ticks: nextTicks,
      domainMin: nextDomainMin,
      domainMax: nextDomainMax,
      line: nextLine,
      area: nextArea,
      change: nextChange,
    }
  }, [points])

  const activePoint = activePointIndex === null ? null : positionedPoints[activePointIndex] ?? null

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
    if (positionedPoints.length === 0) return
    setActivePointIndex((currentIndex) => {
      const current = currentIndex ?? (direction > 0 ? -1 : positionedPoints.length)
      return (current + direction + positionedPoints.length) % positionedPoints.length
    })
  }

  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex rounded-xl border border-border/80 bg-muted/35 p-1" role="group" aria-label="Chart date range">
          {growthRanges.map((option) => {
            const isSelected = range === option.value
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                title={option.description}
                onClick={() => {
                  setRange(option.value)
                  setActivePointIndex(null)
                }}
                className={`h-7 rounded-lg px-2.5 text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                  isSelected
                    ? 'bg-accent text-accent-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {option.label}
              </button>
            )
          })}
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          <span className="font-semibold text-foreground">{selectedRangeOption.description}</span>
          {' · '}
          {points.length} {points.length === 1 ? 'entry' : 'entries'}
          {points.length > 1 && (
            <span className={`font-semibold ${change > 0 ? ' text-emerald-300' : change < 0 ? ' text-rose-300' : ''}`}>
              {' · '}
              {change > 0 ? '+' : ''}
              {formatNumber(change)} wishes
            </span>
          )}
        </p>
      </div>

      {points.length < 2 ? (
        <div className="grid h-60 place-items-center rounded-xl border border-dashed border-border/80 bg-muted/10 px-5 text-center text-sm text-muted-foreground">
          <div>
            <p>Not enough entries in <strong className="text-foreground">{selectedRangeOption.description}</strong> to draw a trend line.</p>
            <button
              type="button"
              onClick={() => setRange('all')}
              className="mt-2 text-xs font-semibold text-accent hover:underline"
            >
              Show all logged entries
            </button>
          </div>
        </div>
      ) : (
        <div className="chart-surface flex overflow-hidden rounded-xl border border-border/70 bg-muted/20">
          <div className="relative h-60 w-13 shrink-0" aria-hidden="true">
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
            className="chart-plot relative h-60 min-w-0 flex-1 cursor-crosshair touch-pan-y focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-ring"
            role="group"
            tabIndex={positionedPoints.length > 0 ? 0 : -1}
            aria-label="Accumulation trend. Use the left and right arrow keys to inspect entries."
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
              if (event.pointerType !== 'touch') setActivePointIndex(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault()
                moveActivePoint(event.key === 'ArrowRight' ? 1 : -1)
              }
            }}
            onBlur={() => setActivePointIndex(null)}
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
              <defs>
                <linearGradient id="accumulation-area" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {ticks.map((tick) => {
                const y = 92 - ((tick - domainMin) / (domainMax - domainMin)) * 84
                return <line key={tick} x1="0" x2="100" y1={y} y2={y} stroke="var(--border)" strokeOpacity="0.55" strokeDasharray="1 1" vectorEffect="non-scaling-stroke" />
              })}
              <polygon points={area} fill="url(#accumulation-area)" />
              <polyline points={line} fill="none" stroke="var(--accent)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" vectorEffect="non-scaling-stroke" />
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
                <p className="mt-0.5 text-xs font-bold text-accent">{formatNumber(activePoint.totalWishes)} wish equivalents</p>
              </div>
            )}
          </div>
        </div>
      )}

      {points.length >= 2 && (
        <div className="mt-2 flex justify-between text-[11px] font-medium text-muted-foreground">
          <span>{formatDayFirstDate(points[0].date)}</span>
          <span>{formatDayFirstDate(points[points.length - 1].date)}</span>
        </div>
      )}
    </div>
  )
})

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
    <div className="mt-4 rounded-xl border border-dashed border-border/80 bg-muted/10 px-5 py-8 text-center text-sm text-muted-foreground">
      {text}
    </div>
  )
}

type LogFormProps = {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onClose: () => void
  isSaving: boolean
  error: string
  previousTotalWishes: number | null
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
  previousTotalWishes,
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
  const safePrimos = Math.max(0, Number(primos) || 0)
  const safeWishes = Math.max(0, Number(wishes) || 0)
  const totalToday = Math.floor(safePrimos / 160) + safeWishes
  const delta = previousTotalWishes === null ? null : totalToday - previousTotalWishes
  const crCounterValue = Number(capturingRadianceCounter)
  const crLabel = getCapturingRadianceEstimateLabel(crCounterValue)
  const todayFormatted = getTodayFormatted()

  return (
    <Modal title="Log Savings" eyebrow="Daily Entry" onClose={onClose}>
      <form noValidate onSubmit={onSubmit} className="mt-4 grid gap-5">
        <section className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="eyebrow">Today's balance</p>
            <span className="text-xs text-muted-foreground">Version {getVersionLabel(getEffectiveCurrentVersion())}</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field">
              <span className="inline-flex items-center gap-1.5">
                Primogems <img src="/assets/primogem.png" alt="" aria-hidden="true" className="block size-4 object-contain" />
              </span>
              <input required min="0" type="number" value={primos} onChange={(event) => setPrimos(event.target.value)} />
            </label>
            <label className="field">
              <span>Direct Intertwined Fates</span>
              <input required min="0" type="number" value={wishes} onChange={(event) => setWishes(event.target.value)} />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 px-4 py-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Total today</p>
              <p className="mt-0.5 text-lg font-semibold text-foreground">{formatNumber(totalToday)} wishes</p>
            </div>
            {delta !== null ? (
              <div className="text-right">
                <p className="text-[11px] text-muted-foreground">Previous: {formatNumber(previousTotalWishes ?? 0)}</p>
                <p className={`text-sm font-semibold ${delta > 0 ? 'text-emerald-300' : delta < 0 ? 'text-rose-300' : 'text-muted-foreground'}`}>
                  {delta > 0 ? `+${formatNumber(delta)}` : delta < 0 ? formatNumber(delta) : 'No change'} wishes
                </p>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">First entry in your logbook</p>
            )}
          </div>

          <div className="field">
            <span>Date</span>
            <div className="flex gap-2">
              <input
                required
                type="text"
                inputMode="numeric"
                maxLength={10}
                pattern="[0-9]{2}/[0-9]{2}/[0-9]{4}"
                placeholder="DD/MM/YYYY"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="min-w-0 flex-1"
              />
              <button
                type="button"
                onClick={() => setDate(todayFormatted)}
                className="h-10 shrink-0 rounded-lg border border-border bg-secondary px-3 text-xs font-semibold transition-colors hover:bg-secondary/80"
              >
                Today
              </button>
            </div>
          </div>
        </section>

        <details className="rounded-xl border border-border bg-muted/20 p-4">
          <summary className="cursor-pointer select-none text-sm font-semibold">
            Did you pull today? Update pity & guarantees (optional)
          </summary>

          <div className="mt-4 grid gap-4">
            <label className="field">
              <span>Character pity (0–89)</span>
              <input required min="0" max="89" type="number" value={pity} onChange={(event) => setPity(event.target.value)} />
              <span className="text-[11px] font-normal leading-relaxed text-muted-foreground">
                Number of pulls made since your last 5★ on the character event banner.
              </span>
            </label>

            <fieldset className="min-w-0">
              <legend className="text-xs font-medium">50/50 status</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  aria-pressed={!guaranteed}
                  onClick={() => setGuaranteed(false)}
                  className={`flex min-h-11 flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors ${!guaranteed ? 'border-accent bg-accent/10 text-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted/50'}`}
                >
                  <span className="text-sm font-semibold">On 50/50</span>
                  <span className="text-[11px] font-normal text-muted-foreground">Last 5★ was featured</span>
                </button>
                <button
                  type="button"
                  aria-pressed={guaranteed}
                  onClick={() => setGuaranteed(true)}
                  className={`flex min-h-11 flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors ${guaranteed ? 'border-accent bg-accent/10 text-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted/50'}`}
                >
                  <span className="text-sm font-semibold">Guaranteed</span>
                  <span className="text-[11px] font-normal text-muted-foreground">Last 5★ was standard</span>
                </button>
              </div>
            </fieldset>

            {guaranteed ? (
              <p role="status" className="rounded-lg border border-accent-secondary/25 bg-accent-secondary/5 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                Your next 5★ is guaranteed featured. Your Capturing Radiance counter stays unchanged ({crCounterValue}/3 · {crLabel}).
              </p>
            ) : (
              <label className="field">
                <span>Capturing Radiance loss counter (0–3)</span>
                <select value={capturingRadianceCounter} onChange={(event) => setCapturingRadianceCounter(event.target.value)}>
                  <option value="0">0 · Standard 50/50</option>
                  <option value="1">1 · 1 loss (default start)</option>
                  <option value="2">2 · 2 losses ({getCapturingRadianceEstimateLabel(2)})</option>
                  <option value="3">3 · Next 50/50 guaranteed 100%</option>
                </select>
                <span className="text-[11px] font-normal leading-relaxed text-muted-foreground">
                  Winning a normal 50/50 decreases by 1; losing without Radiance increases by 1; triggering Radiance resets to 1.
                </span>
              </label>
            )}

            <details className="border-t border-border pt-3">
              <summary className="cursor-pointer select-none text-xs font-semibold text-muted-foreground hover:text-foreground">
                Weapon banner (pity & Fate Points)
              </summary>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <label className="field">
                  <span>Weapon pity (0–79)</span>
                  <input min="0" max="79" type="number" value={weaponPity} onChange={(event) => setWeaponPity(event.target.value)} />
                </label>
                <label className="field">
                  <span>Fate Points (Epitomized Path)</span>
                  <select value={fatePoints} onChange={(event) => setFatePoints(event.target.value)}>
                    <option value="0">0 points</option>
                    <option value="1">1 point · Guaranteed</option>
                  </select>
                </label>
                <p className="text-[11px] leading-relaxed text-muted-foreground sm:col-span-2">
                  Fate Points expire when the weapon banner rotates.
                </p>
              </div>
            </details>
          </div>
        </details>

        {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-col-reverse gap-2 border-t border-border bg-card/95 px-6 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Save entry'}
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
          <p className="eyebrow">{eyebrow}</p>
          <h2 className="mt-1 font-display text-2xl font-bold">{title}</h2>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </AppDialog>
  )
}
