'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Archive, Check, Flag, Pencil, Plus, Star, Trash2, UserRound, X } from 'lucide-react'
import { notifySidebarDataChanged, SIDEBAR_DATA_CHANGED_EVENT } from '@/components/sidebar'
import { AppDialog } from '@/components/app-dialog'
import { CharacterConstellationFields } from '@/components/character-constellation-fields'
import { calculateCharacterWishEstimate } from '@/lib/calculations'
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

const emptyCharacter = { name: '', currentConstellations: '', constellations: '0', releaseVersion: '' }

function getVersionOptions() {
  return [...gameVersions].sort((left, right) => {
    const leftStatus = getVersionStatus(left)
    const rightStatus = getVersionStatus(right)
    const order = { upcoming: 0, current: 1, past: 2 }
    return order[leftStatus] - order[rightStatus] || right.startsOn.localeCompare(left.startsOn)
  })
}

export default function GoalsPage() {
  const [goals, setGoals] = useState<Goal[]>([])
  const [selectedGoal, setSelectedGoal] = useState<Goal | null>(null)
  const [showGoalForm, setShowGoalForm] = useState(false)
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null)
  const [characterForm, setCharacterForm] = useState(emptyCharacter)
  const [editingCharacter, setEditingCharacter] = useState<Character | null>(null)
  const [isSavingGoal, setIsSavingGoal] = useState(false)
  const [isSavingCharacter, setIsSavingCharacter] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  async function loadGoals() {
    const nextGoals = await fetchJson<Goal[]>('/api/goals', 'Could not load goals.')
    setGoals(nextGoals)
    setSelectedGoal((current) => nextGoals.find((goal) => goal.id === current?.id) ?? nextGoals[0] ?? null)
  }

  function selectGoal(goal: Goal) {
    if (goal.id !== selectedGoal?.id) {
      setEditingCharacter(null)
      setCharacterForm(emptyCharacter)
    }
    setSelectedGoal(goal)
  }

  useEffect(() => {
    function refreshGoals() {
      loadGoals().catch((loadError: Error) => setError(loadError.message)).finally(() => setLoading(false))
    }

    refreshGoals()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, refreshGoals)
    return () => window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, refreshGoals)
  }, [])

  async function saveGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSavingGoal) return
    const form = new FormData(event.currentTarget)
    const body = {
      name: String(form.get('name') ?? ''),
      targetWishes: Number(form.get('targetWishes')),
      targetWeaponCopies: Number(form.get('targetWeaponCopies') ?? 0),
      targetWeaponName: String(form.get('targetWeaponName') ?? '').trim() || null,
      targetVersion: String(form.get('targetVersion') ?? '').trim() || null,
      characters: JSON.parse(String(form.get('characters') ?? '[]')),
    }
    setIsSavingGoal(true)
    setError('')
    try {
      const response = await fetch(editingGoal ? `/api/goals?id=${editingGoal.id}` : '/api/goals', {
        method: editingGoal ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null
        setError(result?.error ?? 'Could not save the goal.')
        return
      }
      notifySidebarDataChanged()
      setShowGoalForm(false)
      setEditingGoal(null)
      await loadGoals()
    } catch {
      setError('Could not reach the server. Please try again.')
    } finally {
      setIsSavingGoal(false)
    }
  }

  async function activateGoal(goal: Goal) {
    try {
      const response = await fetch(`/api/goals?id=${goal.id}`, { method: 'PATCH' })
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null
        setError(result?.error ?? 'Could not activate the goal.')
        return
      }
      notifySidebarDataChanged()
      await loadGoals()
    } catch {
      setError('Could not reach the server. Please try again.')
    }
  }

  async function deleteGoal(goal: Goal) {
    if (!window.confirm(`Delete the goal “${goal.name}” and its log entries?`)) return
    try {
      const response = await fetch(`/api/goals?id=${goal.id}`, { method: 'DELETE' })
      if (!response.ok) {
        setError('Could not delete the goal.')
        return
      }
      if (selectedGoal?.id === goal.id) {
        setEditingCharacter(null)
        setCharacterForm(emptyCharacter)
      }
      notifySidebarDataChanged()
      await loadGoals()
    } catch {
      setError('Could not reach the server. Please try again.')
    }
  }

  async function saveCharacter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedGoal || isSavingCharacter) return
    const form = new FormData(event.currentTarget)
    const body = {
      name: String(form.get('name') ?? ''),
      currentConstellations: form.has('currentConstellations')
        ? String(form.get('currentConstellations') ?? '') === '' ? null : Number(form.get('currentConstellations'))
        : editingCharacter?.currentConstellations ?? null,
      constellations: Number(form.get('constellations')),
      releaseVersion: String(form.get('releaseVersion') ?? '').trim() || null,
    }
    setIsSavingCharacter(true)
    setError('')
    try {
      const response = await fetch(editingCharacter ? `/api/characters?id=${editingCharacter.id}` : '/api/characters', {
        method: editingCharacter ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingCharacter ? body : { ...body, goalId: selectedGoal.id }),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null
        setError(result?.error ?? 'Could not save the character.')
        return
      }
      notifySidebarDataChanged()
      setCharacterForm(emptyCharacter)
      setEditingCharacter(null)
      await loadGoals()
    } catch {
      setError('Could not reach the server. Please try again.')
    } finally {
      setIsSavingCharacter(false)
    }
  }

  async function deleteCharacter(character: Character) {
    setError('')
    try {
      const response = await fetch(`/api/characters?id=${character.id}`, { method: 'DELETE' })
      if (!response.ok) {
        setError('Could not delete the character.')
        return
      }
      if (editingCharacter?.id === character.id) {
        setEditingCharacter(null)
        setCharacterForm(emptyCharacter)
      }
      notifySidebarDataChanged()
      await loadGoals()
    } catch {
      setError('Could not reach the server. Please try again.')
    }
  }

  if (loading) return <main className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">Loading your goals...</main>

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen w-full pb-24 lg:pb-0">
        <section className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-12 lg:py-10">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div><p className="eyebrow">Savings setup</p><h1 className="mt-2 font-display text-4xl font-semibold tracking-tight">Goal workspace</h1><p className="mt-2 max-w-xl text-sm text-muted-foreground">Choose a goal to review its target, banner state, and tracked characters. Only one goal can be active at a time.</p></div>
            <button onClick={() => { setEditingGoal(null); setShowGoalForm(true) }} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-medium text-primary-foreground shadow-sm hover:-translate-y-0.5"><Plus className="size-4" /> New goal</button>
          </header>

          {error && !showGoalForm && <div className="mt-6 flex items-center justify-between rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive"><span>{error}</span><button onClick={() => setError('')} aria-label="Close"><X className="size-4" /></button></div>}

          {goals.length === 0 ? <section className="panel mt-8 px-6 py-16 text-center"><div className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent/10 text-accent"><Flag className="size-6" /></div><h2 className="mt-5 font-display text-2xl font-semibold">No goals yet</h2><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Create a goal to start collecting log entries and tracking the characters you want.</p><button onClick={() => setShowGoalForm(true)} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-medium text-primary-foreground"><Plus className="size-4" /> Create your first goal</button></section> : <div className="mt-8 grid gap-5 xl:grid-cols-[minmax(300px,0.85fr)_minmax(0,1.6fr)]">
            <section className="grid content-start gap-3">
              {goals.map((goal) => <GoalCard key={goal.id} goal={goal} selected={selectedGoal?.id === goal.id} onSelect={() => selectGoal(goal)} onEdit={() => { setEditingGoal(goal); setShowGoalForm(true) }} onActivate={() => activateGoal(goal)} onDelete={() => deleteGoal(goal)} />)}
            </section>
            {selectedGoal && <section className="panel h-fit p-6 sm:p-7"><div className="flex items-start justify-between gap-4"><div><p className="eyebrow">Characters in this goal</p><h2 className="mt-2 font-display text-2xl font-semibold">{selectedGoal.name}</h2><p className="mt-2 text-sm text-muted-foreground">Set current ownership and desired constellation.</p></div><UserRound className="size-5 text-accent" /></div><div className="mt-6 flex flex-col gap-3">{selectedGoal.characters.map((character) => <div key={character.id} className="rounded-xl border border-border bg-muted/30 p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-medium">{character.name}</p><p className="mt-1 text-xs text-muted-foreground">{character.currentConstellations === null ? 'Not owned' : `C${character.currentConstellations}`} → C{character.constellations} · {character.releaseVersion || 'Unknown version'}</p></div><div className="flex gap-1"><button onClick={() => { setEditingCharacter(character); setCharacterForm({ name: character.name, currentConstellations: character.currentConstellations === null ? '' : String(character.currentConstellations), constellations: String(character.constellations), releaseVersion: character.releaseVersion ?? '' }) }} aria-label={`Edit ${character.name}`} className="icon-button size-8"><Pencil className="size-3.5" /></button><button onClick={() => deleteCharacter(character)} aria-label={`Delete ${character.name}`} className="icon-button size-8 hover:text-destructive"><Trash2 className="size-3.5" /></button></div></div></div>)}{selectedGoal.characters.length === 0 && <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">No characters added yet.</div>}</div><form onSubmit={saveCharacter} className="mt-6 border-t border-border pt-6"><p className="text-sm font-semibold">{editingCharacter ? 'Edit character' : 'Add character'}</p><div className="mt-4 grid gap-3"><label className="field"><span>Character</span><input required name="name" value={characterForm.name} onChange={(event) => setCharacterForm({ ...characterForm, name: event.target.value })} placeholder="e.g. Columbina" /></label><CharacterConstellationFields currentValue={characterForm.currentConstellations} targetValue={characterForm.constellations} onCurrentChange={(currentConstellations) => setCharacterForm({ ...characterForm, currentConstellations })} onTargetChange={(constellations) => setCharacterForm({ ...characterForm, constellations })} compact /><VersionPicker key={`existing-character-${editingCharacter?.id ?? 'new'}`} name="releaseVersion" label="Version" initialValue={characterForm.releaseVersion} compact onValueChange={(value) => setCharacterForm({ ...characterForm, releaseVersion: value })} /></div><div className="mt-4 flex justify-end gap-2">{editingCharacter && <button type="button" onClick={() => { setEditingCharacter(null); setCharacterForm(emptyCharacter) }} className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted">Cancel</button>}<button type="submit" disabled={isSavingCharacter} className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">{isSavingCharacter ? 'Saving...' : editingCharacter ? 'Save changes' : 'Add character'}</button></div></form></section>}
          </div>}
        </section>
      </div>
      {showGoalForm && <GoalForm goal={editingGoal} isSaving={isSavingGoal} error={error} onClose={() => { setShowGoalForm(false); setEditingGoal(null); setError('') }} onSubmit={saveGoal} />}
    </main>
  )
}

function GoalCard({ goal, selected, onSelect, onEdit, onActivate, onDelete }: { goal: Goal; selected: boolean; onSelect: () => void; onEdit: () => void; onActivate: () => void; onDelete: () => void }) {
  return (
    <article className={`panel p-5 transition-all hover:-translate-y-0.5 ${selected ? 'border-accent/60 shadow-[0_12px_35px_rgba(239,175,255,0.12)]' : ''}`}>
      <button
        type="button"
        onClick={onSelect}
        aria-label={`Select ${goal.name}`}
        aria-pressed={selected}
        className="block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <span className="flex items-start justify-between gap-4">
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2">
              <span role="heading" aria-level={2} title={goal.name} className="line-clamp-2 min-w-0 max-w-full break-words font-display text-xl font-semibold">{goal.name}</span>
              <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${goal.status === 'active' ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground'}`}>
                {goal.status === 'active' ? 'Active' : goal.status === 'completed' ? 'Completed' : 'Archived'}
              </span>
            </span>
            <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>{goal.targetWishes} target wishes</span>
              <span className="line-clamp-2 min-w-0 max-w-full">{goal.targetVersion ? `Target ${goal.targetVersion}` : 'No target version'}</span>
              {goal.targetWeaponCopies > 0 && <span className="line-clamp-2 min-w-0 max-w-full">{goal.targetWeaponCopies} × {goal.targetWeaponName || 'weapon'}</span>}
            </span>
          </span>
          <Flag aria-hidden="true" className={`size-5 shrink-0 ${goal.status === 'active' ? 'text-accent' : 'text-muted-foreground'}`} />
        </span>
        <span className="mt-5 flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
          <span>{goal.characters.length === 0 ? 'No characters tracked' : `${goal.characters.length} character${goal.characters.length === 1 ? '' : 's'} tracked`}</span>
          <span className="font-medium text-accent">Select to manage</span>
        </span>
      </button>
      <div className="mt-4 flex justify-end gap-1">
        <button type="button" onClick={onEdit} aria-label={`Edit ${goal.name}`} className="icon-button size-8"><Pencil className="size-3.5" /></button>
        {goal.status !== 'active' && <button type="button" onClick={onActivate} aria-label={`Activate ${goal.name}`} className="icon-button size-8 text-accent"><Check className="size-3.5" /></button>}
        <button type="button" onClick={onDelete} aria-label={`Delete ${goal.name}`} className="icon-button size-8 hover:text-destructive"><Trash2 className="size-3.5" /></button>
      </div>
    </article>
  )
}

function GoalForm({ goal, isSaving, error, onClose, onSubmit }: { goal: Goal | null; isSaving: boolean; error: string; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const [characters, setCharacters] = useState(goal?.characters.map((character) => ({ name: character.name, currentConstellations: character.currentConstellations === null ? '' : String(character.currentConstellations), constellations: String(character.constellations), releaseVersion: character.releaseVersion ?? '' })) ?? [])
  const [draft, setDraft] = useState({ name: '', currentConstellations: '', constellations: '0', releaseVersion: '' })
  const [targetWishes, setTargetWishes] = useState(goal?.targetWishes ? String(goal.targetWishes) : '')
  const [targetEdited, setTargetEdited] = useState(Boolean(goal?.targetWishes))

  function addCharacter() {
    if (!draft.name.trim()) return
    const nextCharacters = [...characters, { ...draft, name: draft.name.trim() }]
    setCharacters(nextCharacters)
    if (!targetEdited) setTargetWishes(String(nextCharacters.reduce((total, character) => total + calculateCharacterWishEstimate(Number(character.constellations), character.currentConstellations === '' ? null : Number(character.currentConstellations)), 0)))
    setDraft({ name: '', currentConstellations: '', constellations: '0', releaseVersion: '' })
  }

  return (
    <AppDialog ariaLabel={goal ? `Edit goal ${goal.name}` : 'New goal'} onClose={onClose}>
      <div className="mx-auto my-auto w-full max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div>
          <div>
            <p className="eyebrow">{goal ? 'Edit goal' : 'New goal'}</p>
            <h2 className="mt-2 font-display text-2xl font-semibold">{goal ? 'Update your goal' : 'Set your goal'}</h2>
          </div>
        </div>
        <form onSubmit={onSubmit} className="mt-6 grid gap-6">
          <input type="hidden" name="characters" value={JSON.stringify(characters)} />
          <section className="grid gap-4">
            <p className="eyebrow">1 · Savings plan</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field sm:col-span-2"><span>Plan name</span><input required name="name" defaultValue={goal?.name ?? ''} placeholder="e.g. Columbina C3" /></label>
              <label className="field"><span>Savings target (wishes)</span><input required min="1" type="number" name="targetWishes" value={targetWishes} onChange={(event) => { setTargetEdited(true); setTargetWishes(event.target.value) }} /><span className="text-[11px] font-normal leading-relaxed text-muted-foreground">The number of wishes you want before pulling.</span></label>
              <VersionPicker name="targetVersion" label="Target version" initialValue={goal?.targetVersion ?? ''} />
            </div>
          </section>
          <section className="grid gap-4 border-t border-border pt-5">
            <p className="eyebrow">2 · Optional weapon target</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field"><span>Weapon name</span><input name="targetWeaponName" defaultValue={goal?.targetWeaponName ?? ''} placeholder="Leave empty if not needed" /></label>
              <label className="field"><span>Copies wanted</span><input min="0" type="number" name="targetWeaponCopies" defaultValue={goal?.targetWeaponCopies ?? 0} /></label>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">Leave this at zero if your plan is character-only.</p>
          </section>
          <section className="grid gap-4 border-t border-border pt-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="eyebrow">3 · Character targets</p>
                <p className="mt-1 text-xs text-muted-foreground">Add the characters and constellations this plan is for.</p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="field sm:col-span-2"><span>Character name</span><input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Name" /></label>
              <div className="min-w-0 sm:col-span-2">
                <CharacterConstellationFields currentValue={draft.currentConstellations} targetValue={draft.constellations} onCurrentChange={(currentConstellations) => setDraft({ ...draft, currentConstellations })} onTargetChange={(constellations) => setDraft({ ...draft, constellations })} compact />
              </div>
              <VersionPicker name="draftReleaseVersion" label="Version" initialValue={draft.releaseVersion} compact onValueChange={(value) => setDraft({ ...draft, releaseVersion: value })} />
              <button type="button" onClick={addCharacter} disabled={!draft.name.trim()} className="inline-flex h-10 items-center justify-center gap-2 self-end rounded-lg border border-border bg-secondary px-3 text-sm font-medium hover:bg-secondary/80 disabled:cursor-not-allowed disabled:opacity-50"><Plus className="size-4" /> Add character</button>
            </div>
            {characters.length > 0 && <ul className="grid max-h-48 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">{characters.map((character, index) => (
              <li key={`${character.name}-${index}`} className="flex min-w-0 items-start justify-between gap-3 border-b border-border/70 py-2">
                <div className="min-w-0"><p className="break-words text-sm font-medium">{character.name}</p><p className="mt-1 text-xs text-muted-foreground">{character.currentConstellations === '' ? 'Not owned' : `C${character.currentConstellations}`} → C{character.constellations} · {character.releaseVersion || 'Unknown version'} · {calculateCharacterWishEstimate(Number(character.constellations), character.currentConstellations === '' ? null : Number(character.currentConstellations))} wishes</p></div>
                <button type="button" onClick={() => { const nextCharacters = characters.filter((_, itemIndex) => itemIndex !== index); setCharacters(nextCharacters); if (!targetEdited) setTargetWishes(nextCharacters.length ? String(nextCharacters.reduce((total, item) => total + calculateCharacterWishEstimate(Number(item.constellations), item.currentConstellations === '' ? null : Number(item.currentConstellations)), 0)) : '') }} aria-label={`Delete ${character.name}`} className="icon-button size-8 shrink-0"><X className="size-3.5" /></button>
              </li>
            ))}</ul>}
          </section>
          {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-col-reverse gap-2 border-t border-border bg-card/95 px-6 py-4 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted">Cancel</button>
            <button type="submit" disabled={isSaving} className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">{isSaving ? 'Saving...' : goal ? 'Save changes' : 'Create goal'}</button>
          </div>
        </form>
      </div>
    </AppDialog>
  )
}

function VersionPicker({ name, label, initialValue, compact = false, onValueChange }: { name: string; label: string; initialValue: string; compact?: boolean; onValueChange?: (value: string) => void }) {
  const activeVersion = getEffectiveCurrentVersion()
  const versionOptions = getVersionOptions()
  const wholeVersionOptions = [...new Set(versionOptions.map((version) => version.version))]
  const wholeVersion = label === 'Target version'
  const options = wholeVersion ? wholeVersionOptions : versionOptions.map((version) => getVersionLabel(version))
  const isKnown = options.includes(initialValue)
  const [value, setValue] = useState(isKnown ? initialValue : initialValue ? 'custom' : '')
  const [customValue, setCustomValue] = useState(isKnown || !initialValue ? '' : initialValue)
  const selectedValue = value === 'custom' ? customValue : value

  useEffect(() => {
    const nextVersionOptions = getVersionOptions()
    const nextWholeVersionOptions = [...new Set(nextVersionOptions.map((version) => version.version))]
    const nextOptions = wholeVersion ? nextWholeVersionOptions : nextVersionOptions.map((version) => getVersionLabel(version))
    const nextIsKnown = nextOptions.includes(initialValue)
    setValue(nextIsKnown ? initialValue : initialValue ? 'custom' : '')
    setCustomValue(nextIsKnown || !initialValue ? '' : initialValue)
  }, [initialValue, wholeVersion])

  function updateValue(nextValue: string) {
    setValue(nextValue)
    const nextOutput = nextValue === 'custom' ? customValue : nextValue
    onValueChange?.(nextOutput)
  }

  return <label className={`field ${compact ? 'min-w-0' : ''}`}><span>{label}{!compact && <span className="font-normal text-muted-foreground"> (optional)</span>}</span><select value={value} onChange={(event) => updateValue(event.target.value)} className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"><option value="">Unknown</option>{wholeVersion ? wholeVersionOptions.map((version) => <option key={version} value={version}>{version}{version === activeVersion.version ? ' · Current' : ''}</option>) : versionOptions.map((version) => <option key={version.id} value={getVersionLabel(version)}>{getVersionLabel(version)}{version.id === activeVersion.id ? ' · Current' : ''}</option>)}<option value="custom">Custom version</option></select><input type="hidden" name={name} value={selectedValue} />{value === 'custom' && <input required value={customValue} onChange={(event) => { setCustomValue(event.target.value); onValueChange?.(event.target.value) }} placeholder="Enter a date or version" className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" />}</label>
}
