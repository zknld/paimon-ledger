'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowUpRight,
  CalendarDays,
  Flame,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  WalletCards,
  Zap,
} from 'lucide-react'
import { notifySidebarDataChanged, Sidebar } from '@/components/sidebar'
import { PrimogemAmount } from '@/components/primogem-amount'
import { WishAmount } from '@/components/wish-amount'
import { currentVersion, getVersionLabel, getVersionSchedule, getVersionStatus, getVersionWindow } from '@/lib/versions'
import { calculateCharacterWishEstimate, calculateGachaProjection } from '@/lib/calculations'

type Goal = {
  id: number
  name: string
  targetWishes: number
  targetCharacterCopies: number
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
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US').format(value)
}

export default function Page() {
  const [goals, setGoals] = useState<Goal[]>([])
  const [activeGoal, setActiveGoal] = useState<Goal | null>(null)
  const [logs, setLogs] = useState<Log[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [showLogForm, setShowLogForm] = useState(false)
  const [primos, setPrimos] = useState('')
  const [wishes, setWishes] = useState('')
  const [pity, setPity] = useState('')
  const [guaranteed, setGuaranteed] = useState(false)
  const [logDate, setLogDate] = useState(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()))

  useEffect(() => {
    fetch('/api/goals')
      .then((response) => response.json())
      .then((nextGoals: Goal[]) => {
        setGoals(nextGoals)
        setActiveGoal(nextGoals[0] ?? null)
      })
      .catch(() => setError('Could not load your goals.'))
      .finally(() => setIsLoading(false))
  }, [])

  useEffect(() => {
    if (!activeGoal) {
      setLogs([])
      return
    }
    fetch(`/api/logs?goalId=${activeGoal.id}`)
      .then((response) => response.json())
      .then((nextLogs: Log[]) => setLogs(nextLogs))
      .catch(() => setError('Could not load logs for this goal.'))
  }, [activeGoal])

  const current = logs[0] ?? { primos: 0, wishes: 0, pity: 0, guaranteed: false }
  const todayLabel = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Madrid' }).format(new Date())
  const available = Math.floor(current.primos / 160) + current.wishes
  const projection = calculateGachaProjection({
    primogems: current.primos,
    directWishes: current.wishes,
    characterPity: current.pity,
    characterGuaranteed: current.guaranteed,
    radiancePoints: 1,
    targetCharacterCopies: activeGoal?.targetCharacterCopies ?? 0,
  })
  const progress = activeGoal ? Math.min(100, Math.round((available / activeGoal.targetWishes) * 100)) : 0
  const versionSchedule = getVersionSchedule()
  const chartPoints = useMemo(() => {
    const values = [...logs].reverse().map((log) => ({
      date: log.date,
      primogems: log.primos,
      directWishes: log.wishes,
      totalWishes: Math.floor(log.primos / 160) + log.wishes,
    }))
    const minimum = Math.min(...values.map((point) => point.totalWishes))
    const maximum = Math.max(...values.map((point) => point.totalWishes))
    return values.map((point, index) => ({
      ...point,
      x: values.length === 1 ? 50 : (index / (values.length - 1)) * 100,
      y: maximum === minimum ? 50 : 88 - ((point.totalWishes - minimum) / (maximum - minimum)) * 76,
    }))
  }, [logs])
  const averageGain = useMemo(() => Math.round(logs.reduce((sum, log, index) => sum + (index === logs.length - 1 ? 0 : log.primos - logs[index + 1].primos), 0) / Math.max(1, logs.length - 1)), [logs])

  async function activateGoal(goal: Goal) {
    if (goal.status === 'active') {
      setActiveGoal(goal)
      return
    }
    const response = await fetch(`/api/goals?id=${goal.id}`, { method: 'PATCH' })
    if (!response.ok) {
      setError('Could not activate the goal.')
      return
    }
    const activatedGoal = await response.json() as Goal
    setGoals((currentGoals) => currentGoals.map((currentGoal) => currentGoal.id === activatedGoal.id ? activatedGoal : { ...currentGoal, status: currentGoal.status === 'active' ? 'archived' : currentGoal.status }))
    setActiveGoal(activatedGoal)
    notifySidebarDataChanged()
  }

  async function openLogForm() {
    if (activeGoal?.status !== 'active') {
      if (!activeGoal) return
      await activateGoal(activeGoal)
    }
    setShowLogForm(true)
  }

  async function addLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!activeGoal) return
    setError('')
    const response = await fetch('/api/logs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ goalId: activeGoal.id, date: logDate, version: getVersionLabel(currentVersion), primos: Number(primos), wishes: Number(wishes), pity: Number(pity), guaranteed }) })
    if (!response.ok) {
      setError((await response.json()).error ?? 'Could not save the log entry.')
      return
    }
    const log = await response.json() as Log
    setLogs((currentLogs) => [log, ...currentLogs])
    notifySidebarDataChanged()
    setShowLogForm(false)
    setLogDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()))
  }

  if (isLoading) {
    return <main className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">Loading your dashboard...</main>
  }

  if (!activeGoal) {
    return (
      <main className="min-h-screen bg-background text-foreground">
        <div className="mx-auto flex min-h-screen max-w-[1480px]">
          <Sidebar activeView="dashboard" />
          <section className="flex min-w-0 flex-1 items-center justify-center px-5 py-10 sm:px-8 lg:px-12">
            <div className="max-w-lg text-center">
              <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-accent/10 text-accent"><Sparkles className="size-7" /></div>
              <p className="eyebrow mt-7">Your savings hub</p>
              <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight">Start with a goal.</h1>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Create a goal to track your Primogems, monitor your pity, and see how close you are to being ready for your next banner.</p>
              <Link href="/goals" className="mt-7 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-medium text-primary-foreground shadow-sm hover:-translate-y-0.5"><Plus className="size-4" /> Create your first goal</Link>
              {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
            </div>
          </section>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-[1480px]">
        <Sidebar activeView="dashboard" />

        <section className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-12 lg:py-10">
          <header className="flex items-start justify-between gap-4">
            <div><p className="eyebrow">Dashboard · {todayLabel}</p><h1 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">Your savings at a glance.</h1><p className="mt-2 max-w-xl text-sm text-muted-foreground">Track your pace, understand your odds, and get ready for your next banner.</p></div>
          </header>

          <div className="mt-8 flex flex-wrap items-center gap-3 border-b border-border pb-5">
            <div className="flex items-center gap-2"><label className="sr-only" htmlFor="dashboard-goal">Selected goal</label><select id="dashboard-goal" value={activeGoal.id} onChange={(event) => { const goal = goals.find((item) => item.id === Number(event.target.value)); if (goal) setActiveGoal(goal) }} className="h-10 max-w-[230px] rounded-xl border border-border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-ring"><optgroup label="Active">{goals.filter((goal) => goal.status === 'active').map((goal) => <option key={goal.id} value={goal.id}>{goal.name}</option>)}</optgroup><optgroup label="Archived">{goals.filter((goal) => goal.status !== 'active').map((goal) => <option key={goal.id} value={goal.id}>{goal.name}</option>)}</optgroup></select></div><div className="ml-auto flex gap-2"><button onClick={openLogForm} className="flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-medium text-primary-foreground shadow-sm transition-transform hover:-translate-y-0.5"><Plus className="size-4" /> Log today</button></div>
          </div>

          <>
            <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard label="Available wishes" value={<WishAmount value={available} iconClassName="size-6" />} detail={`of ${activeGoal.targetWishes} goal wishes`} icon={WalletCards} accent="orange" />
              <MetricCard label="Primogems" value={<PrimogemAmount value={current.primos} iconClassName="size-6" />} detail={`${current.wishes} direct wishes`} icon={Sparkles} accent="purple" />
              <MetricCard label="Current pity" value={`${current.pity}`} detail="Hard pity at 90" icon={Zap} accent="blue" />
              <MetricCard label="Daily gain" value={<PrimogemAmount value={`+${formatNumber(averageGain)}`} iconClassName="size-6" />} detail="based on your logs" icon={TrendingUp} accent="green" />
            </div>
            <div className="mt-4 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
              <section className="panel min-h-[340px] p-6 sm:p-7"><div className="flex items-start justify-between"><div><p className="eyebrow">Goal progress</p><h2 className="mt-2 font-display text-xl font-semibold">Total savings</h2></div><span className="rounded-full bg-accent/10 px-3 py-1 text-xs font-semibold text-accent">{progress}% complete</span></div><div className="mt-10 flex items-end justify-between"><div><span className="font-display text-5xl font-semibold tracking-tight">{available}</span><span className="ml-2 text-sm text-muted-foreground">/ {activeGoal.targetWishes} wishes</span></div><p className="text-right text-xs text-muted-foreground">Remaining<br /><span className="font-semibold text-foreground">{Math.max(0, activeGoal.targetWishes - available)} wishes</span></p></div><div className="mt-5 h-3 rounded-full bg-muted"><div className="h-full rounded-full bg-gradient-to-r from-accent to-[#d9a441]" style={{ width: `${progress}%` }} /></div><div className="mt-8 flex items-center justify-between text-xs text-muted-foreground"><span><span className="mr-1 inline-block size-2 rounded-full bg-accent" /> Current savings</span><span className="inline-flex items-center gap-1">Average daily gain: <strong className="text-foreground">+{formatNumber(averageGain)} wishes</strong> per day</span></div></section>
              <ProjectionCard projection={projection} />
            </div>
            <div className="mt-4 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
              <section className="panel p-6 sm:p-7"><div className="flex items-start justify-between"><div><p className="eyebrow">Wish count over time</p><h2 className="mt-2 font-display text-xl font-semibold">Total wishes</h2></div><span className="text-xs text-muted-foreground">Recent entries <ArrowUpRight className="ml-1 inline size-3.5 text-accent" /></span></div>{logs.length > 1 ? <GrowthChart points={chartPoints} /> : <EmptyPanel text="Add at least two entries to see your wish count over time." />}</section>
              <section className="panel p-6 sm:p-7"><div className="flex items-start justify-between"><div><p className="eyebrow">Recent activity</p><h2 className="mt-2 font-display text-xl font-semibold">Recent entries</h2></div><Link href="/logs" className="text-xs font-medium text-accent hover:underline">View all</Link></div>{logs.length > 0 ? <div className="mt-5 flex flex-col gap-4">{logs.slice(0, 3).map((log) => <div key={log.id} className="flex items-center justify-between border-b border-border pb-3 last:border-0 last:pb-0"><div className="flex items-center gap-3"><div className="grid size-8 place-items-center rounded-lg bg-muted"><CalendarDays className="size-3.5 text-muted-foreground" /></div><div><p className="text-sm font-medium">{log.date}</p><p className="text-xs text-muted-foreground">{log.version}</p></div></div><PrimogemAmount value={log.primos} className="text-sm font-semibold" iconClassName="size-4" /></div>)}</div> : <EmptyPanel text="No entries for this goal yet." />}</section>
            </div>
            <section className="panel mt-4 p-6 sm:p-7" aria-labelledby="version-schedule-title">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div><p className="eyebrow">Calendario de versiones</p><h2 id="version-schedule-title" className="mt-2 font-display text-xl font-semibold">Plan by version window</h2></div>
              </div>
              <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-4">{versionSchedule.map((version, index) => { const slotLabel = index === 0 ? 'Previous' : index === 1 ? 'Current' : 'Upcoming'; if (!version) return <div key={`empty-${index}`} className="rounded-xl border border-dashed border-border bg-muted/20 p-4"><p className="text-sm font-semibold text-muted-foreground">Version {slotLabel.toLowerCase()}</p><p className="mt-3 text-xs text-muted-foreground">Add it in <code className="rounded bg-muted px-1.5 py-0.5">lib/versions.ts</code></p></div>; const status = getVersionStatus(version); return <div key={version.id} className={`rounded-xl border p-4 ${status === 'current' ? 'border-accent/50 bg-accent/10' : 'border-border bg-muted/30'}`}><div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">{getVersionLabel(version)}</p><span className={`rounded-full px-2 py-1 text-[10px] font-medium ${status === 'current' ? 'bg-accent text-accent-foreground' : 'bg-background text-muted-foreground'}`}>{status === 'current' ? 'Current' : status === 'upcoming' ? 'Upcoming' : 'Previous'}</span></div><p className="mt-3 text-xs text-muted-foreground">{getVersionWindow(version)}</p></div> })}</div>
            </section>
          </>
        </section>
      </div>

      {showLogForm && <LogForm onSubmit={addLog} onClose={() => setShowLogForm(false)} date={logDate} setDate={setLogDate} primos={primos} setPrimos={setPrimos} wishes={wishes} setWishes={setWishes} pity={pity} setPity={setPity} guaranteed={guaranteed} setGuaranteed={setGuaranteed} />}
    </main>
  )
}

function MetricCard({ label, value, detail, icon: Icon, accent }: { label: string; value: ReactNode; detail: string; icon: typeof Sparkles; accent: string }) {
  return <div className="panel p-5"><div className="flex items-start justify-between"><p className="eyebrow">{label}</p><span className={`metric-icon metric-${accent}`}><Icon className="size-4" /></span></div><p className="mt-5 font-display text-3xl font-semibold tracking-tight">{value}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p></div>
}

function ProjectionCard({ projection }: { projection: ReturnType<typeof calculateGachaProjection> }) {
  return <section className="panel p-6 sm:p-7"><div className="flex items-start justify-between"><div><p className="eyebrow">Wish projection</p><h2 className="mt-2 font-display text-xl font-semibold">Possible featured characters</h2></div><ShieldCheck className="size-5 text-accent" /></div><div className="mt-7 grid gap-3 sm:grid-cols-3"><Scenario label="Best" value={projection.bestPromotionalCharacters} detail="80 wishes per copy; promo wins" tone="muted" /><Scenario label="Average" value={projection.averagePromotionalCharacters} detail="100 wishes per copy" tone="accent" /><Scenario label="Worst" value={projection.worstPromotionalCharacters} detail={projection.characterPromoGuaranteed ? 'hard pity; promo guaranteed' : 'lose 50/50, then hard pity'} tone="muted" /></div><p className="mt-4 text-[11px] text-muted-foreground">Based on {projection.totalWishes} wishes and {projection.characterPity} pity, capped at {projection.targetCharacterCopies} target {projection.targetCharacterCopies === 1 ? 'copy' : 'copies'}. Pity counts toward the first 5-star only; estimates assume 80 wishes per featured character in the best case.</p></section>
}

function GrowthChart({ points }: { points: Array<{ x: number; y: number; date: string; primogems: number; directWishes: number; totalWishes: number }> }) {
  const line = points.map((point) => `${point.x},${point.y}`).join(' ')
  const area = `0,100 ${line} 100,100`
  const [hoveredPoint, setHoveredPoint] = useState<(typeof points)[number] | null>(null)

  return (
    <div className="mt-7">
      <div className="relative h-44 overflow-hidden rounded-xl border border-border/70 bg-muted/20">
        <div className="chart-grid absolute inset-0" />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="relative h-full w-full" role="img" aria-label="Total wishes over time">
          <polygon points={area} fill="var(--accent)" opacity="0.09" />
          <polyline points={line} fill="none" stroke="var(--accent)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
        {hoveredPoint && <div role="status" className="pointer-events-none absolute left-3 top-3 z-10 max-w-[calc(100%-1.5rem)] rounded-lg border border-border bg-card/95 px-3 py-2 shadow-lg backdrop-blur-sm">
          <p className="text-[10px] font-medium text-muted-foreground">{hoveredPoint.date}</p>
          <p className="mt-1 text-xs font-semibold text-foreground">{formatNumber(hoveredPoint.primogems)} Primogems + {formatNumber(hoveredPoint.directWishes)} wishes</p>
          <p className="mt-0.5 text-xs font-semibold text-accent">{formatNumber(hoveredPoint.totalWishes)} total wishes</p>
        </div>}
        {points.map((point, index) => {
          const tooltip = `${point.date} · ${formatNumber(point.primogems)} Primogems + ${formatNumber(point.directWishes)} wishes = ${formatNumber(point.totalWishes)} total wishes`
          return <button key={index} type="button" className="chart-point" style={{ left: `${point.x}%`, top: `${point.y}%` }} aria-label={tooltip} onMouseEnter={() => setHoveredPoint(point)} onMouseLeave={() => setHoveredPoint(null)} onFocus={() => setHoveredPoint(point)} onBlur={() => setHoveredPoint(null)} />
        })}
      </div>
      <div className="mt-3 flex justify-between text-[10px] text-muted-foreground"><span>Start</span><span>Latest</span></div>
    </div>
  )
}

function Scenario({ label, value, detail, tone }: { label: string; value: number | string; detail: string; tone: 'muted' | 'accent' }) {
  return <div className={`rounded-xl p-4 ${tone === 'accent' ? 'bg-accent/10' : 'bg-muted/60'}`}><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-2 font-display text-2xl font-semibold ${tone === 'accent' ? 'text-accent' : ''}`}>{value}</p><p className="mt-1 text-[11px] text-muted-foreground">{detail}</p></div>
}

function EmptyPanel({ text }: { text: string }) {
  return <div className="mt-6 rounded-xl border border-dashed border-border px-5 py-8 text-center text-sm text-muted-foreground">{text}</div>
}

type GoalFormProps = {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onClose: () => void
}

function GoalForm({ onSubmit, onClose }: GoalFormProps) {
  const [characters, setCharacters] = useState<Array<{ name: string; constellations: string; releaseVersion: string }>>([])
  const [draft, setDraft] = useState({ name: '', constellations: '0', releaseVersion: '' })
  const [targetWishes, setTargetWishes] = useState('')
  const [targetEdited, setTargetEdited] = useState(false)

  function addCharacter() {
    if (!draft.name.trim()) return
    const nextCharacters = [...characters, { ...draft, name: draft.name.trim() }]
    setCharacters(nextCharacters)
    if (!targetEdited) setTargetWishes(String(nextCharacters.reduce((total, character) => total + calculateCharacterWishEstimate(Number(character.constellations)), 0)))
    setDraft({ name: '', constellations: '0', releaseVersion: '' })
  }

  return <Modal title="New goal" eyebrow="Goal planning" onClose={onClose}>
    <form onSubmit={onSubmit}>
      <input type="hidden" name="characters" value={JSON.stringify(characters)} />
      <div className="grid gap-4">
        <label className="field"><span>Goal name</span><input required autoFocus name="name" placeholder="e.g. Next character" /></label>
        <label className="field"><span>Wish target <span className="font-normal text-muted-foreground">(estimated automatically)</span></span><input required min="1" type="number" name="targetWishes" value={targetWishes} onChange={(event) => { setTargetEdited(true); setTargetWishes(event.target.value) }} placeholder="Add characters to calculate this" /></label>
        <label className="field"><span>Target version <span className="font-normal text-muted-foreground">(optional)</span></span><input name="targetVersion" placeholder="7.1 / Unknown" /></label>
      </div>
      <div className="mt-6 rounded-xl border border-border bg-muted/30 p-4"><div className="flex items-center justify-between"><div><p className="text-sm font-semibold">Characters in this goal</p><p className="mt-1 text-xs text-muted-foreground">Estimate: 120 wishes per copy, based on C0-C6.</p></div><span className="rounded-full bg-background px-2.5 py-1 text-xs font-medium">{characters.length}</span></div><div className="mt-4 grid gap-3 sm:grid-cols-[1fr_90px_1fr_auto]"><input className="h-10 rounded-lg border border-border bg-background px-3 text-sm" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Character" /><input className="h-10 rounded-lg border border-border bg-background px-3 text-sm" min="0" max="6" type="number" value={draft.constellations} onChange={(event) => setDraft({ ...draft, constellations: event.target.value })} aria-label="Constellations" /><input className="h-10 rounded-lg border border-border bg-background px-3 text-sm" value={draft.releaseVersion} onChange={(event) => setDraft({ ...draft, releaseVersion: event.target.value })} placeholder="7.1 / Unknown" aria-label="Version" /><button type="button" onClick={addCharacter} className="inline-flex h-10 items-center justify-center rounded-lg bg-secondary px-3 text-sm font-medium hover:bg-secondary/80"><Plus className="mr-1 size-4" /> Add</button></div>{characters.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{characters.map((character, index) => <span key={`${character.name}-${index}`} className="inline-flex items-center gap-2 rounded-lg bg-background px-3 py-2 text-xs"><span className="font-medium">{character.name}</span><span className="text-muted-foreground">C{character.constellations} · {character.releaseVersion || 'Unknown version'} · {calculateCharacterWishEstimate(Number(character.constellations))} wishes</span><button type="button" onClick={() => { const nextCharacters = characters.filter((_, itemIndex) => itemIndex !== index); setCharacters(nextCharacters); if (!targetEdited) setTargetWishes(nextCharacters.length ? String(nextCharacters.reduce((total, item) => total + calculateCharacterWishEstimate(Number(item.constellations)), 0)) : '') }} aria-label={`Delete ${character.name}`}><span className="text-muted-foreground hover:text-destructive">×</span></button></span>)}</div>}</div>
      <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-lg px-4 py-2.5 text-sm text-muted-foreground hover:bg-muted">Cancel</button><button type="submit" className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground">Create goal</button></div>
    </form>
  </Modal>
}

type LogFormProps = {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onClose: () => void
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
}

function LogForm({ onSubmit, onClose, date, setDate, primos, setPrimos, wishes, setWishes, pity, setPity, guaranteed, setGuaranteed }: LogFormProps) {
  return <Modal title="Daily status" eyebrow="New entry" onClose={onClose}>
    <form onSubmit={onSubmit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field sm:col-span-2"><span>Entry date</span><input required type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label className="field"><span className="inline-flex items-center gap-1.5">Primogems <img src="/assets/primogem.png" alt="" aria-hidden="true" className="block size-4 object-contain" /></span><input required min="0" type="number" value={primos} onChange={(event) => setPrimos(event.target.value)} /></label>
        <label className="field"><span>Direct wishes</span><input required min="0" type="number" value={wishes} onChange={(event) => setWishes(event.target.value)} /></label>
        <label className="field"><span>Current pity</span><input required min="0" max="89" type="number" value={pity} onChange={(event) => setPity(event.target.value)} /></label>
        <label className="flex items-center gap-3 self-end pb-2 text-sm"><input type="checkbox" checked={guaranteed} onChange={(event) => setGuaranteed(event.target.checked)} className="size-4 accent-[var(--accent)]" /> 5-star guaranteed</label>
      </div>
      <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-lg px-4 py-2.5 text-sm text-muted-foreground hover:bg-muted">Cancel</button><button type="submit" className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground">Save entry</button></div>
    </form>
  </Modal>
}

function Modal({ eyebrow, title, onClose, children }: { eyebrow: string; title: string; onClose: () => void; children: ReactNode }) {
  return <div className="fixed inset-0 z-20 grid place-items-center bg-foreground/20 p-4 backdrop-blur-sm"><div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl"><div className="flex items-start justify-between"><div><p className="eyebrow">{eyebrow}</p><h2 className="mt-2 font-display text-2xl font-semibold">{title}</h2></div><button type="button" onClick={onClose} aria-label="Close" className="icon-button"><span className="text-lg">×</span></button></div><div className="mt-6">{children}</div></div></div>
}
