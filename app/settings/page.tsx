'use client'

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { AlertTriangle, Download, ExternalLink, FileJson, LogOut, Save, Trash2, Upload, Sparkles } from 'lucide-react'
import { notifySidebarDataChanged, SIDEBAR_DATA_CHANGED_EVENT } from '@/components/sidebar'
import { hasPersonalGachaStats, normalizeUserStatsConfig, type UserProfileSettings, type UserStatsConfig } from '@/lib/user-profile'
import { getCapturingRadianceEstimateLabel } from '@/lib/calculations'

type UserSettings = UserProfileSettings

const EMPTY_SETTINGS: UserSettings = {
  profileSource: 'average',
  characterStats: {},
  weaponStats: {},
  lifetime: {},
}

function toNumber(value: string, fallback: number | undefined) {
  const trimmed = value.trim()
  if (!trimmed) return fallback
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : fallback
}

export default function SettingsPage() {
  const fileInput = useRef<HTMLInputElement>(null)
  const hasUnsavedProfileChanges = useRef(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [settings, setSettings] = useState<UserSettings>(EMPTY_SETTINGS)

  useEffect(() => {
    let active = true
    async function loadSettings() {
      if (hasUnsavedProfileChanges.current) return
      try {
        const response = await fetch('/api/profile', { cache: 'no-store' })
        if (!response.ok) return
        const loaded = await response.json() as UserSettings
        if (!active || hasUnsavedProfileChanges.current) return
        setSettings({
          profileSource: loaded.profileSource ?? 'average',
          characterStats: normalizeUserStatsConfig(loaded.characterStats),
          weaponStats: normalizeUserStatsConfig(loaded.weaponStats),
          lifetime: loaded.lifetime ?? {},
        })
      } catch {
        // ignore and keep defaults
      }
    }

    void loadSettings()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadSettings)
    return () => {
      active = false
      window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadSettings)
    }
  }, [])

  function updateNumericField(group: 'characterStats' | 'weaponStats', field: keyof UserStatsConfig, rawValue: string) {
    hasUnsavedProfileChanges.current = true
    const fallback = EMPTY_SETTINGS[group][field]
    setSettings((current) => ({
      ...current,
      [group]: {
        ...current[group],
        [field]: toNumber(rawValue, fallback),
      },
    }))
  }

  async function saveProfileSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    setStatus('')

    try {
      const backup = {
        format: 'primometa.backup',
        version: 2,
        exportedAt: new Date().toISOString(),
        settings: {
          profileSource: hasPersonalGachaStats(settings.characterStats) || hasPersonalGachaStats(settings.weaponStats) ? 'manual' : 'average',
          characterStats: settings.characterStats,
          weaponStats: settings.weaponStats,
          lifetime: settings.lifetime,
        },
        goals: [],
      }

      const response = await fetch('/api/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(backup) })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error ?? 'Could not save the profile settings.')
      hasUnsavedProfileChanges.current = false
      notifySidebarDataChanged()
      setStatus('My data saved successfully.')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save the profile settings.')
    } finally {
      setLoading(false)
    }
  }

  async function exportData() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/backup')
      if (!response.ok) throw new Error('Could not create the backup.')
      const backup = await response.json()
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `paimons-ledger-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setStatus('Backup exported successfully.')
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : 'Could not export the backup.')
    } finally {
      setLoading(false)
    }
  }

  async function importData(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!window.confirm('Importing this backup will replace all current goals, characters, and log entries. Export your data first if you want to keep a copy. Continue?')) return
    setLoading(true)
    setError('')
    setStatus('')
    try {
      const contents = await file.text()
      const response = await fetch('/api/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: contents })
      const result = await response.json().catch(() => ({})) as { error?: string; imported?: number }
      if (!response.ok) throw new Error(result.error ?? 'Could not import the backup.')
      hasUnsavedProfileChanges.current = false
      notifySidebarDataChanged()
      setStatus(`Imported ${result.imported ?? 0} goal${result.imported === 1 ? '' : 's'}.`)
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Could not import the backup.')
    } finally {
      setLoading(false)
    }
  }

  async function deleteAllData() {
    if (!window.confirm('Are you sure you want to delete all goals, characters, and log entries? This action cannot be undone.')) return
    setLoading(true)
    setError('')
    setStatus('')
    try {
      const response = await fetch('/api/backup', { method: 'DELETE' })
      if (response.ok) {
        hasUnsavedProfileChanges.current = false
        notifySidebarDataChanged()
        setStatus('All data has been deleted.')
      } else {
        setError('Could not delete all data.')
      }
    } catch {
      setError('Could not reach the server. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function logout() {
    setIsLoggingOut(true)
    setLogoutError('')
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' })
      if (!response.ok) throw new Error('Could not sign out.')
      window.location.replace('/login')
    } catch {
      setLogoutError('Could not sign out. Please try again.')
      setIsLoggingOut(false)
    }
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen w-full pb-24 lg:pb-0">
        <section className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-12 lg:py-10">
          <header className="flex flex-col gap-4 border-b border-border/70 pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
            <p className="eyebrow">Preferences</p>
              <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">Settings</h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">Personalize character and weapon forecasts, and manage this installation's data.</p>
            </div>
          </header>
          {(status || error) && <div role={error ? 'alert' : 'status'} className={error ? 'mt-5 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive' : 'mt-5 rounded-xl border border-accent/25 bg-accent/5 px-4 py-3 text-sm text-accent'}>{error || status}</div>}

          <div className="mt-7 space-y-7">
            <form onSubmit={saveProfileSettings} className="panel p-5 sm:p-7">
              <div className="flex flex-col gap-4 border-b border-border/70 pb-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent"><Sparkles className="size-5" /></span>
                  <div>
                    <p className="eyebrow">Forecast profile</p>
                    <h2 className="mt-1 font-display text-xl font-semibold">Personal banner history</h2>
                    <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">Set an average pity and your target success rate to personalize each forecast. Total 5★ counts are kept for reference.</p>
                  </div>
                </div>
                <button type="submit" disabled={loading} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Save className="size-4" />{loading ? 'Saving...' : 'Save profile'}</button>
              </div>

              <div className="mt-5 grid gap-4 lg:grid-cols-2">
                <section className="min-w-0 rounded-xl border border-border bg-background/35 p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3 border-b border-border/60 pb-4">
                    <div>
                      <h3 className="text-base font-semibold">Characters</h3>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Adjusts character 5★ timing and 50:50 success odds.</p>
                    </div>
                    <span className="rounded-md bg-accent/10 px-2 py-1 text-[10px] font-semibold uppercase text-accent">Character Plan</span>
                  </div>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label className="field"><span>Total 5★ · reference</span><input type="number" min="0" value={settings.characterStats.totalFiveStars ?? ''} onChange={(event) => updateNumericField('characterStats', 'totalFiveStars', event.target.value)} /></label>
                    <label className="field"><span>Average pity</span><input type="number" step="0.01" min="1" max="89" value={settings.characterStats.pityAverage ?? ''} onChange={(event) => updateNumericField('characterStats', 'pityAverage', event.target.value)} placeholder="Use default model" /></label>
                    <label className="field"><span>50:50 wins</span><input type="number" min="0" value={settings.characterStats.win50Wins ?? ''} onChange={(event) => updateNumericField('characterStats', 'win50Wins', event.target.value)} /></label>
                    <label className="field"><span>50:50 win rate %</span><input type="number" step="0.01" min="0" max="100" value={settings.characterStats.win50Percent ?? ''} onChange={(event) => updateNumericField('characterStats', 'win50Percent', event.target.value)} placeholder="Use 50% default" /></label>
                  </div>
                  <p className="mt-4 text-xs leading-relaxed text-muted-foreground">Total 5★ includes guaranteed drops and does not determine the 50:50 rate.</p>
                </section>

                <section className="min-w-0 rounded-xl border border-border bg-background/35 p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3 border-b border-border/60 pb-4">
                    <div>
                      <h3 className="text-base font-semibold">Weapons</h3>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Adjusts weapon 5★ timing and the chance to get your target.</p>
                    </div>
                    <span className="rounded-md bg-accent-secondary/10 px-2 py-1 text-[10px] font-semibold uppercase text-accent-secondary">Weapon Plan</span>
                  </div>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label className="field"><span>Total 5★ · reference</span><input type="number" min="0" value={settings.weaponStats.totalFiveStars ?? ''} onChange={(event) => updateNumericField('weaponStats', 'totalFiveStars', event.target.value)} /></label>
                    <label className="field"><span>Average pity</span><input type="number" step="0.01" min="1" max="79" value={settings.weaponStats.pityAverage ?? ''} onChange={(event) => updateNumericField('weaponStats', 'pityAverage', event.target.value)} placeholder="Use default model" /></label>
                    <label className="field"><span>Target weapon wins</span><input type="number" min="0" value={settings.weaponStats.win50Wins ?? ''} onChange={(event) => updateNumericField('weaponStats', 'win50Wins', event.target.value)} /></label>
                    <label className="field"><span>Target success rate %</span><input type="number" step="0.01" min="0" max="100" value={settings.weaponStats.win50Percent ?? ''} onChange={(event) => updateNumericField('weaponStats', 'win50Percent', event.target.value)} placeholder="Use 37.5% default" /></label>
                  </div>
                  <p className="mt-4 text-xs leading-relaxed text-muted-foreground">The target success rate applies when a 5★ drops; Fate Points still guarantee the selected weapon after a miss.</p>
                </section>
              </div>
              <aside className="mt-4 rounded-lg border border-accent-secondary/25 bg-accent-secondary/5 p-4 sm:px-5">
                <p className="eyebrow text-accent-secondary">Capturing Radiance</p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Capturing Radiance only applies when losing a 50/50 on a character banner. If your last 5★ was a standard character, your next featured 5★ is guaranteed and Capturing Radiance does not apply. Guaranteed featured characters do not count as 50/50 wins and do not break the loss streak. Weapon banners do not use this system.</p>
                <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 border-t border-border/60 pt-3 text-xs font-medium">
                  <span>No losses · CR 1 · 0%</span>
                  <span>One loss · CR 2 · {getCapturingRadianceEstimateLabel(2)}</span>
                  <span>Two losses · CR 3 · 100%</span>
                </div>
              </aside>
            </form>

            <section aria-labelledby="data-management-title">
              <div className="flex items-end justify-between border-b border-border/70 pb-3">
                <div>
                  <p className="eyebrow">Data</p>
                  <h2 id="data-management-title" className="mt-1 font-display text-xl font-semibold">Backup and restore</h2>
                </div>
              </div>
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <section className="panel flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
                  <div className="flex items-start gap-3.5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent"><Download className="size-5" /></span>
                    <div>
                      <h3 className="font-semibold">Export data</h3>
                      <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">Download goals, banner history, profile settings, and logs as JSON.</p>
                    </div>
                  </div>
                  <button type="button" disabled={loading} onClick={exportData} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3.5 text-sm font-medium hover:bg-muted disabled:opacity-50"><FileJson className="size-4" />Export JSON</button>
                </section>
                <section className="panel flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
                  <div className="flex items-start gap-3.5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-secondary/10 text-accent-secondary"><Upload className="size-5" /></span>
                    <div>
                      <h3 className="font-semibold">Import backup</h3>
                      <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">Restore data from a previously exported JSON file.</p>
                    </div>
                  </div>
                  <button type="button" disabled={loading} onClick={() => fileInput.current?.click()} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3.5 text-sm font-medium hover:bg-muted disabled:opacity-50"><Upload className="size-4" />Import JSON</button>
                  <input ref={fileInput} type="file" accept="application/json,.json" onChange={importData} className="hidden" />
                </section>
              </div>
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <section className="panel p-5 sm:p-6">
                <div className="flex items-start gap-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent"><ExternalLink className="size-5" /></span>
                  <div>
                    <p className="eyebrow">About</p>
                    <h2 className="mt-1 font-display text-lg font-semibold">Estimate details</h2>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Wish, pity, and probability calculations are estimates for guidance only. Actual outcomes may differ; no result is guaranteed.</p>
                    <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-border/60 pt-3 text-sm">
                      <a href="https://git.sparklebox.net/sparkle/paimon-ledger" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline">Repository <ExternalLink className="size-3.5" /></a>
                      <a href="https://git.sparklebox.net/sparkle" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline">Sparkle <ExternalLink className="size-3.5" /></a>
                    </div>
                  </div>
                </div>
              </section>
              <section className="panel flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
                <div className="flex items-start gap-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><LogOut className="size-5" /></span>
                  <div>
                    <p className="eyebrow">Account</p>
                    <h2 className="mt-1 font-display text-lg font-semibold">Sign out</h2>
                    <p className="mt-1 text-sm text-muted-foreground">End this session on this device.</p>
                    {logoutError && <p role="alert" className="mt-2 text-sm text-destructive">{logoutError}</p>}
                  </div>
                </div>
                <button type="button" disabled={isLoggingOut} onClick={logout} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3.5 text-sm font-medium hover:bg-muted disabled:opacity-50"><LogOut className="size-4" />{isLoggingOut ? 'Signing out...' : 'Log out'}</button>
              </section>
            </section>

            <section className="flex flex-col gap-4 rounded-xl border border-destructive/25 bg-destructive/5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="flex items-start gap-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-destructive/10 text-destructive"><AlertTriangle className="size-5" /></span>
                <div>
                  <p className="eyebrow text-destructive">Danger zone</p>
                  <h2 className="mt-1 font-semibold">Delete all data</h2>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">Permanently remove goals, characters, settings, and log entries. Export a backup first if you want to keep them.</p>
                </div>
              </div>
              <button type="button" disabled={loading} onClick={deleteAllData} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-destructive px-3.5 text-sm font-semibold text-white disabled:opacity-50"><Trash2 className="size-4" />Delete everything</button>
            </section>
          </div>
        </section>
      </div>
    </main>
  )
}
