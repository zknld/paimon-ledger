'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  Archive,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Flag,
  Info,
  Pencil,
  Plus,
  Sparkles,
  Sword,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import { notifySidebarDataChanged, SIDEBAR_DATA_CHANGED_EVENT } from '@/components/sidebar'
import { AppDialog } from '@/components/app-dialog'
import { CharacterConstellationFields } from '@/components/character-constellation-fields'
import { WishAmount } from '@/components/wish-amount'
import { calculateGoalProjection, getCharacterCopiesRequired } from '@/lib/calculations'
import { fetchJson } from '@/lib/client-fetch'
import { getEffectiveCurrentVersion, gameVersions, getVersionLabel, getVersionStatus } from '@/lib/versions'

type Character = {
  id: number
  name: string
  constellations: number
  currentConstellations: number | null
  releaseVersion: string | null
}

type Goal = {
  id: number
  name: string
  targetWishes: number
  targetCharacterCopies: number
  targetWeaponCopies: number
  targetWeaponName: string | null
  targetVersion: string | null
  status: 'active' | 'archived' | 'completed'
  characters: Character[]
}

type DraftCharacter = {
  name: string
  currentConstellations: string
  constellations: string
  releaseVersion: string
}

type StatusFilter = 'all' | 'active' | 'archived' | 'completed'

type SafetyTier = 'average' | 'p80' | 'worst'

const EMPTY_CHARACTER: DraftCharacter = {
  name: '',
  currentConstellations: '',
  constellations: '0',
  releaseVersion: '',
}

const numberFormatter = new Intl.NumberFormat('en-US')

function getStatusMeta(status: Goal['status']) {
  if (status === 'active') {
    return {
      label: 'Active',
      badgeClass: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300',
      dotClass: 'bg-emerald-400',
      iconClass: 'text-emerald-300',
    }
  }
  if (status === 'completed') {
    return {
      label: 'Completed',
      badgeClass: 'border-accent-secondary/30 bg-accent-secondary/12 text-accent-secondary',
      dotClass: 'bg-accent-secondary',
      iconClass: 'text-accent-secondary',
    }
  }
  return {
    label: 'Archived',
    badgeClass: 'border-amber-500/30 bg-amber-500/12 text-amber-300',
    dotClass: 'bg-amber-300',
    iconClass: 'text-amber-300',
  }
}

function getVersionOptions() {
  return [...gameVersions].sort((left, right) => {
    const leftStatus = getVersionStatus(left)
    const rightStatus = getVersionStatus(right)
    const order = { upcoming: 0, current: 1, past: 2 }
    return order[leftStatus] - order[rightStatus] || right.startsOn.localeCompare(left.startsOn)
  })
}

function computeTierTargets(characterCopies: number, weaponCopies: number) {
  if (characterCopies === 0 && weaponCopies === 0) return null
  const projection = calculateGoalProjection({
    availableWishes: 0,
    character: { targetCharacterCopies: characterCopies },
    weapon: { weaponPity: 0, fatePoints: 0, targetCopies: weaponCopies },
  })
  return {
    average: Math.ceil(projection.expectedWishes),
    p80: Math.ceil(projection.p80Wishes),
    worst: Math.ceil(projection.worstCaseWishes),
  }
}

function detectInitialBudget(goal: Goal | null): {
  mode: 'auto' | 'manual'
  tier: SafetyTier
  manual: string
} {
  if (!goal) return { mode: 'auto', tier: 'p80', manual: '' }

  const charCopies = goal.characters.reduce(
    (total, character) =>
      total + getCharacterCopiesRequired(character.constellations, character.currentConstellations),
    0,
  )
  const weaponCopies = Math.max(0, goal.targetWeaponCopies || 0)
  const tiers = computeTierTargets(charCopies, weaponCopies)
  const fallbackManual = goal.targetWishes > 0 ? String(goal.targetWishes) : ''

  if (!tiers) return { mode: 'manual', tier: 'p80', manual: fallbackManual }
  if (goal.targetWishes === tiers.p80) return { mode: 'auto', tier: 'p80', manual: fallbackManual }
  if (goal.targetWishes === tiers.average) return { mode: 'auto', tier: 'average', manual: fallbackManual }
  if (goal.targetWishes === tiers.worst) return { mode: 'auto', tier: 'worst', manual: fallbackManual }

  return { mode: 'manual', tier: 'p80', manual: fallbackManual }
}

export default function GoalsPage() {
  const [goals, setGoals] = useState<Goal[]>([])
  const [selectedGoalId, setSelectedGoalId] = useState<number | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  const [showGoalForm, setShowGoalForm] = useState(false)
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null)
  const [goalFormError, setGoalFormError] = useState('')
  const [goalPendingDelete, setGoalPendingDelete] = useState<Goal | null>(null)
  const [deleteGoalError, setDeleteGoalError] = useState('')

  const [isCharacterEditorOpen, setIsCharacterEditorOpen] = useState(false)
  const [characterForm, setCharacterForm] = useState<DraftCharacter>(EMPTY_CHARACTER)
  const [characterFormResetKey, setCharacterFormResetKey] = useState(0)
  const [editingCharacter, setEditingCharacter] = useState<Character | null>(null)
  const [characterError, setCharacterError] = useState('')
  const [characterPendingDeleteId, setCharacterPendingDeleteId] = useState<number | null>(null)

  const [isSavingGoal, setIsSavingGoal] = useState(false)
  const [isSavingCharacter, setIsSavingCharacter] = useState(false)
  const [isDeletingGoal, setIsDeletingGoal] = useState(false)
  const [isDeletingCharacter, setIsDeletingCharacter] = useState(false)
  const [isMutatingGoalStatus, setIsMutatingGoalStatus] = useState(false)
  const [pageError, setPageError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [loading, setLoading] = useState(true)

  const goalsSnapshotRef = useRef('')
  const detailPanelRef = useRef<HTMLElement>(null)

  const loadGoals = useCallback(async () => {
    const nextGoals = await fetchJson<Goal[]>('/api/goals', 'Could not load goals.')
    const snapshot = JSON.stringify(nextGoals)
    if (snapshot === goalsSnapshotRef.current) return
    goalsSnapshotRef.current = snapshot
    setGoals(nextGoals)
    setSelectedGoalId((currentId) => {
      if (currentId !== null && nextGoals.some((goal) => goal.id === currentId)) return currentId
      const firstActive = nextGoals.find((goal) => goal.status === 'active')
      return (firstActive ?? nextGoals[0])?.id ?? null
    })
  }, [])

  useEffect(() => {
    let active = true
    function refreshGoals() {
      loadGoals()
        .catch((loadError: Error) => {
          if (active) setPageError(loadError.message)
        })
        .finally(() => {
          if (active) setLoading((prev) => (prev ? false : prev))
        })
    }

    refreshGoals()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, refreshGoals)
    return () => {
      active = false
      window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, refreshGoals)
    }
  }, [loadGoals])

  const selectedGoal = useMemo(
    () => goals.find((goal) => goal.id === selectedGoalId) ?? goals.find((goal) => goal.status === 'active') ?? goals[0] ?? null,
    [goals, selectedGoalId],
  )

  const sortedAndFilteredGoals = useMemo(() => {
    const order = { active: 0, archived: 1, completed: 2 }
    const ordered = [...goals].sort((left, right) => order[left.status] - order[right.status] || right.id - left.id)
    if (statusFilter === 'all') return ordered
    return ordered.filter((goal) => goal.status === statusFilter)
  }, [goals, statusFilter])

  const counts = useMemo(
    () => ({
      all: goals.length,
      active: goals.filter((goal) => goal.status === 'active').length,
      archived: goals.filter((goal) => goal.status === 'archived').length,
      completed: goals.filter((goal) => goal.status === 'completed').length,
    }),
    [goals],
  )

  function resetCharacterEditor() {
    setIsCharacterEditorOpen(false)
    setEditingCharacter(null)
    setCharacterForm(EMPTY_CHARACTER)
    setCharacterError('')
    setCharacterPendingDeleteId(null)
    setCharacterFormResetKey((prev) => prev + 1)
  }

  function openNewGoalModal() {
    setEditingGoal(null)
    setGoalFormError('')
    setShowGoalForm(true)
  }

  function openEditGoalModal(goal: Goal) {
    setEditingGoal(goal)
    setGoalFormError('')
    setShowGoalForm(true)
  }

  function selectGoal(goal: Goal) {
    if (goal.id !== selectedGoal?.id) {
      resetCharacterEditor()
    }
    setSelectedGoalId(goal.id)
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      window.requestAnimationFrame(() => {
        detailPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    }
  }

  function openAddCharacter() {
    setEditingCharacter(null)
    setCharacterForm(EMPTY_CHARACTER)
    setCharacterError('')
    setCharacterPendingDeleteId(null)
    setCharacterFormResetKey((prev) => prev + 1)
    setIsCharacterEditorOpen(true)
  }

  function openEditCharacter(character: Character) {
    setEditingCharacter(character)
    setCharacterForm({
      name: character.name,
      currentConstellations: character.currentConstellations === null ? '' : String(character.currentConstellations),
      constellations: String(character.constellations),
      releaseVersion: character.releaseVersion ?? '',
    })
    setCharacterError('')
    setCharacterPendingDeleteId(null)
    setCharacterFormResetKey((prev) => prev + 1)
    setIsCharacterEditorOpen(true)
  }

  async function saveGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSavingGoal) return
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    if (!name) {
      setGoalFormError('Please enter a goal name.')
      return
    }
    const targetWishes = Number(form.get('targetWishes'))
    if (!Number.isFinite(targetWishes) || targetWishes <= 0) {
      setGoalFormError('Set a wish target greater than 0 before saving.')
      return
    }

    let characters: unknown = []
    try {
      characters = JSON.parse(String(form.get('characters') ?? '[]'))
    } catch {
      setGoalFormError('The character list could not be read. Please try again.')
      return
    }

    const body = {
      name,
      targetWishes: Math.round(targetWishes),
      targetWeaponCopies: Math.max(0, Math.floor(Number(form.get('targetWeaponCopies') ?? 0) || 0)),
      targetWeaponName: String(form.get('targetWeaponName') ?? '').trim() || null,
      targetVersion: String(form.get('targetVersion') ?? '').trim() || null,
      characters,
    }

    setIsSavingGoal(true)
    setGoalFormError('')
    setStatusMessage('')
    try {
      const response = await fetch(editingGoal ? `/api/goals?id=${editingGoal.id}` : '/api/goals', {
        method: editingGoal ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as { error?: string } | null
        setGoalFormError(result?.error ?? 'Could not save the goal.')
        return
      }
      const saved = (await response.json().catch(() => null)) as Goal | null
      if (saved?.id) setSelectedGoalId(saved.id)
      goalsSnapshotRef.current = ''
      notifySidebarDataChanged()
      setShowGoalForm(false)
      setStatusMessage(editingGoal ? `Updated “${body.name}”.` : `Created “${body.name}”.`)
      setEditingGoal(null)
      resetCharacterEditor()
      await loadGoals()
    } catch {
      setGoalFormError('Could not reach the server. Please try again.')
    } finally {
      setIsSavingGoal(false)
    }
  }

  async function activateGoal(goal: Goal) {
    if (isMutatingGoalStatus) return
    setIsMutatingGoalStatus(true)
    setPageError('')
    setStatusMessage('')
    try {
      const response = await fetch(`/api/goals?id=${goal.id}`, { method: 'PATCH' })
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as { error?: string } | null
        setPageError(result?.error ?? 'Could not activate the goal.')
        return
      }
      goalsSnapshotRef.current = ''
      notifySidebarDataChanged()
      setSelectedGoalId(goal.id)
      setStatusMessage(`“${goal.name}” is now your active goal.`)
      await loadGoals()
    } catch {
      setPageError('Could not reach the server. Please try again.')
    } finally {
      setIsMutatingGoalStatus(false)
    }
  }

  async function completeGoal(goal: Goal) {
    if (isMutatingGoalStatus) return
    setIsMutatingGoalStatus(true)
    setPageError('')
    setStatusMessage('')
    try {
      const response = await fetch(`/api/goals?id=${goal.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      })
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as { error?: string } | null
        setPageError(result?.error ?? 'Could not mark the goal as completed.')
        return
      }
      goalsSnapshotRef.current = ''
      notifySidebarDataChanged()
      setStatusMessage(`Marked “${goal.name}” as completed.`)
      await loadGoals()
    } catch {
      setPageError('Could not reach the server. Please try again.')
    } finally {
      setIsMutatingGoalStatus(false)
    }
  }

  async function confirmDeleteGoal() {
    if (!goalPendingDelete || isDeletingGoal) return
    setIsDeletingGoal(true)
    setDeleteGoalError('')
    setStatusMessage('')
    try {
      const response = await fetch(`/api/goals?id=${goalPendingDelete.id}`, { method: 'DELETE' })
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as { error?: string } | null
        setDeleteGoalError(result?.error ?? 'Could not delete the goal.')
        return
      }
      const deletedName = goalPendingDelete.name
      if (selectedGoal?.id === goalPendingDelete.id) {
        resetCharacterEditor()
      }
      setGoalPendingDelete(null)
      goalsSnapshotRef.current = ''
      notifySidebarDataChanged()
      setStatusMessage(`Deleted “${deletedName}”.`)
      await loadGoals()
    } catch {
      setDeleteGoalError('Could not reach the server. Please try again.')
    } finally {
      setIsDeletingGoal(false)
    }
  }

  async function saveCharacter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedGoal || isSavingCharacter) return
    const name = characterForm.name.trim()
    if (!name) {
      setCharacterError('Please enter a character name.')
      return
    }
    const currentConstellations =
      characterForm.currentConstellations === '' ? null : Number(characterForm.currentConstellations)
    const constellations = Number(characterForm.constellations)
    if (currentConstellations !== null && constellations <= currentConstellations) {
      setCharacterError('Target constellation must be higher than your current constellation.')
      return
    }

    const body = {
      name,
      currentConstellations,
      constellations,
      releaseVersion: characterForm.releaseVersion.trim() || null,
    }

    setIsSavingCharacter(true)
    setCharacterError('')
    setStatusMessage('')
    try {
      const response = await fetch(editingCharacter ? `/api/characters?id=${editingCharacter.id}` : '/api/characters', {
        method: editingCharacter ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingCharacter ? body : { ...body, goalId: selectedGoal.id }),
      })
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as { error?: string } | null
        setCharacterError(result?.error ?? 'Could not save the character.')
        return
      }
      goalsSnapshotRef.current = ''
      notifySidebarDataChanged()
      setStatusMessage(editingCharacter ? `Updated ${body.name}.` : `Added ${body.name} to “${selectedGoal.name}”.`)
      resetCharacterEditor()
      await loadGoals()
    } catch {
      setCharacterError('Could not reach the server. Please try again.')
    } finally {
      setIsSavingCharacter(false)
    }
  }

  async function deleteCharacter(character: Character) {
    if (isDeletingCharacter) return
    setIsDeletingCharacter(true)
    setPageError('')
    setStatusMessage('')
    try {
      const response = await fetch(`/api/characters?id=${character.id}`, { method: 'DELETE' })
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as { error?: string } | null
        setPageError(result?.error ?? 'Could not delete the character.')
        return
      }
      if (editingCharacter?.id === character.id) {
        resetCharacterEditor()
      } else {
        setCharacterPendingDeleteId(null)
      }
      goalsSnapshotRef.current = ''
      notifySidebarDataChanged()
      setStatusMessage(`Removed ${character.name}.`)
      await loadGoals()
    } catch {
      setPageError('Could not reach the server. Please try again.')
    } finally {
      setIsDeletingCharacter(false)
    }
  }

  const isCharacterFormInvalid =
    characterForm.currentConstellations !== '' &&
    Number(characterForm.constellations) <= Number(characterForm.currentConstellations)

  const draftCopiesPreview = isCharacterFormInvalid
    ? 0
    : getCharacterCopiesRequired(
        Number(characterForm.constellations),
        characterForm.currentConstellations === '' ? null : Number(characterForm.currentConstellations),
      )

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
        <div className="flex items-center gap-3">
          <Sparkles className="size-5 animate-spin text-accent" />
          <span>Loading your goals...</span>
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
            <p className="eyebrow">Planning</p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">Goals</h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Keep one active goal on your Dashboard. Archive or complete the rest without losing their history.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewGoalModal}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-md transition-transform hover:-translate-y-0.5 active:translate-y-0"
          >
            <Plus className="size-4" /> New goal
          </button>
        </header>

        {(statusMessage || pageError) && (
          <div
            role={pageError ? 'alert' : 'status'}
            className={`mt-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              pageError
                ? 'border-destructive/30 bg-destructive/10 text-destructive'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            <span>{pageError || statusMessage}</span>
            <button
              type="button"
              onClick={() => {
                setPageError('')
                setStatusMessage('')
              }}
              aria-label="Dismiss message"
              className="shrink-0 text-xs font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {goals.length === 0 ? (
          <section className="panel mt-8 px-6 py-16 text-center">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent/10 text-accent ring-1 ring-accent/20">
              <Flag className="size-6" />
            </div>
            <h2 className="mt-5 font-display text-2xl font-bold">No goals yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Create your first goal to set a clear wish target, track characters or weapons, and unlock Dashboard forecasts.
            </p>
            <button
              type="button"
              onClick={openNewGoalModal}
              className="mt-6 inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground"
            >
              <Plus className="size-4" /> Create your first goal
            </button>
          </section>
        ) : (
          <div className="mt-7 grid min-w-0 gap-6 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.55fr)]">
            {/* ============================================================
                1 · YOUR GOALS (Clean selection list)
            ============================================================ */}
            <section aria-labelledby="goals-list-heading" className="flex min-w-0 flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 id="goals-list-heading" className="eyebrow">1 · Your Goals</h2>
                <span className="text-xs text-muted-foreground">{counts.all} total</span>
              </div>

              {goals.length > 1 && (
                <div
                  className="flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-muted/35 p-1"
                  role="group"
                  aria-label="Filter goals by status"
                >
                  {(
                    [
                      { key: 'all', label: 'All', count: counts.all },
                      { key: 'active', label: 'Active', count: counts.active },
                      { key: 'archived', label: 'Archived', count: counts.archived },
                      { key: 'completed', label: 'Completed', count: counts.completed },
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
                          className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-accent text-accent-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <span>{item.label}</span>
                          <span className={`rounded-full px-1.5 text-[10px] ${active ? 'bg-black/15' : 'bg-muted'}`}>
                            {item.count}
                          </span>
                        </button>
                      )
                    })}
                </div>
              )}

              <div className="grid content-start gap-2.5">
                {sortedAndFilteredGoals.length > 0 ? (
                  sortedAndFilteredGoals.map((goal) => (
                    <GoalCard
                      key={goal.id}
                      goal={goal}
                      selected={selectedGoal?.id === goal.id}
                      onSelect={() => selectGoal(goal)}
                    />
                  ))
                ) : (
                  <div className="rounded-xl border border-dashed border-border/80 bg-muted/10 px-4 py-8 text-center text-sm text-muted-foreground">
                    No goals match this filter.
                  </div>
                )}
              </div>
            </section>

            {/* ============================================================
                2 · SELECTED GOAL DETAILS
            ============================================================ */}
            {selectedGoal && (
              <section
                ref={detailPanelRef}
                aria-labelledby="selected-goal-heading"
                className="flex min-w-0 flex-col gap-3 scroll-mt-6"
              >
                <div className="flex items-center justify-between">
                  <h2 id="selected-goal-heading" className="eyebrow">2 · Selected Goal</h2>
                  <Link
                    href="/dashboard"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                  >
                    Open in Dashboard <ChevronRight className="size-3.5" />
                  </Link>
                </div>

                <div className="panel border-border/80 bg-card/70 p-5 sm:p-6">
                  {/* Top Header & Actions */}
                  <div className="flex flex-col gap-4 border-b border-border/60 pb-5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusMeta(selectedGoal.status).badgeClass}`}
                        >
                          <span className={`size-1.5 rounded-full ${getStatusMeta(selectedGoal.status).dotClass}`} />
                          {getStatusMeta(selectedGoal.status).label}
                        </span>
                        {selectedGoal.targetVersion && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                            <CalendarDays className="size-3" /> Version {selectedGoal.targetVersion}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2.5 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                        {selectedGoal.name}
                      </h3>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {selectedGoal.status !== 'active' && (
                        <button
                          type="button"
                          disabled={isMutatingGoalStatus}
                          onClick={() => void activateGoal(selectedGoal)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-accent/35 bg-accent/10 px-3 text-xs font-semibold text-accent transition-colors hover:bg-accent/20 disabled:opacity-50"
                        >
                          <Check className="size-3.5" /> Set active
                        </button>
                      )}
                      {selectedGoal.status !== 'completed' && (
                        <button
                          type="button"
                          disabled={isMutatingGoalStatus}
                          onClick={() => void completeGoal(selectedGoal)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20 disabled:opacity-50"
                        >
                          <CheckCircle2 className="size-3.5" /> Complete
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditGoalModal(selectedGoal)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold hover:bg-muted"
                      >
                        <Pencil className="size-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteGoalError('')
                          setGoalPendingDelete(selectedGoal)
                        }}
                        aria-label={`Delete ${selectedGoal.name}`}
                        title="Delete goal"
                        className="icon-button size-9 hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </div>

                  {/* Compact Summary Row */}
                  <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-accent/25 bg-accent/[0.06] p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Wish target
                      </p>
                      <div className="mt-2 font-display text-2xl font-bold tracking-tight">
                        <WishAmount value={selectedGoal.targetWishes} iconClassName="size-5" gapClassName="gap-1.5" />
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">Tracked on your Dashboard</p>
                    </div>

                    <div className="rounded-xl border border-border/70 bg-muted/25 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Characters
                        </p>
                        <UserRound className="size-3.5 text-accent" />
                      </div>
                      <p className="mt-2 font-display text-2xl font-bold tracking-tight tabular-nums">
                        {selectedGoal.targetCharacterCopies}{' '}
                        <span className="font-sans text-sm font-medium text-muted-foreground">
                          {selectedGoal.targetCharacterCopies === 1 ? 'copy' : 'copies'}
                        </span>
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {selectedGoal.characters.length === 0
                          ? 'No characters added'
                          : `Across ${selectedGoal.characters.length} character${selectedGoal.characters.length === 1 ? '' : 's'}`}
                      </p>
                    </div>

                    <div className="rounded-xl border border-border/70 bg-muted/25 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Weapon
                        </p>
                        <Sword className="size-3.5 text-accent-secondary" />
                      </div>
                      {selectedGoal.targetWeaponCopies > 0 ? (
                        <>
                          <p className="mt-2 font-display text-2xl font-bold tracking-tight tabular-nums">
                            {selectedGoal.targetWeaponCopies}{' '}
                            <span className="font-sans text-sm font-medium text-muted-foreground">
                              {selectedGoal.targetWeaponCopies === 1 ? 'copy' : 'copies'}
                            </span>
                          </p>
                          <p className="mt-1 truncate text-[11px] text-muted-foreground">
                            {selectedGoal.targetWeaponName || 'Unnamed weapon'}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="mt-2 font-display text-2xl font-bold tracking-tight text-muted-foreground">—</p>
                          <button
                            type="button"
                            onClick={() => openEditGoalModal(selectedGoal)}
                            className="mt-1 text-[11px] font-semibold text-accent hover:underline"
                          >
                            Add in Edit goal
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Roster Section */}
                  <div className="mt-6 border-t border-border/60 pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="eyebrow">Tracked Characters</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Manage who you’re pulling for in this goal.
                        </p>
                      </div>
                      {!isCharacterEditorOpen && (
                        <button
                          type="button"
                          onClick={openAddCharacter}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold hover:bg-muted"
                        >
                          <Plus className="size-3.5" /> Add character
                        </button>
                      )}
                    </div>

                    <div className="mt-3 flex flex-col gap-2">
                      {selectedGoal.characters.map((character) => {
                        const copies = getCharacterCopiesRequired(character.constellations, character.currentConstellations)
                        const isEditingThis = editingCharacter?.id === character.id && isCharacterEditorOpen
                        const isConfirmingDelete = characterPendingDeleteId === character.id

                        return (
                          <div
                            key={character.id}
                            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors ${
                              isEditingThis
                                ? 'border-accent/50 bg-accent/[0.06]'
                                : isConfirmingDelete
                                  ? 'border-destructive/40 bg-destructive/[0.06]'
                                  : 'border-border/70 bg-background/35'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-foreground">{character.name}</span>
                                {character.releaseVersion && (
                                  <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                    Expected {character.releaseVersion}
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {character.currentConstellations === null ? 'Not owned' : `C${character.currentConstellations}`}
                                {' → '}
                                <span className="font-semibold text-foreground">C{character.constellations}</span>
                                {' · '}
                                <span className="font-semibold text-accent">
                                  {copies} {copies === 1 ? 'copy needed' : 'copies needed'}
                                </span>
                              </p>
                            </div>

                            {isConfirmingDelete ? (
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setCharacterPendingDeleteId(null)}
                                  className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-muted-foreground hover:bg-muted"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeletingCharacter}
                                  onClick={() => void deleteCharacter(character)}
                                  className="h-8 rounded-lg bg-destructive px-2.5 text-xs font-semibold text-white hover:bg-destructive/90 disabled:opacity-50"
                                >
                                  {isDeletingCharacter ? 'Removing...' : 'Remove'}
                                </button>
                              </div>
                            ) : (
                              <div className="flex shrink-0 gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditCharacter(character)}
                                  aria-label={`Edit ${character.name}`}
                                  title={`Edit ${character.name}`}
                                  className="icon-button size-8"
                                >
                                  <Pencil className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setCharacterPendingDeleteId(character.id)}
                                  aria-label={`Remove ${character.name}`}
                                  title={`Remove ${character.name}`}
                                  className="icon-button size-8 hover:text-destructive"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        )
                      })}

                      {selectedGoal.characters.length === 0 && !isCharacterEditorOpen && (
                        <div className="flex flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-border/80 bg-muted/10 px-4 py-7 text-center">
                          <p className="text-sm text-muted-foreground">No characters tracked in this goal yet.</p>
                          <button
                            type="button"
                            onClick={openAddCharacter}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-accent/35 bg-accent/10 px-3 text-xs font-semibold text-accent hover:bg-accent/15"
                          >
                            <Plus className="size-3.5" /> Add first character
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Inline Add / Edit Character Form (shown only when opened) */}
                    {isCharacterEditorOpen && (
                      <form
                        onSubmit={saveCharacter}
                        className="mt-4 rounded-xl border border-accent/35 bg-background/50 p-4 sm:p-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold">
                            {editingCharacter ? `Editing ${editingCharacter.name}` : 'Add a character'}
                          </p>
                          <div className="flex items-center gap-2">
                            {!isCharacterFormInvalid && (
                              <span className="rounded-full bg-accent/12 px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                                {draftCopiesPreview} {draftCopiesPreview === 1 ? 'copy needed' : 'copies needed'}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={resetCharacterEditor}
                              aria-label="Close character form"
                              className="icon-button size-7"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="mt-4 grid gap-3">
                          <label className="field">
                            <span>Character name</span>
                            <input
                              required
                              name="name"
                              value={characterForm.name}
                              onChange={(event) =>
                                setCharacterForm((prev) => ({ ...prev, name: event.target.value }))
                              }
                              placeholder="e.g. Columbina"
                            />
                          </label>
                          <CharacterConstellationFields
                            currentValue={characterForm.currentConstellations}
                            targetValue={characterForm.constellations}
                            onCurrentChange={(currentConstellations) =>
                              setCharacterForm((prev) => ({ ...prev, currentConstellations }))
                            }
                            onTargetChange={(constellations) =>
                              setCharacterForm((prev) => ({ ...prev, constellations }))
                            }
                            compact
                          />
                          <VersionPicker
                            key={`existing-character-${editingCharacter?.id ?? 'new'}-${characterFormResetKey}`}
                            name="releaseVersion"
                            label="Expected version"
                            helperText="Optional note for this character’s banner."
                            initialValue={characterForm.releaseVersion}
                            compact
                            onValueChange={(releaseVersion) =>
                              setCharacterForm((prev) => ({ ...prev, releaseVersion }))
                            }
                          />
                        </div>

                        {characterError && (
                          <p
                            role="alert"
                            className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                          >
                            {characterError}
                          </p>
                        )}

                        <div className="mt-4 flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={resetCharacterEditor}
                            className="h-9 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-muted-foreground hover:bg-muted"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={isSavingCharacter || isCharacterFormInvalid || !characterForm.name.trim()}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {editingCharacter ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
                            {isSavingCharacter ? 'Saving...' : editingCharacter ? 'Save changes' : 'Add character'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {showGoalForm && (
        <GoalForm
          goal={editingGoal}
          isSaving={isSavingGoal}
          error={goalFormError}
          onClose={() => {
            if (isSavingGoal) return
            setShowGoalForm(false)
            setEditingGoal(null)
            setGoalFormError('')
          }}
          onSubmit={saveGoal}
        />
      )}

      {/* Confirm Goal Deletion Modal */}
      {goalPendingDelete && (
        <AppDialog
          ariaLabel={`Delete goal ${goalPendingDelete.name}`}
          onClose={() => {
            if (!isDeletingGoal) {
              setGoalPendingDelete(null)
              setDeleteGoalError('')
            }
          }}
        >
          <div className="mx-auto my-auto w-full max-w-md rounded-2xl border border-destructive/40 bg-card p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-destructive/15 text-destructive">
                <AlertTriangle className="size-5" />
              </span>
              <div>
                <p className="eyebrow text-destructive">Delete goal</p>
                <h2 className="mt-1 font-display text-xl font-bold">Remove “{goalPendingDelete.name}”?</h2>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              <p className="text-sm leading-relaxed text-muted-foreground">
                This permanently deletes this goal, its {goalPendingDelete.characters.length} tracked character
                {goalPendingDelete.characters.length === 1 ? '' : 's'}. Your shared logbook entries will be kept.
                This cannot be undone.
              </p>

              {deleteGoalError && (
                <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {deleteGoalError}
                </p>
              )}

              <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-col-reverse gap-2 border-t border-border bg-card px-6 py-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isDeletingGoal}
                  onClick={() => {
                    setGoalPendingDelete(null)
                    setDeleteGoalError('')
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-dialog-danger="true"
                  disabled={isDeletingGoal}
                  onClick={confirmDeleteGoal}
                >
                  {isDeletingGoal ? 'Deleting...' : 'Delete goal'}
                </button>
              </div>
            </div>
          </div>
        </AppDialog>
      )}
    </main>
  )
}

function GoalCard({
  goal,
  selected,
  onSelect,
}: {
  goal: Goal
  selected: boolean
  onSelect: () => void
}) {
  const meta = getStatusMeta(goal.status)
  const StatusIcon = goal.status === 'active' ? Flag : goal.status === 'completed' ? CheckCircle2 : Archive

  const rosterParts: string[] = []
  if (goal.characters.length > 0) {
    rosterParts.push(`${goal.characters.length} ${goal.characters.length === 1 ? 'char' : 'chars'}`)
  }
  if (goal.targetWeaponCopies > 0) {
    rosterParts.push(`${goal.targetWeaponCopies} × weapon`)
  }
  const rosterLabel = rosterParts.length > 0 ? rosterParts.join(' · ') : 'Manual target'

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`Select ${goal.name}`}
      aria-pressed={selected}
      className={`panel block w-full p-4 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
        selected
          ? 'border-accent/60 bg-accent/[0.06] shadow-[0_10px_28px_rgba(239,175,255,0.1)]'
          : 'border-border/80 bg-card/60 hover:border-border hover:bg-card'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={`size-2 shrink-0 rounded-full ${meta.dotClass}`} />
            <span className="truncate font-display text-base font-bold text-foreground" title={goal.name}>
              {goal.name}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-foreground">
              <WishAmount value={goal.targetWishes} iconClassName="size-3.5" gapClassName="gap-1" />
            </span>
            {goal.targetVersion && (
              <span className="text-muted-foreground">v{goal.targetVersion}</span>
            )}
            <span className="text-muted-foreground">{rosterLabel}</span>
          </div>
        </div>

        <StatusIcon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${meta.iconClass}`} />
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-border/50 pt-2.5 text-[11px]">
        <span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${meta.badgeClass}`}>
          {meta.label}
        </span>
        <span className={`font-semibold ${selected ? 'text-accent' : 'text-muted-foreground'}`}>
          {selected ? 'Selected' : 'View →'}
        </span>
      </div>
    </button>
  )
}

function GoalForm({
  goal,
  isSaving,
  error,
  onClose,
  onSubmit,
}: {
  goal: Goal | null
  isSaving: boolean
  error: string
  onClose: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  const [initialBudget] = useState(() => detectInitialBudget(goal))

  const [characters, setCharacters] = useState<DraftCharacter[]>(
    () =>
      goal?.characters.map((character) => ({
        name: character.name,
        currentConstellations: character.currentConstellations === null ? '' : String(character.currentConstellations),
        constellations: String(character.constellations),
        releaseVersion: character.releaseVersion ?? '',
      })) ?? [],
  )
  const [draft, setDraft] = useState<DraftCharacter>(EMPTY_CHARACTER)
  const [editingDraftIndex, setEditingDraftIndex] = useState<number | null>(null)
  const [draftResetKey, setDraftResetKey] = useState(0)

  const [weaponCopies, setWeaponCopies] = useState(String(goal?.targetWeaponCopies ?? 0))
  const [weaponName, setWeaponName] = useState(goal?.targetWeaponName ?? '')
  const [weaponExpanded, setWeaponExpanded] = useState(
    () => Boolean((goal?.targetWeaponCopies ?? 0) > 0 || goal?.targetWeaponName),
  )

  const [budgetMode, setBudgetMode] = useState<'auto' | 'manual'>(initialBudget.mode)
  const [safetyTier, setSafetyTier] = useState<SafetyTier>(initialBudget.tier)
  const [manualWishes, setManualWishes] = useState(initialBudget.manual)

  const totalCharacterCopies = useMemo(
    () =>
      characters.reduce(
        (total, character) =>
          total +
          getCharacterCopiesRequired(
            Number(character.constellations),
            character.currentConstellations === '' ? null : Number(character.currentConstellations),
          ),
        0,
      ),
    [characters],
  )
  const parsedWeaponCopies = Math.max(0, Math.floor(Number(weaponCopies) || 0))

  const tierTargets = useMemo(
    () => computeTierTargets(totalCharacterCopies, parsedWeaponCopies),
    [totalCharacterCopies, parsedWeaponCopies],
  )

  const effectiveTargetWishes =
    budgetMode === 'auto'
      ? tierTargets
        ? String(tierTargets[safetyTier])
        : ''
      : manualWishes.trim()

  const parsedTargetNumber = Number(effectiveTargetWishes)
  const hasValidTarget = Number.isFinite(parsedTargetNumber) && parsedTargetNumber > 0

  const isDraftTargetInvalid =
    draft.currentConstellations !== '' && Number(draft.constellations) <= Number(draft.currentConstellations)

  const hasWeaponNameWithoutCopies = weaponName.trim().length > 0 && parsedWeaponCopies === 0
  const hasUnaddedDraft = draft.name.trim().length > 0

  function resetDraft() {
    setDraft(EMPTY_CHARACTER)
    setEditingDraftIndex(null)
    setDraftResetKey((prev) => prev + 1)
  }

  function saveDraftCharacter() {
    const trimmedName = draft.name.trim()
    if (!trimmedName || isDraftTargetInvalid) return
    const normalized: DraftCharacter = { ...draft, name: trimmedName }
    if (editingDraftIndex !== null) {
      setCharacters((prev) => prev.map((item, idx) => (idx === editingDraftIndex ? normalized : item)))
    } else {
      setCharacters((prev) => [...prev, normalized])
    }
    resetDraft()
  }

  function startEditDraft(index: number) {
    setDraft(characters[index])
    setEditingDraftIndex(index)
    setDraftResetKey((prev) => prev + 1)
  }

  function removeDraftCharacter(index: number) {
    setCharacters((prev) => prev.filter((_, itemIndex) => itemIndex !== index))
    if (editingDraftIndex === index) {
      resetDraft()
    } else if (editingDraftIndex !== null && index < editingDraftIndex) {
      setEditingDraftIndex(editingDraftIndex - 1)
    }
  }

  return (
    <AppDialog ariaLabel={goal ? `Edit goal ${goal.name}` : 'New goal'} onClose={onClose}>
      <div className="mx-auto my-auto w-full max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div>
          <p className="eyebrow">{goal ? 'Edit goal' : 'New goal'}</p>
          <h2 className="mt-1 font-display text-2xl font-bold">{goal ? 'Update your goal' : 'Create a new goal'}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Give it a name, optionally add characters or a weapon, and pick how the wish target is set.
          </p>
        </div>

        <form onSubmit={onSubmit} className="mt-5 grid gap-6">
          <input type="hidden" name="characters" value={JSON.stringify(characters)} />
          <input type="hidden" name="targetWishes" value={effectiveTargetWishes} />
          <input type="hidden" name="targetWeaponCopies" value={String(parsedWeaponCopies)} />

          {/* STEP 1: BASICS */}
          <section className="grid gap-3">
            <p className="eyebrow">1 · Basics</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="field">
                <span>Goal name</span>
                <input
                  required
                  name="name"
                  defaultValue={goal?.name ?? ''}
                  placeholder="e.g. Tsaritsa C2 + R1"
                />
              </label>
              <VersionPicker
                name="targetVersion"
                label="Target version"
                helperText="Used for the countdown on your Dashboard."
                wholeVersion
                initialValue={goal?.targetVersion ?? ''}
                compact
              />
            </div>
          </section>

          {/* STEP 2: TARGETS */}
          <section className="grid gap-4 border-t border-border/70 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="eyebrow">2 · Pull Targets</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Optional — add characters or a weapon to auto-calculate your wish budget.
                </p>
              </div>
              {totalCharacterCopies > 0 && (
                <span className="rounded-full bg-accent/12 px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                  {totalCharacterCopies} char {totalCharacterCopies === 1 ? 'copy' : 'copies'}
                </span>
              )}
            </div>

            {/* Added Characters List */}
            {characters.length > 0 && (
              <ul className="grid max-h-44 gap-2 overflow-y-auto pr-1">
                {characters.map((character, index) => {
                  const copies = getCharacterCopiesRequired(
                    Number(character.constellations),
                    character.currentConstellations === '' ? null : Number(character.currentConstellations),
                  )
                  const isEditingThis = editingDraftIndex === index
                  return (
                    <li
                      key={`${character.name}-${index}`}
                      className={`flex min-w-0 items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                        isEditingThis ? 'border-accent/50 bg-accent/[0.06]' : 'border-border/70 bg-muted/25'
                      }`}
                    >
                      <div className="min-w-0 text-sm">
                        <span className="font-semibold text-foreground">{character.name}</span>
                        <span className="text-muted-foreground">
                          {' · '}
                          {character.currentConstellations === '' ? 'Not owned' : `C${character.currentConstellations}`}
                          {' → '}C{character.constellations}
                        </span>
                        <span className="ml-2 text-xs font-semibold text-accent">
                          {copies} {copies === 1 ? 'copy' : 'copies'}
                        </span>
                        {character.releaseVersion && (
                          <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            {character.releaseVersion}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => startEditDraft(index)}
                          aria-label={`Edit ${character.name}`}
                          className="icon-button size-7"
                        >
                          <Pencil className="size-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeDraftCharacter(index)}
                          aria-label={`Remove ${character.name}`}
                          className="icon-button size-7 hover:text-destructive"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}

            {/* Add / Edit Draft Character */}
            <div className="grid gap-3 rounded-xl border border-border/70 bg-background/35 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  {editingDraftIndex !== null ? 'Edit character in goal' : 'Add a character'}
                </span>
                {editingDraftIndex !== null && (
                  <button
                    type="button"
                    onClick={resetDraft}
                    className="text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    Cancel edit
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="field sm:col-span-2">
                  <span>Character name</span>
                  <input
                    value={draft.name}
                    onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
                    placeholder="e.g. Tsaritsa"
                  />
                </label>
                <div className="min-w-0 sm:col-span-2">
                  <CharacterConstellationFields
                    currentValue={draft.currentConstellations}
                    targetValue={draft.constellations}
                    onCurrentChange={(currentConstellations) =>
                      setDraft((prev) => ({ ...prev, currentConstellations }))
                    }
                    onTargetChange={(constellations) =>
                      setDraft((prev) => ({ ...prev, constellations }))
                    }
                    compact
                  />
                </div>
                <VersionPicker
                  key={`draft-character-${editingDraftIndex ?? 'new'}-${draftResetKey}`}
                  name="draftReleaseVersion"
                  label="Expected version"
                  helperText="Optional note for their banner."
                  initialValue={draft.releaseVersion}
                  compact
                  onValueChange={(releaseVersion) =>
                    setDraft((prev) => ({ ...prev, releaseVersion }))
                  }
                />
                <button
                  type="button"
                  onClick={saveDraftCharacter}
                  disabled={!draft.name.trim() || isDraftTargetInvalid}
                  className="inline-flex h-10 items-center justify-center gap-1.5 self-start rounded-lg border border-border bg-secondary px-3 text-xs font-semibold hover:bg-secondary/80 disabled:cursor-not-allowed disabled:opacity-50 sm:mt-[22px]"
                >
                  {editingDraftIndex !== null ? <Check className="size-4" /> : <Plus className="size-4" />}
                  {editingDraftIndex !== null ? 'Update character' : 'Add character'}
                </button>
              </div>
            </div>

            {/* Collapsible Optional Weapon */}
            <div className="rounded-xl border border-border/70 bg-background/25">
              <button
                type="button"
                aria-expanded={weaponExpanded}
                onClick={() => setWeaponExpanded((prev) => !prev)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs font-semibold hover:bg-muted/20"
              >
                <span className="flex items-center gap-2">
                  <Sword className="size-3.5 text-accent-secondary" />
                  <span>Weapon target</span>
                  <span className="font-normal text-muted-foreground">
                    {parsedWeaponCopies > 0
                      ? `(${parsedWeaponCopies} × ${weaponName.trim() || 'weapon'})`
                      : '(optional)'}
                  </span>
                </span>
                <ChevronDown
                  className={`size-4 text-muted-foreground transition-transform ${weaponExpanded ? 'rotate-180' : ''}`}
                />
              </button>

              {weaponExpanded && (
                <div className="grid gap-3 border-t border-border/60 p-4 sm:grid-cols-2">
                  <label className="field">
                    <span>Weapon name</span>
                    <input
                      name="targetWeaponName"
                      value={weaponName}
                      onChange={(event) => setWeaponName(event.target.value)}
                      placeholder="Leave blank if none"
                    />
                  </label>
                  <label className="field">
                    <span>Copies desired</span>
                    <input
                      min="0"
                      type="number"
                      value={weaponCopies}
                      onChange={(event) => setWeaponCopies(event.target.value)}
                    />
                  </label>
                  {hasWeaponNameWithoutCopies && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 sm:col-span-2">
                      <span>Copies is 0, so this weapon won’t count in your wish target yet.</span>
                      <button
                        type="button"
                        onClick={() => setWeaponCopies('1')}
                        className="font-semibold underline hover:text-amber-100"
                      >
                        Set to 1 copy
                      </button>
                    </div>
                  )}
                </div>
              )}
              {!weaponExpanded && (
                <input type="hidden" name="targetWeaponName" value={weaponName} />
              )}
            </div>
          </section>

          {/* STEP 3: WISH BUDGET */}
          <section className="grid gap-3 border-t border-border/70 pt-5">
            <div>
              <p className="eyebrow">3 · Wish Target</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Pick an automatic safety tier or enter your own wish goal.
              </p>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                aria-pressed={budgetMode === 'auto'}
                onClick={() => setBudgetMode('auto')}
                className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                  budgetMode === 'auto'
                    ? 'border-accent bg-accent/12 text-foreground'
                    : 'border-border bg-background text-muted-foreground hover:bg-muted/50'
                }`}
              >
                <span className="block text-sm font-semibold">Auto-calculate</span>
                <span className="block text-[11px] font-normal text-muted-foreground">
                  From characters & weapon above
                </span>
              </button>
              <button
                type="button"
                aria-pressed={budgetMode === 'manual'}
                onClick={() => {
                  if (!manualWishes && tierTargets) setManualWishes(String(tierTargets[safetyTier]))
                  setBudgetMode('manual')
                }}
                className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                  budgetMode === 'manual'
                    ? 'border-accent bg-accent/12 text-foreground'
                    : 'border-border bg-background text-muted-foreground hover:bg-muted/50'
                }`}
              >
                <span className="block text-sm font-semibold">Manual target</span>
                <span className="block text-[11px] font-normal text-muted-foreground">
                  Type a custom wish number
                </span>
              </button>
            </div>

            {budgetMode === 'auto' ? (
              tierTargets ? (
                <>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <TierButton
                      active={safetyTier === 'average'}
                      onClick={() => setSafetyTier('average')}
                      label="Average"
                      value={tierTargets.average}
                      sublabel="~50% chance"
                    />
                    <TierButton
                      active={safetyTier === 'p80'}
                      onClick={() => setSafetyTier('p80')}
                      label="Recommended · P80"
                      value={tierTargets.p80}
                      sublabel="80% chance"
                      accent
                    />
                    <TierButton
                      active={safetyTier === 'worst'}
                      onClick={() => setSafetyTier('worst')}
                      label="Max possible"
                      value={tierTargets.worst}
                      sublabel="100% hard pity"
                    />
                  </div>
                  <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
                    <Info className="mt-0.5 size-3.5 shrink-0 text-accent-secondary" />
                    <span>
                      Calculated from 0 pity using standard rates. Your Dashboard adjusts odds using your live pity and custom Settings rates.
                    </span>
                  </p>
                </>
              ) : (
                <p className="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted-foreground">
                  Add at least one character or weapon copy above to compute an automatic target, or switch to Manual target.
                </p>
              )
            ) : (
              <label className="field">
                <span>Custom wish target</span>
                <input
                  required
                  min="1"
                  type="number"
                  value={manualWishes}
                  onChange={(event) => setManualWishes(event.target.value)}
                  placeholder="e.g. 180"
                />
              </label>
            )}
          </section>

          {hasUnaddedDraft && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-200"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                <strong>“{draft.name.trim()}”</strong> isn’t added yet — click{' '}
                <strong>{editingDraftIndex !== null ? 'Update character' : 'Add character'}</strong> above if you want it included.
              </span>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-col-reverse gap-3 border-t border-border bg-card/95 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              {hasValidTarget ? (
                <>
                  <span>Target:</span>
                  <span className="font-semibold text-foreground">
                    <WishAmount
                      value={numberFormatter.format(Math.round(parsedTargetNumber))}
                      iconClassName="size-3.5"
                      gapClassName="gap-1"
                    />
                  </span>
                </>
              ) : (
                'Set a wish target greater than 0 to save'
              )}
            </span>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" disabled={isSaving} onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                data-dialog-primary="true"
                disabled={isSaving || !hasValidTarget}
              >
                {isSaving ? 'Saving...' : goal ? 'Save changes' : 'Create goal'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </AppDialog>
  )
}

function TierButton({
  active,
  onClick,
  label,
  value,
  sublabel,
  accent = false,
}: {
  active: boolean
  onClick: () => void
  label: string
  value: number
  sublabel: string
  accent?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-xl border p-3.5 text-left transition-colors ${
        active
          ? 'border-accent bg-accent/12 text-foreground'
          : 'border-border bg-background text-muted-foreground hover:bg-muted/50'
      }`}
    >
      <span className={`block text-xs font-semibold ${accent ? 'text-accent' : ''}`}>{label}</span>
      <span className="mt-1.5 block font-display text-xl font-bold text-foreground">
        <WishAmount value={value} iconClassName="size-4" gapClassName="gap-1" />
      </span>
      <span className="mt-0.5 block text-[11px] text-muted-foreground">{sublabel}</span>
    </button>
  )
}

function VersionPicker({
  name,
  label,
  helperText,
  initialValue,
  wholeVersion = false,
  compact = false,
  onValueChange,
}: {
  name: string
  label: string
  helperText?: string
  initialValue: string
  wholeVersion?: boolean
  compact?: boolean
  onValueChange?: (value: string) => void
}) {
  const activeVersion = useMemo(() => getEffectiveCurrentVersion(), [])
  const versionOptions = useMemo(() => getVersionOptions(), [])
  const wholeVersionOptions = useMemo(
    () => [...new Set(versionOptions.map((version) => version.version))],
    [versionOptions],
  )
  const options = useMemo(
    () => (wholeVersion ? wholeVersionOptions : versionOptions.map((version) => getVersionLabel(version))),
    [wholeVersion, wholeVersionOptions, versionOptions],
  )

  const [value, setValue] = useState(() =>
    options.includes(initialValue) ? initialValue : initialValue ? 'custom' : '',
  )
  const [customValue, setCustomValue] = useState(() =>
    options.includes(initialValue) || !initialValue ? '' : initialValue,
  )
  const lastEmittedRef = useRef(initialValue)
  const selectedValue = value === 'custom' ? customValue.trim() : value

  useEffect(() => {
    if (initialValue === lastEmittedRef.current) return
    lastEmittedRef.current = initialValue
    const nextIsKnown = options.includes(initialValue)
    setValue(nextIsKnown ? initialValue : initialValue ? 'custom' : '')
    setCustomValue(nextIsKnown || !initialValue ? '' : initialValue)
  }, [initialValue, options])

  function emit(nextOutput: string) {
    lastEmittedRef.current = nextOutput
    onValueChange?.(nextOutput)
  }

  function updateValue(nextValue: string) {
    setValue(nextValue)
    emit(nextValue === 'custom' ? customValue : nextValue)
  }

  return (
    <label className={`field ${compact ? 'min-w-0' : ''}`}>
      <span>
        {label}
        <span className="font-normal text-muted-foreground"> (optional)</span>
      </span>
      <select
        value={value}
        onChange={(event) => updateValue(event.target.value)}
        className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
      >
        <option value="">Unknown</option>
        {wholeVersion
          ? wholeVersionOptions.map((version) => (
              <option key={version} value={version}>
                {version}
                {version === activeVersion.version ? ' · Current' : ''}
              </option>
            ))
          : versionOptions.map((version) => (
              <option key={version.id} value={getVersionLabel(version)}>
                {getVersionLabel(version)}
                {version.id === activeVersion.id ? ' · Current' : ''}
              </option>
            ))}
        <option value="custom">Custom version</option>
      </select>
      <input type="hidden" name={name} value={selectedValue} />
      {value === 'custom' && (
        <input
          value={customValue}
          onChange={(event) => {
            setCustomValue(event.target.value)
            emit(event.target.value)
          }}
          placeholder="e.g. 7.7 Phase 1"
          className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
      )}
      {helperText && (
        <span className="text-[11px] font-normal leading-relaxed text-muted-foreground">
          {helperText}
        </span>
      )}
    </label>
  )
}