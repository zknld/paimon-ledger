'use client'

import { Fragment, useEffect, useState, type FormEvent } from 'react'
import { CalendarDays, Pencil, Search, Sword, Target, Trash2, UserRound, X } from 'lucide-react'
import { AppDialog } from '@/components/app-dialog'
import { PrimogemAmount } from '@/components/primogem-amount'
import { WishAmount } from '@/components/wish-amount'
import { notifySidebarDataChanged, SIDEBAR_DATA_CHANGED_EVENT } from '@/components/sidebar'
import { fetchJson } from '@/lib/client-fetch'
import { sortLogsNewestFirst } from '@/lib/daily-log-query'
import { getCapturingRadianceEstimateLabel, getCapturingRadiancePercentageLabel, summarizeBalanceChange } from '@/lib/calculations'
import { formatDayFirstDate, parseDayFirstDate } from '@/lib/versions'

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
  lightracePity: number
  lightraceFatePoints: number
}

export default function LogsPage() {
  const [logs, setLogs] = useState<Log[]>([])
  const [search, setSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [editingLog, setEditingLog] = useState<Log | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [editError, setEditError] = useState('')

  useEffect(() => {
    function loadLogs() {
      fetchJson<Log[]>('/api/logs', 'Could not load log entries.')
        .then((nextLogs) => setLogs(nextLogs))
        .catch((loadError: Error) => setError(loadError.message))
        .finally(() => setIsLoading(false))
    }

    loadLogs()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadLogs)
    return () => window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadLogs)
  }, [])

  async function removeLog(id: number) {
    setError('')
    try {
      const response = await fetch(`/api/logs?id=${id}`, { method: 'DELETE' })
      if (!response.ok) {
        setError('Could not delete the log entry.')
        return
      }
      setLogs((currentLogs) => currentLogs.filter((log) => log.id !== id))
      notifySidebarDataChanged()
    } catch {
      setError('Could not reach the server. Please try again.')
    }
  }

  async function saveLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingLog || isSaving) return

    const form = new FormData(event.currentTarget)
    const date = parseDayFirstDate(String(form.get('date') ?? ''))
    if (!date) {
      setEditError('Enter a valid date in DD/MM/YYYY format.')
      return
    }

    const updatedLog = {
      date,
      version: String(form.get('version') ?? '').trim(),
      primos: Number(form.get('primos')),
      wishes: Number(form.get('wishes')),
      pity: Number(form.get('pity')),
      guaranteed: form.get('lastCharacterFiveStar') === 'standard',
      capturingRadianceCounter: Number(form.get('capturingRadianceCounter')),
      weaponPity: Number(form.get('weaponPity')),
      fatePoints: Number(form.get('fatePoints')),
      lightracePity: editingLog.lightracePity,
      lightraceFatePoints: editingLog.lightraceFatePoints,
    }
    setIsSaving(true)
    setEditError('')
    try {
      const response = await fetch(`/api/logs?id=${editingLog.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedLog),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null
        setEditError(result?.error ?? 'Could not update the log entry.')
        return
      }

      setLogs((currentLogs) => sortLogsNewestFirst(currentLogs.map((log) => log.id === editingLog.id ? { ...log, ...updatedLog } : log)))
      setEditingLog(null)
      setEditError('')
      notifySidebarDataChanged()
    } catch {
      setEditError('Could not reach the server. Please try again.')
    } finally {
      setIsSaving(false)
    }
  }

  const filteredLogs = logs.filter((log) => {
    const query = search.toLowerCase()
    return (
      log.date.includes(query) ||
      formatDayFirstDate(log.date).includes(query) ||
      log.version.toLowerCase().includes(query) ||
      log.goalName.toLowerCase().includes(query)
    )
  })

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen w-full pb-24 lg:pb-0">
        <section className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-12 lg:py-10">
          <header>
            <p className="eyebrow">Logbook</p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Savings Logbook
            </h1>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">
              Review and manage your daily snapshots and gacha states.
            </p>
          </header>

          {error && (
            <p role="alert" className="mt-6 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive font-medium">
              {error}
            </p>
          )}

          <section className="mt-7">
            <div className="flex flex-col gap-3 border-b border-border/50 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-medium text-muted-foreground">
                {search ? `${filteredLogs.length} of ${logs.length} entries` : `${logs.length} Total Entries`}
              </p>

              <div className="relative w-full sm:w-72">
                <label className="sr-only" htmlFor="search-logs">
                  Search by date, version, or goal
                </label>
                <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="search-logs"
                  type="text"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search date, goal, version..."
                  className="h-10 w-full rounded-xl border border-border/80 bg-card pl-10 pr-4 text-sm font-medium outline-none transition-all hover:border-accent/40 focus:ring-2 focus:ring-accent/20"
                />
              </div>
            </div>

            {/* Content Table */}
            {isLoading ? (
              <div className="py-16 text-center text-sm text-muted-foreground font-medium">
                Loading logbook data...
              </div>
            ) : filteredLogs.length > 0 ? (
              <div className="logbook-rows mt-4" role="list" aria-label="Savings entries">
                {filteredLogs.map((log, index) => {
                  const previousLog = logs.find((candidate) => candidate.goalId === log.goalId && candidate.date < log.date)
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
                    <Fragment key={log.id}>
                      <article className="logbook-row" role="listitem">
                        <div className="logbook-identity">
                          <div className="logbook-row-date-version">
                            <span className="logbook-date"><CalendarDays aria-hidden="true" />{formatDayFirstDate(log.date)}</span>
                            <span className="logbook-version">{log.version}</span>
                          </div>
                          <div className="logbook-goal" title={log.goalName}>
                            <Target aria-hidden="true" />
                            <span>{log.goalName}</span>
                          </div>
                        </div>

                        <div className="logbook-data">
                          <div className="logbook-savings" aria-label="Savings">
                            <span className="logbook-metric"><PrimogemAmount value={log.primos} iconClassName="size-4" className="font-bold" gapClassName="gap-1" /></span>
                            <span className="logbook-metric"><WishAmount value={log.wishes} iconClassName="size-4" className="font-bold" gapClassName="gap-1" /></span>
                          </div>

                          <div className="logbook-gacha-state">
                            <span className="logbook-pity"><UserRound aria-hidden="true" />Pity {log.pity}</span>
                            <span className={`logbook-status ${log.guaranteed ? 'is-guaranteed' : ''}`}>
                              {log.guaranteed ? 'Guaranteed' : '50/50'}
                            </span>
                            {log.capturingRadianceCounter >= 1 && (
                              <span className="logbook-cr">CR {log.capturingRadianceCounter} · {getCapturingRadiancePercentageLabel(log.capturingRadianceCounter)}</span>
                            )}
                            <span className="logbook-weapon"><Sword aria-hidden="true" />Pity {log.weaponPity} · Fate {log.fatePoints}</span>
                          </div>
                        </div>

                        <div className="logbook-actions">
                          <button
                            type="button"
                            onClick={() => { setEditingLog(log); setEditError('') }}
                            aria-label={`Edit entry from ${formatDayFirstDate(log.date)}`}
                            className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent/10 hover:text-accent"
                          >
                            <Pencil className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeLog(log.id)}
                            aria-label={`Delete entry from ${formatDayFirstDate(log.date)}`}
                            className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      </article>

                      {previousLog && index < filteredLogs.length - 1 && (
                        <div className="flex min-w-0 items-center gap-2 px-4 text-[10px] font-medium" aria-label="Change since previous entry">
                          <span className="h-px min-w-3 flex-1 bg-border/70" />
                          <span className={changeColor}>{changeLabel}</span>
                          {change.deltaWishes !== 0 && (
                            <WishAmount
                              value={`${change.kind === 'mixed' && change.deltaWishes > 0 ? '+' : change.kind === 'spend' || change.deltaWishes < 0 ? '-' : ''}${new Intl.NumberFormat('en-US').format(Math.abs(change.deltaWishes))}`}
                              className="text-[10px] font-medium text-muted-foreground"
                              iconClassName="size-2.5"
                            />
                          )}
                          {change.deltaPrimogems !== 0 && change.deltaWishes !== 0 && <span className="text-muted-foreground">·</span>}
                          {change.deltaPrimogems !== 0 && (
                            <PrimogemAmount
                              value={`${change.kind === 'mixed' && change.deltaPrimogems > 0 ? '+' : change.kind === 'spend' || change.deltaPrimogems < 0 ? '-' : ''}${new Intl.NumberFormat('en-US').format(Math.abs(change.deltaPrimogems))}`}
                              className="text-[10px] font-medium text-muted-foreground"
                              iconClassName="size-2.5"
                            />
                          )}
                          <span className="h-px min-w-3 flex-1 bg-border/70" />
                        </div>
                      )}
                    </Fragment>
                  )
                })}
              </div>
            ) : (
              <div className="mt-6 rounded-xl border border-dashed border-border/80 bg-muted/10 px-5 py-12 text-center text-sm text-muted-foreground">
                {search ? 'No entries match your search query.' : 'No logbook entries found.'}
              </div>
            )}
          </section>
        </section>
      </div>
      {editingLog && (
        <LogEditDialog key={editingLog.id} log={editingLog} isSaving={isSaving} error={editError} onClose={() => { setEditingLog(null); setEditError('') }} onSubmit={saveLog} />
      )}
    </main>
  )
}

function LogEditDialog({ log, isSaving, error, onClose, onSubmit }: { log: Log; isSaving: boolean; error: string; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const [standardLastFiveStar, setStandardLastFiveStar] = useState(Boolean(log.guaranteed))
  const [capturingRadianceCounter, setCapturingRadianceCounter] = useState(String(log.capturingRadianceCounter))
  const crCounterValue = Number(capturingRadianceCounter)

  return (
    <AppDialog ariaLabel={`Edit entry from ${formatDayFirstDate(log.date)}`} onClose={onClose}>
      <div className="mx-auto my-auto w-full max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div>
          <div>
            <p className="eyebrow">Savings log</p>
            <h2 className="mt-2 font-display text-2xl font-semibold">Edit entry</h2>
            <p className="mt-1 text-sm text-muted-foreground">{log.goalName}</p>
          </div>
        </div>
        <form onSubmit={onSubmit} className="mt-6 grid gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field"><span>Date</span><input required type="text" inputMode="numeric" maxLength={10} pattern="[0-9]{2}/[0-9]{2}/[0-9]{4}" placeholder="DD/MM/YYYY" name="date" defaultValue={formatDayFirstDate(log.date)} /></label>
            <label className="field"><span>Game version</span><input required name="version" defaultValue={log.version} /></label>
          </div>
          <section className="grid gap-4 border-t border-border pt-4">
            <p className="eyebrow">Savings</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field"><span>Primogems</span><input required min="0" type="number" name="primos" defaultValue={log.primos} /></label>
              <label className="field"><span>Direct wishes</span><input required min="0" type="number" name="wishes" defaultValue={log.wishes} /></label>
            </div>
          </section>
          <section className="grid gap-4 border-t border-border pt-4">
            <p className="eyebrow">Character banner</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field"><span>Character pity</span><input required min="0" max="89" type="number" name="pity" defaultValue={log.pity} /></label>
              <fieldset className="min-w-0 sm:col-span-2">
                <legend className="text-xs font-medium">Was your last 5★ on the character banner the featured character or a standard character?</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <label className="flex min-h-11 items-center gap-2.5 rounded-lg border border-border bg-background px-3 text-sm"><input type="radio" name="lastCharacterFiveStar" value="promotional" checked={!standardLastFiveStar} onChange={() => setStandardLastFiveStar(false)} className="size-4 accent-[var(--accent)]" /> Featured character</label>
                  <label className="flex min-h-11 items-center gap-2.5 rounded-lg border border-border bg-background px-3 text-sm"><input type="radio" name="lastCharacterFiveStar" value="standard" checked={standardLastFiveStar} onChange={() => setStandardLastFiveStar(true)} className="size-4 accent-[var(--accent)]" /> Standard character</label>
                </div>
              </fieldset>
              {standardLastFiveStar ? (
                <>
                  <input type="hidden" name="capturingRadianceCounter" value={capturingRadianceCounter} />
                  <p role="status" className="rounded-lg border border-accent-secondary/25 bg-accent-secondary/5 px-3 py-3 text-sm leading-relaxed text-foreground sm:col-span-2">You have an active guarantee. Your next 5★ will be the featured character by guarantee. Capturing Radiance does not apply. Guaranteed featured characters do not count as 50/50 wins and do not break the streak.<span className="mt-1 block text-xs text-muted-foreground">CR {crCounterValue} · {getCapturingRadianceEstimateLabel(crCounterValue)} held for a future lost 50/50.</span></p>
                </>
              ) : (
                <label className="field sm:col-span-2">
                  <span>How many times have you lost the 50/50 since your last 50/50 WIN?</span>
                  <select required name="capturingRadianceCounter" value={capturingRadianceCounter} onChange={(event) => setCapturingRadianceCounter(event.target.value)}>
                    <option value="1">None</option><option value="2">Once</option><option value="3">Twice</option>
                  </select>
                  <span className="text-[11px] font-normal leading-relaxed text-muted-foreground">CR {crCounterValue} · Activation chance: {getCapturingRadianceEstimateLabel(crCounterValue)}</span>
                  <span className="text-[11px] font-normal leading-relaxed text-muted-foreground">Note: Wins obtained through a guarantee do NOT count as 50/50 wins and do NOT break the streak.</span>
                </label>
              )}
            </div>
          </section>
          <details className="border-t border-border pt-4">
            <summary className="cursor-pointer text-sm font-semibold select-none">Weapon banner</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="field"><span>Weapon pity</span><input required min="0" max="79" type="number" name="weaponPity" defaultValue={log.weaponPity} /></label>
              <label className="field">
                <span>Weapon fate points</span>
                <select name="fatePoints" defaultValue={String(log.fatePoints)}>
                  <option value="0">0 points</option><option value="1">1 · Guaranteed</option>
                </select>
              </label>
            </div>
          </details>
          {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-col-reverse gap-2 border-t border-border bg-card/95 px-6 py-4 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted">Cancel</button>
            <button type="submit" disabled={isSaving} className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">{isSaving ? 'Saving...' : 'Save changes'}</button>
          </div>
        </form>
      </div>
    </AppDialog>
  )
}