'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Archive, Check, Flag, Pencil, Plus, Star, Trash2, UserRound, X } from 'lucide-react'
import { notifySidebarDataChanged, Sidebar } from '@/components/sidebar'
import { calculateCharacterWishEstimate } from '@/lib/calculations'
import { currentVersion, gameVersions, getVersionLabel, getVersionStatus } from '@/lib/versions'

type Character = {
  id: number
  name: string
  constellations: number
  releaseVersion: string | null
}

type Goal = {
  id: number
  name: string
  targetWishes: number
  targetCharacterCopies: number
  targetVersion: string | null
  status: 'active' | 'archived' | 'completed'
  characters: Character[]
}

const emptyCharacter = { name: '', constellations: '0', releaseVersion: '' }

const versionOptions = [...gameVersions].sort((left, right) => {
  const leftStatus = getVersionStatus(left)
  const rightStatus = getVersionStatus(right)
  const order = { upcoming: 0, current: 1, past: 2 }
  return order[leftStatus] - order[rightStatus] || right.startsOn.localeCompare(left.startsOn)
})

const wholeVersionOptions = [...new Set(versionOptions.map((version) => version.version))]

export default function GoalsPage() {
  const [goals, setGoals] = useState<Goal[]>([])
  const [selectedGoal, setSelectedGoal] = useState<Goal | null>(null)
  const [showGoalForm, setShowGoalForm] = useState(false)
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null)
  const [characterForm, setCharacterForm] = useState(emptyCharacter)
  const [editingCharacter, setEditingCharacter] = useState<Character | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  async function loadGoals() {
    const response = await fetch('/api/goals')
    if (!response.ok) throw new Error('Could not load goals.')
    const nextGoals = await response.json() as Goal[]
    setGoals(nextGoals)
    setSelectedGoal((current) => nextGoals.find((goal) => goal.id === current?.id) ?? nextGoals[0] ?? null)
    notifySidebarDataChanged()
  }

  useEffect(() => {
    loadGoals().catch((loadError: Error) => setError(loadError.message)).finally(() => setLoading(false))
  }, [])

  async function saveGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body = {
      name: String(form.get('name') ?? ''),
      targetWishes: Number(form.get('targetWishes')),
      targetVersion: String(form.get('targetVersion') ?? '').trim() || null,
      characters: JSON.parse(String(form.get('characters') ?? '[]')),
    }
    const response = await fetch(editingGoal ? `/api/goals?id=${editingGoal.id}` : '/api/goals', {
      method: editingGoal ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!response.ok) {
      setError((await response.json()).error ?? 'Could not save the goal.')
      return
    }
    setShowGoalForm(false)
    setEditingGoal(null)
    await loadGoals()
  }

  async function activateGoal(goal: Goal) {
    const response = await fetch(`/api/goals?id=${goal.id}`, { method: 'PATCH' })
    if (!response.ok) {
      setError('Could not activate the goal.')
      return
    }
    await loadGoals()
  }

  async function deleteGoal(goal: Goal) {
    if (!window.confirm(`Delete the goal “${goal.name}” and its log entries?`)) return
    const response = await fetch(`/api/goals?id=${goal.id}`, { method: 'DELETE' })
    if (!response.ok) {
      setError('Could not delete the goal.')
      return
    }
    await loadGoals()
  }

  async function saveCharacter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedGoal) return
    const form = new FormData(event.currentTarget)
    const body = {
      name: String(form.get('name') ?? ''),
      constellations: Number(form.get('constellations')),
      releaseVersion: String(form.get('releaseVersion') ?? '').trim() || null,
    }
    const response = await fetch(editingCharacter ? `/api/characters?id=${editingCharacter.id}` : '/api/characters', {
      method: editingCharacter ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingCharacter ? body : { ...body, goalId: selectedGoal.id }),
    })
    if (!response.ok) {
      setError((await response.json()).error ?? 'Could not save the character.')
      return
    }
    setCharacterForm(emptyCharacter)
    setEditingCharacter(null)
    await loadGoals()
  }

  async function deleteCharacter(character: Character) {
    const response = await fetch(`/api/characters?id=${character.id}`, { method: 'DELETE' })
    if (response.ok) await loadGoals()
  }

  if (loading) return <main className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">Loading your goals...</main>

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-[1480px]">
        <Sidebar activeView="goals" />
        <section className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-12 lg:py-10">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div><p className="eyebrow">Savings setup</p><h1 className="mt-2 font-display text-4xl font-semibold tracking-tight">Your goals</h1><p className="mt-2 max-w-xl text-sm text-muted-foreground">Organize your targets and choose which characters to track. Only one goal can be active at a time.</p></div>
            <button onClick={() => { setEditingGoal(null); setShowGoalForm(true) }} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-medium text-primary-foreground shadow-sm hover:-translate-y-0.5"><Plus className="size-4" /> New goal</button>
          </header>

          {error && <div className="mt-6 flex items-center justify-between rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive"><span>{error}</span><button onClick={() => setError('')} aria-label="Close"><X className="size-4" /></button></div>}

          {goals.length === 0 ? <section className="panel mt-8 px-6 py-16 text-center"><div className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent/10 text-accent"><Flag className="size-6" /></div><h2 className="mt-5 font-display text-2xl font-semibold">No goals yet</h2><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Create a goal to start collecting log entries and tracking the characters you want.</p><button onClick={() => setShowGoalForm(true)} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-medium text-primary-foreground"><Plus className="size-4" /> Create your first goal</button></section> : <div className="mt-8 grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
            <section className="grid content-start gap-3">
              {goals.map((goal) => <GoalCard key={goal.id} goal={goal} selected={selectedGoal?.id === goal.id} onSelect={() => setSelectedGoal(goal)} onEdit={() => { setEditingGoal(goal); setShowGoalForm(true) }} onActivate={() => activateGoal(goal)} onDelete={() => deleteGoal(goal)} />)}
            </section>
            {selectedGoal && <section className="panel h-fit p-6 sm:p-7"><div className="flex items-start justify-between gap-4"><div><p className="eyebrow">Characters in this goal</p><h2 className="mt-2 font-display text-2xl font-semibold">{selectedGoal.name}</h2><p className="mt-2 text-sm text-muted-foreground">Add only the characters you want to track.</p></div><UserRound className="size-5 text-accent" /></div><div className="mt-6 flex flex-col gap-3">{selectedGoal.characters.map((character) => <div key={character.id} className="rounded-xl border border-border bg-muted/30 p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-medium">{character.name}</p><p className="mt-1 text-xs text-muted-foreground">C{character.constellations} · {character.releaseVersion || 'Unknown version'}</p></div><div className="flex gap-1"><button onClick={() => { setEditingCharacter(character); setCharacterForm({ name: character.name, constellations: String(character.constellations), releaseVersion: character.releaseVersion ?? '' }) }} aria-label={`Edit ${character.name}`} className="icon-button size-8"><Pencil className="size-3.5" /></button><button onClick={() => deleteCharacter(character)} aria-label={`Delete ${character.name}`} className="icon-button size-8 hover:text-destructive"><Trash2 className="size-3.5" /></button></div></div></div>)}{selectedGoal.characters.length === 0 && <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">No characters added yet.</div>}</div><form onSubmit={saveCharacter} className="mt-6 border-t border-border pt-6"><p className="text-sm font-semibold">{editingCharacter ? 'Edit character' : 'Add character'}</p><div className="mt-4 grid gap-3"><label className="field"><span>Character</span><input required name="name" value={characterForm.name} onChange={(event) => setCharacterForm({ ...characterForm, name: event.target.value })} placeholder="e.g. Columbina" /></label><div className="grid grid-cols-2 gap-3"><label className="field"><span>Constellations</span><input required min="0" max="6" type="number" name="constellations" value={characterForm.constellations} onChange={(event) => setCharacterForm({ ...characterForm, constellations: event.target.value })} /></label><VersionPicker key={`existing-character-${editingCharacter?.id ?? 'new'}`} name="releaseVersion" label="Version" initialValue={characterForm.releaseVersion} compact onValueChange={(value) => setCharacterForm({ ...characterForm, releaseVersion: value })} /></div></div><div className="mt-4 flex justify-end gap-2">{editingCharacter && <button type="button" onClick={() => { setEditingCharacter(null); setCharacterForm(emptyCharacter) }} className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted">Cancel</button>}<button type="submit" className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">{editingCharacter ? 'Save changes' : 'Add character'}</button></div></form></section>}
          </div>}
        </section>
      </div>
      {showGoalForm && <GoalForm goal={editingGoal} onClose={() => { setShowGoalForm(false); setEditingGoal(null) }} onSubmit={saveGoal} />}
    </main>
  )
}

function GoalCard({ goal, selected, onSelect, onEdit, onActivate, onDelete }: { goal: Goal; selected: boolean; onSelect: () => void; onEdit: () => void; onActivate: () => void; onDelete: () => void }) {
  return <article className={`panel cursor-pointer p-5 transition-all hover:-translate-y-0.5 ${selected ? 'border-accent/60 shadow-[0_12px_35px_rgba(216,107,79,0.1)]' : ''}`} onClick={onSelect}><div className="flex items-start justify-between gap-4"><div><div className="flex items-center gap-2"><h2 className="font-display text-xl font-semibold">{goal.name}</h2><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${goal.status === 'active' ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground'}`}>{goal.status === 'active' ? 'Active' : goal.status === 'completed' ? 'Completed' : 'Archived'}</span></div><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"><span>{goal.targetWishes} target wishes</span><span>{goal.targetVersion ? `Target ${goal.targetVersion}` : 'No target version'}</span></div></div><Flag className={`size-5 ${goal.status === 'active' ? 'text-accent' : 'text-muted-foreground'}`} /></div><div className="mt-5 border-t border-border pt-4"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Includes</p>{goal.characters.length > 0 ? <div className="mt-2 flex flex-wrap gap-2">{goal.characters.map((character) => <span key={character.id} className="rounded-lg bg-muted px-2.5 py-1.5 text-xs"><strong>{character.name}</strong> <span className="text-muted-foreground">C{character.constellations}{character.releaseVersion ? ` · ${character.releaseVersion}` : ''}</span></span>)}</div> : <p className="mt-2 text-xs text-muted-foreground">No characters added yet.</p>}<div className="mt-4 flex justify-end gap-1" onClick={(event) => event.stopPropagation()}><button onClick={onEdit} aria-label={`Edit ${goal.name}`} className="icon-button size-8"><Pencil className="size-3.5" /></button>{goal.status !== 'active' && <button onClick={onActivate} aria-label={`Activate ${goal.name}`} className="icon-button size-8 text-accent"><Check className="size-3.5" /></button>}<button onClick={onDelete} aria-label={`Delete ${goal.name}`} className="icon-button size-8 hover:text-destructive"><Trash2 className="size-3.5" /></button></div></div></article>
}

function GoalForm({ goal, onClose, onSubmit }: { goal: Goal | null; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const [characters, setCharacters] = useState(goal?.characters.map((character) => ({ name: character.name, constellations: String(character.constellations), releaseVersion: character.releaseVersion ?? '' })) ?? [])
  const [draft, setDraft] = useState({ name: '', constellations: '0', releaseVersion: '' })
  const [targetWishes, setTargetWishes] = useState(goal?.targetWishes ? String(goal.targetWishes) : '')
  const [targetEdited, setTargetEdited] = useState(Boolean(goal?.targetWishes))

  function addCharacter() {
    if (!draft.name.trim()) return
    const nextCharacters = [...characters, { ...draft, name: draft.name.trim() }]
    setCharacters(nextCharacters)
    if (!targetEdited) setTargetWishes(String(nextCharacters.reduce((total, character) => total + calculateCharacterWishEstimate(Number(character.constellations)), 0)))
    setDraft({ name: '', constellations: '0', releaseVersion: '' })
  }

  return <div className="fixed inset-0 z-20 grid place-items-center bg-foreground/20 p-4 backdrop-blur-sm"><div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl"><div className="flex items-start justify-between"><div><p className="eyebrow">{goal ? 'Edit goal' : 'New goal'}</p><h2 className="mt-2 font-display text-2xl font-semibold">{goal ? 'Update your goal' : 'Set your goal'}</h2></div><button onClick={onClose} aria-label="Close" className="icon-button"><X className="size-4" /></button></div><form onSubmit={onSubmit} className="mt-6"><input type="hidden" name="characters" value={JSON.stringify(characters)} /><div className="grid gap-4"><label className="field"><span>Goal name</span><input required name="name" defaultValue={goal?.name ?? ''} placeholder="e.g. Columbina C3" /></label><label className="field"><span>Wish target <span className="font-normal text-muted-foreground">(estimated automatically)</span></span><input required min="1" type="number" name="targetWishes" value={targetWishes} onChange={(event) => { setTargetEdited(true); setTargetWishes(event.target.value) }} placeholder="Add characters to calculate this" /></label><VersionPicker name="targetVersion" label="Target version" initialValue={goal?.targetVersion ?? ''} /></div><div className="mt-6 rounded-xl border border-border bg-muted/30 p-4"><div className="flex items-center justify-between"><div><p className="text-sm font-semibold">Characters in this goal</p><p className="mt-1 text-xs text-muted-foreground">Estimate: 120 wishes per copy, based on C0-C6.</p></div><span className="rounded-full bg-background px-2.5 py-1 text-xs font-medium">{characters.length}</span></div><div className="mt-4 grid gap-3 sm:grid-cols-[1fr_90px_1fr_auto]"><input className="h-10 rounded-lg border border-border bg-background px-3 text-sm" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Character" /><input className="h-10 rounded-lg border border-border bg-background px-3 text-sm" min="0" max="6" type="number" value={draft.constellations} onChange={(event) => setDraft({ ...draft, constellations: event.target.value })} aria-label="Constellations" /><VersionPicker name="draftReleaseVersion" label="Version" initialValue={draft.releaseVersion} compact onValueChange={(value) => setDraft({ ...draft, releaseVersion: value })} /><button type="button" onClick={addCharacter} className="inline-flex h-10 items-center justify-center rounded-lg bg-secondary px-3 text-sm font-medium hover:bg-secondary/80"><Plus className="mr-1 size-4" /> Add</button></div>{characters.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{characters.map((character, index) => <span key={`${character.name}-${index}`} className="inline-flex items-center gap-2 rounded-lg bg-background px-3 py-2 text-xs"><span className="font-medium">{character.name}</span><span className="text-muted-foreground">C{character.constellations} · {character.releaseVersion || 'Unknown version'} · {calculateCharacterWishEstimate(Number(character.constellations))} wishes</span><button type="button" onClick={() => { const nextCharacters = characters.filter((_, itemIndex) => itemIndex !== index); setCharacters(nextCharacters); if (!targetEdited) setTargetWishes(nextCharacters.length ? String(nextCharacters.reduce((total, item) => total + calculateCharacterWishEstimate(Number(item.constellations)), 0)) : '') }} aria-label={`Delete ${character.name}`}><span className="text-muted-foreground hover:text-destructive">×</span></button></span>)}</div>}</div><div className="mt-6 flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-lg px-4 py-2.5 text-sm text-muted-foreground hover:bg-muted">Cancel</button><button type="submit" className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground">{goal ? 'Save changes' : 'Create goal'}</button></div></form></div></div>
}

function VersionPicker({ name, label, initialValue, compact = false, onValueChange }: { name: string; label: string; initialValue: string; compact?: boolean; onValueChange?: (value: string) => void }) {
  const wholeVersion = label === 'Target version'
  const options = wholeVersion ? wholeVersionOptions : versionOptions.map((version) => getVersionLabel(version))
  const isKnown = options.includes(initialValue)
  const [value, setValue] = useState(isKnown ? initialValue : initialValue ? 'custom' : '')
  const [customValue, setCustomValue] = useState(isKnown || !initialValue ? '' : initialValue)
  const selectedValue = value === 'custom' ? customValue : value

  useEffect(() => {
    const nextOptions = wholeVersion ? wholeVersionOptions : versionOptions.map((version) => getVersionLabel(version))
    const nextIsKnown = nextOptions.includes(initialValue)
    setValue(nextIsKnown ? initialValue : initialValue ? 'custom' : '')
    setCustomValue(nextIsKnown || !initialValue ? '' : initialValue)
  }, [initialValue])

  function updateValue(nextValue: string) {
    setValue(nextValue)
    const nextOutput = nextValue === 'custom' ? customValue : nextValue
    onValueChange?.(nextOutput)
  }

  return <label className={`field ${compact ? 'min-w-0' : ''}`}><span>{label}{!compact && <span className="font-normal text-muted-foreground"> (optional)</span>}</span><select value={value} onChange={(event) => updateValue(event.target.value)} className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"><option value="">Unknown</option>{wholeVersion ? wholeVersionOptions.map((version) => <option key={version} value={version}>{version}{version === currentVersion.version ? ' · Current' : ''}</option>) : versionOptions.map((version) => <option key={version.id} value={getVersionLabel(version)}>{getVersionLabel(version)}{version.id === currentVersion.id ? ' · Current' : ''}</option>)}<option value="custom">Custom version</option></select><input type="hidden" name={name} value={selectedValue} />{value === 'custom' && <input required value={customValue} onChange={(event) => { setCustomValue(event.target.value); onValueChange?.(event.target.value) }} placeholder="Enter a date or version" className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" />}</label>
}
