'use client'

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { AlertTriangle, Download, ExternalLink, FileJson, LogOut, Trash2, Upload, Sparkles } from 'lucide-react'
import { notifySidebarDataChanged, Sidebar } from '@/components/sidebar'

type UserProfileSource = 'average' | 'paimon-moe' | 'manual'

type UserStatsConfig = {
  totalPulls?: number
  win50Pulls?: number
  pityAverage?: number
  win50Percent?: number
}

type UserLifetimeStats = {
  pulls?: number
  primogems?: number
}

type UserSettings = {
  profileSource: UserProfileSource
  characterStats: UserStatsConfig
  weaponStats: UserStatsConfig
  lifetime: UserLifetimeStats
}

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
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [settings, setSettings] = useState<UserSettings>(EMPTY_SETTINGS)

  useEffect(() => {
    let active = true
    async function loadSettings() {
      try {
        const response = await fetch('/api/backup')
        if (!response.ok) return
        const backup = await response.json()
        const loaded = backup?.settings ?? EMPTY_SETTINGS
        if (!active) return
        setSettings({
          profileSource: loaded.profileSource ?? 'average',
          characterStats: {
            totalPulls: loaded.characterStats?.totalPulls,
            win50Pulls: loaded.characterStats?.win50Pulls,
            pityAverage: loaded.characterStats?.pityAverage,
            win50Percent: loaded.characterStats?.win50Percent,
          },
          weaponStats: {
            totalPulls: loaded.weaponStats?.totalPulls,
            win50Pulls: loaded.weaponStats?.win50Pulls,
            pityAverage: loaded.weaponStats?.pityAverage,
            win50Percent: loaded.weaponStats?.win50Percent,
          },
          lifetime: {
            pulls: loaded.lifetime?.pulls,
            primogems: loaded.lifetime?.primogems,
          },
        })
      } catch {
        // ignore and keep defaults
      }
    }

    void loadSettings()
    return () => { active = false }
  }, [])

  function updateNumericField(group: 'characterStats' | 'weaponStats' | 'lifetime', field: string, rawValue: string) {
    const fallback = group === 'lifetime'
      ? EMPTY_SETTINGS.lifetime[field as keyof UserLifetimeStats]
      : EMPTY_SETTINGS[group][field as keyof UserStatsConfig]

    setSettings((current) => ({
      ...current,
      [group]: {
        ...(current[group] as Record<string, number | undefined>),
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
          profileSource: settings.profileSource,
          characterStats: settings.characterStats,
          weaponStats: settings.weaponStats,
          lifetime: settings.lifetime,
        },
        goals: [],
      }

      const response = await fetch('/api/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(backup) })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error ?? 'Could not save the profile settings.')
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
      URL.revokeObjectURL(url)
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
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Could not import the backup.')
      notifySidebarDataChanged()
      setStatus(`Imported ${result.imported} goal${result.imported === 1 ? '' : 's'}.`)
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
    const response = await fetch('/api/backup', { method: 'DELETE' })
    if (response.ok) {
      notifySidebarDataChanged()
      setStatus('All data has been deleted.')
    }
    else setError('Could not delete all data.')
    setLoading(false)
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
      <div className="mx-auto flex min-h-screen max-w-[1480px] pb-24 lg:pb-0">
        <Sidebar activeView="settings" />
        <section className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-12 lg:py-10">
          <header>
            <p className="eyebrow">Preferences</p>
            <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight">Settings</h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">Manage your backups and the data stored in this installation.</p>
          </header>
          {(status || error) && <div className={error ? 'mt-6 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive' : 'mt-6 rounded-xl border border-accent/20 bg-accent/5 px-4 py-3 text-sm text-accent'}>{error || status}</div>}
          <div className="mt-8 grid gap-4 xl:grid-cols-3">
            <section className="panel p-6 sm:p-7 xl:col-span-2">
              <div className="flex items-start gap-4">
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent"><Sparkles className="size-5" /></div>
                <div className="w-full">
                  <p className="eyebrow">My data</p>
                  <h2 className="mt-2 font-display text-2xl font-semibold">Use values from paimon.moe</h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">If you want to tailor the projections to your history, you can add your own values here. If you leave this empty, the app keeps using the default average model.</p>
                  <form onSubmit={saveProfileSettings} className="mt-5 space-y-5">
                    <div>
                      <label className="mb-2 block text-sm font-medium">Source</label>
                      <select value={settings.profileSource} onChange={(event) => setSettings((current) => ({ ...current, profileSource: event.target.value as UserProfileSource }))} className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none ring-0 focus:border-accent">
                        <option value="average">Average defaults</option>
                        <option value="paimon-moe">Paimon.moe values</option>
                        <option value="manual">Custom manual values</option>
                      </select>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-3 rounded-xl border border-border bg-card/50 p-4">
                        <p className="text-sm font-semibold">Characters</p>
                        <label className="block text-xs text-muted-foreground">Total pulls <input type="number" min="0" value={settings.characterStats.totalPulls ?? ''} onChange={(event) => updateNumericField('characterStats', 'totalPulls', event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm" /></label>
                        <label className="block text-xs text-muted-foreground">Win 50:50 <input type="number" min="0" value={settings.characterStats.win50Pulls ?? ''} onChange={(event) => updateNumericField('characterStats', 'win50Pulls', event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm" /></label>
                        <label className="block text-xs text-muted-foreground">Pity avg <input type="number" step="0.01" min="0" value={settings.characterStats.pityAverage ?? ''} onChange={(event) => updateNumericField('characterStats', 'pityAverage', event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm" /></label>
                        <label className="block text-xs text-muted-foreground">Win 50:50 % <input type="number" step="0.01" min="0" max="100" value={settings.characterStats.win50Percent ?? ''} onChange={(event) => updateNumericField('characterStats', 'win50Percent', event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm" /></label>
                      </div>

                      <div className="space-y-3 rounded-xl border border-border bg-card/50 p-4">
                        <p className="text-sm font-semibold">Weapons</p>
                        <label className="block text-xs text-muted-foreground">Total pulls <input type="number" min="0" value={settings.weaponStats.totalPulls ?? ''} onChange={(event) => updateNumericField('weaponStats', 'totalPulls', event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm" /></label>
                        <label className="block text-xs text-muted-foreground">Win 50:50 <input type="number" min="0" value={settings.weaponStats.win50Pulls ?? ''} onChange={(event) => updateNumericField('weaponStats', 'win50Pulls', event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm" /></label>
                        <label className="block text-xs text-muted-foreground">Pity avg <input type="number" step="0.01" min="0" value={settings.weaponStats.pityAverage ?? ''} onChange={(event) => updateNumericField('weaponStats', 'pityAverage', event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm" /></label>
                        <label className="block text-xs text-muted-foreground">Win 50:50 % <input type="number" step="0.01" min="0" max="100" value={settings.weaponStats.win50Percent ?? ''} onChange={(event) => updateNumericField('weaponStats', 'win50Percent', event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm" /></label>
                      </div>
                    </div>

                    <div className="space-y-3 rounded-xl border border-border bg-card/50 p-4">
                      <p className="text-sm font-semibold">Lifetime pull history</p>
                      <div className="grid gap-4 md:grid-cols-2">
                        <label className="block text-xs text-muted-foreground">Lifetime pulls <input type="number" min="0" value={settings.lifetime.pulls ?? ''} onChange={(event) => updateNumericField('lifetime', 'pulls', event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm" /></label>
                        <label className="block text-xs text-muted-foreground">Lifetime primogems <input type="number" min="0" value={settings.lifetime.primogems ?? ''} onChange={(event) => updateNumericField('lifetime', 'primogems', event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm" /></label>
                      </div>
                    </div>

                    <button type="submit" disabled={loading} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-medium text-primary-foreground disabled:opacity-50">Save my data</button>
                  </form>
                </div>
              </div>
            </section>
            <section className="panel p-6 sm:p-7 xl:col-span-2">
              <div className="flex items-start gap-4">
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent"><FileJson className="size-5" /></div>
                <div>
                  <p className="eyebrow">Backup</p>
                  <h2 className="mt-2 font-display text-2xl font-semibold">Export your data</h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Save your goals, characters, and log entries to a JSON file so you can restore them later.</p>
                  <button disabled={loading} onClick={exportData} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-medium text-primary-foreground disabled:opacity-50"><Download className="size-4" /> Export JSON</button>
                </div>
              </div>
            </section>
            <section className="panel p-6 sm:p-7 xl:col-span-2">
              <div className="flex items-start gap-4">
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent"><Upload className="size-5" /></div>
                <div>
                  <p className="eyebrow">Restore</p>
                  <h2 className="mt-2 font-display text-2xl font-semibold">Import a backup</h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Restore goals, characters, and log entries from a previously exported JSON file.</p>
                  <button disabled={loading} onClick={() => fileInput.current?.click()} className="mt-5 inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm font-medium hover:bg-muted disabled:opacity-50"><Upload className="size-4" /> Import JSON</button>
                  <input ref={fileInput} type="file" accept="application/json,.json" onChange={importData} className="hidden" />
                </div>
              </div>
            </section>
            <section className="panel border-destructive/20 p-6 sm:p-7 xl:col-span-2">
              <div className="flex items-start gap-4">
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-destructive/10 text-destructive"><AlertTriangle className="size-5" /></div>
                <div>
                  <p className="eyebrow text-destructive">Danger zone</p>
                  <h2 className="mt-2 font-display text-2xl font-semibold">Delete all data</h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Permanently delete all goals, characters, and log entries from this installation. Export a backup first if you want to keep them.</p>
                  <button disabled={loading} onClick={deleteAllData} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-destructive px-4 py-3 text-sm font-medium text-white disabled:opacity-50"><Trash2 className="size-4" /> Delete everything</button>
                </div>
              </div>
            </section>
            <section className="panel p-6 sm:p-7 xl:col-span-2">
              <p className="eyebrow">Account</p>
              <h2 className="mt-2 font-display text-2xl font-semibold">Session</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Sign out of this installation on this device.</p>
              {logoutError && <p role="alert" className="mt-4 text-sm text-destructive">{logoutError}</p>}
              <button type="button" disabled={isLoggingOut} onClick={logout} className="mt-5 inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm font-medium hover:bg-muted disabled:opacity-50"><LogOut className="size-4" />{isLoggingOut ? 'Signing out...' : 'Log out'}</button>
            </section>
            <section className="panel flex h-full flex-col p-6 sm:p-7 xl:col-start-3 xl:row-start-1 xl:row-span-3">
              <div className="grid size-11 place-items-center rounded-xl bg-accent/10 text-accent"><ExternalLink className="size-5" /></div>
              <p className="eyebrow mt-5">Credits & disclaimer</p>
              <h2 className="mt-2 font-display text-2xl font-semibold">About these estimates</h2>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">Wish, pity, and probability calculations are approximate and for guidance only. Actual outcomes may differ; no result is guaranteed.</p>
              <div className="mt-auto space-y-4 border-t border-border pt-5">
                <div>
                  <p className="text-xs text-muted-foreground">Repository</p>
                  <a href="https://git.sparklebox.net/sparkle/paimon-ledger" target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline">Paimon's Ledger <ExternalLink className="size-3.5" /></a>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Created by</p>
                  <a href="https://git.sparklebox.net/sparkle" target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline">Sparkle <ExternalLink className="size-3.5" /></a>
                </div>
              </div>
            </section>
          </div>
        </section>
      </div>
    </main>
  )
}
