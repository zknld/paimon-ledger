'use client'

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileJson,
  Info,
  LogOut,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Sword,
  Trash2,
  Upload,
  UsersRound,
} from 'lucide-react'
import { AppDialog } from '@/components/app-dialog'
import { notifySidebarDataChanged, SIDEBAR_DATA_CHANGED_EVENT } from '@/components/sidebar'
import {
  getWin50Percent,
  hasPersonalGachaStats,
  normalizeUserStatsConfig,
  type UserProfileSettings,
  type UserStatsConfig,
} from '@/lib/user-profile'
import {
  CAPTURING_RADIANCE_LEVEL_TWO_RATE,
  CAPTURING_RADIANCE_LEVEL_TWO_TOTAL_RATE,
  CHARACTER_FEATURED_RATE,
  WEAPON_TARGET_RATE,
} from '@/lib/calculations'

type UserSettings = UserProfileSettings

type PendingImport = {
  fileName: string
  contents: string
  goalCount: number
  logCount: number
  hasSettings: boolean
  formatLabel: string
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

function formatPercent(probability: number, maximumFractionDigits = 1) {
  return new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits }).format(probability)
}

function inspectBackupPreview(fileName: string, contents: string): PendingImport {
  const parsed = JSON.parse(contents) as {
    format?: unknown
    version?: unknown
    goals?: unknown
    logs?: unknown
    settings?: unknown
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('The selected file is not a valid JSON object.')
  }
  const goals = Array.isArray(parsed.goals) ? parsed.goals : []
  const legacyLogCount = goals.reduce<number>((total, goal) => {
    if (goal && typeof goal === 'object' && Array.isArray((goal as { logs?: unknown }).logs)) {
      return total + (goal as { logs: unknown[] }).logs.length
    }
    return total
  }, 0)
  const logCount = Array.isArray(parsed.logs) ? parsed.logs.length : legacyLogCount
  const formatLabel =
    typeof parsed.format === 'string'
      ? `${parsed.format}${typeof parsed.version === 'number' ? ` (v${parsed.version})` : ''}`
      : 'Unknown JSON format'

  return {
    fileName,
    contents,
    goalCount: goals.length,
    logCount,
    hasSettings: Boolean(parsed.settings && typeof parsed.settings === 'object'),
    formatLabel,
  }
}

export default function SettingsPage() {
  const fileInput = useRef<HTMLInputElement>(null)
  const hasUnsavedProfileChanges = useRef(false)
  const settingsSnapshotRef = useRef('')

  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [settings, setSettings] = useState<UserSettings>(EMPTY_SETTINGS)

  // Double-confirmation modal states
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null)
  const [importAcknowledged, setImportAcknowledged] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')

  useEffect(() => {
    let active = true
    async function loadSettings() {
      if (hasUnsavedProfileChanges.current) return
      try {
        const response = await fetch('/api/profile', { cache: 'no-store' })
        if (!response.ok) return
        const loaded = (await response.json()) as UserSettings
        if (!active || hasUnsavedProfileChanges.current) return
        const normalized: UserSettings = {
          profileSource: loaded.profileSource ?? 'average',
          characterStats: normalizeUserStatsConfig(loaded.characterStats),
          weaponStats: normalizeUserStatsConfig(loaded.weaponStats),
          lifetime: loaded.lifetime ?? {},
        }
        const snapshot = JSON.stringify(normalized)
        if (snapshot === settingsSnapshotRef.current) return
        settingsSnapshotRef.current = snapshot
        setSettings(normalized)
      } catch {
        // Keep current defaults when profile cannot be fetched.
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

  function resetRateField(group: 'characterStats' | 'weaponStats') {
    hasUnsavedProfileChanges.current = true
    setSettings((current) => ({
      ...current,
      [group]: {
        ...current[group],
        win50Percent: undefined,
      },
    }))
  }

  async function saveProfileSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    setLoading(true)
    setError('')
    setStatus('')

    try {
      const nextSettings: UserSettings = {
        profileSource:
          hasPersonalGachaStats(settings.characterStats) || hasPersonalGachaStats(settings.weaponStats)
            ? 'manual'
            : 'average',
        characterStats: settings.characterStats,
        weaponStats: settings.weaponStats,
        lifetime: settings.lifetime,
      }
      const backup = {
        format: 'primometa.backup',
        version: 2,
        exportedAt: new Date().toISOString(),
        settings: nextSettings,
        goals: [],
      }

      const response = await fetch('/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(backup),
      })
      const result = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) throw new Error(result.error ?? 'Could not save your settings.')
      hasUnsavedProfileChanges.current = false
      settingsSnapshotRef.current = JSON.stringify(nextSettings)
      notifySidebarDataChanged()
      setStatus('Personal banner statistics saved.')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save your settings.')
    } finally {
      setLoading(false)
    }
  }

  async function exportData() {
    if (loading) return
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

  async function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setStatus('')
    if (file.size > 10 * 1024 * 1024) {
      setError('The selected backup file is too large (maximum 10 MB).')
      return
    }
    try {
      const contents = await file.text()
      const preview = inspectBackupPreview(file.name, contents)
      setImportAcknowledged(false)
      setPendingImport(preview)
    } catch (parseError) {
      setError(parseError instanceof Error ? `Could not read backup file: ${parseError.message}` : 'The selected file is not valid JSON.')
    }
  }

  async function confirmImportData() {
    if (!pendingImport || !importAcknowledged || loading) return
    setLoading(true)
    setError('')
    setStatus('')
    try {
      const response = await fetch('/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: pendingImport.contents,
      })
      const result = (await response.json().catch(() => ({}))) as { error?: string; imported?: number }
      if (!response.ok) throw new Error(result.error ?? 'Could not restore the backup.')
      hasUnsavedProfileChanges.current = false
      settingsSnapshotRef.current = ''
      setPendingImport(null)
      setImportAcknowledged(false)
      notifySidebarDataChanged()
      setStatus(`Backup restored: imported ${result.imported ?? 0} goal${result.imported === 1 ? '' : 's'}.`)
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Could not restore the backup.')
    } finally {
      setLoading(false)
    }
  }

  async function confirmDeleteAllData() {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE' || loading) return
    setLoading(true)
    setError('')
    setStatus('')
    try {
      const response = await fetch('/api/backup', { method: 'DELETE' })
      if (!response.ok) {
        setError('Could not delete all data.')
        return
      }
      hasUnsavedProfileChanges.current = false
      settingsSnapshotRef.current = ''
      setSettings(EMPTY_SETTINGS)
      setShowDeleteDialog(false)
      setDeleteConfirmText('')
      notifySidebarDataChanged()
      setStatus('All data has been permanently deleted.')
    } catch {
      setError('Could not reach the server. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function logout() {
    if (isLoggingOut) return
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

  const effectiveCharWinRate = getWin50Percent(settings.characterStats)
  const effectiveWeaponWinRate = getWin50Percent(settings.weaponStats)
  const levelTwoRescueText = formatPercent(CAPTURING_RADIANCE_LEVEL_TWO_RATE, 1)
  const levelTwoTotalText = formatPercent(CAPTURING_RADIANCE_LEVEL_TWO_TOTAL_RATE, 1)

  const radianceStates = [
    {
      state: '0',
      badge: '0% rescue',
      featuredTotal: '50.0% featured',
      title: 'Standard odds',
      description: 'After winning a 50/50 at State 1 or 0. Normal 50/50 with no Capturing Radiance bonus.',
      accentClass: 'border-border bg-background/40',
      badgeClass: 'bg-muted text-muted-foreground',
    },
    {
      state: '1',
      badge: '0% rescue · Start',
      featuredTotal: '50.0% featured',
      title: 'Default starting state',
      description: 'Initial state for new accounts and where the counter resets right after Capturing Radiance triggers.',
      accentClass: 'border-border bg-background/40',
      badgeClass: 'bg-muted text-foreground',
    },
    {
      state: '2',
      badge: `~${levelTwoRescueText} rescue`,
      featuredTotal: `~${levelTwoTotalText} featured`,
      title: 'Small rescue chance',
      description: `After 2 losses in a row. On your next missed 50/50, Radiance has a ~${levelTwoRescueText} chance to save it.`,
      accentClass: 'border-accent-secondary/35 bg-accent-secondary/[0.07]',
      badgeClass: 'border border-accent-secondary/30 bg-accent-secondary/15 text-accent-secondary',
    },
    {
      state: '3',
      badge: '100% rescue',
      featuredTotal: '100% featured',
      title: 'Guaranteed featured 5★',
      description: 'After 3 losses in a row. Your next 50/50 is guaranteed to trigger Capturing Radiance and give the featured character.',
      accentClass: 'border-emerald-500/35 bg-emerald-500/[0.07]',
      badgeClass: 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
    },
  ]

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-[1280px] px-5 py-6 sm:px-8 lg:px-10 lg:py-9">
        <header className="border-b border-border/70 pb-6">
          <p className="eyebrow">Preferences</p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">Settings</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
            Tune forecast rates, understand how Capturing Radiance works, and manage your JSON backups safely.
          </p>
        </header>

        {(status || error) && (
          <div
            role={error ? 'alert' : 'status'}
            className={`mt-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              error
                ? 'border-destructive/30 bg-destructive/10 text-destructive'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            <span>{error || status}</span>
            <button
              type="button"
              onClick={() => {
                setError('')
                setStatus('')
              }}
              className="shrink-0 text-xs font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="mt-7 space-y-7">
          {/* SECTION 1: PERSONAL STATISTICS */}
          <form onSubmit={saveProfileSettings} className="panel p-5 sm:p-6">
            <div className="flex flex-col gap-4 border-b border-border/70 pb-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent">
                  <Sparkles className="size-5" />
                </span>
                <div>
                  <p className="eyebrow">1 · Personal Statistics</p>
                  <h2 className="mt-1 font-display text-xl font-bold">Personal banner history</h2>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                    Log your past pull stats if you want custom forecasts. Leave any rate blank to use HoYoverse's official default odds.
                  </p>
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-transform hover:-translate-y-0.5 disabled:opacity-50"
              >
                <Save className="size-4" />
                {loading ? 'Saving...' : 'Save statistics'}
              </button>
            </div>

            {/* Explicit clarification banner */}
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-accent-secondary/25 bg-accent-secondary/[0.06] px-4 py-3 text-xs leading-relaxed text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-accent-secondary" />
              <p>
                <strong className="text-foreground">What actually changes your forecast?</strong> Only your{' '}
                <strong className="text-foreground">Character 50/50 win rate</strong> and{' '}
                <strong className="text-foreground">Weapon target success rate</strong> change projections.{' '}
                <strong className="text-foreground">Total 5★</strong> and{' '}
                <strong className="text-foreground">historical average pity</strong> are{' '}
                <span className="underline decoration-dotted">for your reference only</span> and never alter the official soft-pity curve.
              </p>
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {/* Characters */}
              <section className="min-w-0 rounded-xl border border-border bg-background/35 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/60 pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-8 place-items-center rounded-lg bg-accent/12 text-accent">
                      <UsersRound className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-base font-semibold">Characters</h3>
                      <p className="text-xs text-muted-foreground">Event character banners</p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      effectiveCharWinRate !== undefined
                        ? 'border-accent/35 bg-accent/12 text-accent'
                        : 'border-border bg-muted/60 text-muted-foreground'
                    }`}
                  >
                    {effectiveCharWinRate !== undefined
                      ? `Custom: ${effectiveCharWinRate.toFixed(1)}%`
                      : `Standard: ${formatPercent(CHARACTER_FEATURED_RATE, 0)}`}
                  </span>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="field">
                    <FieldLabel label="50/50 win rate %" tag="forecast" />
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={settings.characterStats.win50Percent ?? ''}
                        onChange={(event) => updateNumericField('characterStats', 'win50Percent', event.target.value)}
                        placeholder="50 (default)"
                        className="min-w-0 flex-1"
                      />
                      {settings.characterStats.win50Percent !== undefined && (
                        <button
                          type="button"
                          title="Reset to standard 50%"
                          onClick={() => resetRateField('characterStats')}
                          className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground hover:text-foreground"
                        >
                          <RotateCcw className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </label>
                  <label className="field">
                    <FieldLabel label="50/50 wins" tag="info" />
                    <input
                      type="number"
                      min="0"
                      value={settings.characterStats.win50Wins ?? ''}
                      onChange={(event) => updateNumericField('characterStats', 'win50Wins', event.target.value)}
                      placeholder="Optional"
                    />
                  </label>
                  <label className="field">
                    <FieldLabel label="Total 5★ pulled" tag="info" />
                    <input
                      type="number"
                      min="0"
                      value={settings.characterStats.totalFiveStars ?? ''}
                      onChange={(event) => updateNumericField('characterStats', 'totalFiveStars', event.target.value)}
                      placeholder="Info only"
                    />
                  </label>
                  <label className="field">
                    <FieldLabel label="Average pity" tag="info" />
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      max="89"
                      value={settings.characterStats.pityAverage ?? ''}
                      onChange={(event) => updateNumericField('characterStats', 'pityAverage', event.target.value)}
                      placeholder="Info only"
                    />
                  </label>
                </div>
                <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
                  Total 5★ includes guaranteed pulls. Small sample sizes can skew your custom win rate—use 50% if unsure.
                </p>
              </section>

              {/* Weapons */}
              <section className="min-w-0 rounded-xl border border-border bg-background/35 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/60 pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-8 place-items-center rounded-lg bg-accent-secondary/12 text-accent-secondary">
                      <Sword className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-base font-semibold">Weapons</h3>
                      <p className="text-xs text-muted-foreground">Epitome Invocation banners</p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      effectiveWeaponWinRate !== undefined
                        ? 'border-accent-secondary/35 bg-accent-secondary/12 text-accent-secondary'
                        : 'border-border bg-muted/60 text-muted-foreground'
                    }`}
                  >
                    {effectiveWeaponWinRate !== undefined
                      ? `Custom: ${effectiveWeaponWinRate.toFixed(1)}%`
                      : `Standard: ${formatPercent(WEAPON_TARGET_RATE, 1)}`}
                  </span>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="field">
                    <FieldLabel label="Target weapon rate %" tag="forecast" />
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={settings.weaponStats.win50Percent ?? ''}
                        onChange={(event) => updateNumericField('weaponStats', 'win50Percent', event.target.value)}
                        placeholder="37.5 (default)"
                        className="min-w-0 flex-1"
                      />
                      {settings.weaponStats.win50Percent !== undefined && (
                        <button
                          type="button"
                          title="Reset to standard 37.5%"
                          onClick={() => resetRateField('weaponStats')}
                          className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground hover:text-foreground"
                        >
                          <RotateCcw className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </label>
                  <label className="field">
                    <FieldLabel label="Target weapon wins" tag="info" />
                    <input
                      type="number"
                      min="0"
                      value={settings.weaponStats.win50Wins ?? ''}
                      onChange={(event) => updateNumericField('weaponStats', 'win50Wins', event.target.value)}
                      placeholder="Optional"
                    />
                  </label>
                  <label className="field">
                    <FieldLabel label="Total 5★ pulled" tag="info" />
                    <input
                      type="number"
                      min="0"
                      value={settings.weaponStats.totalFiveStars ?? ''}
                      onChange={(event) => updateNumericField('weaponStats', 'totalFiveStars', event.target.value)}
                      placeholder="Info only"
                    />
                  </label>
                  <label className="field">
                    <FieldLabel label="Average pity" tag="info" />
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      max="79"
                      value={settings.weaponStats.pityAverage ?? ''}
                      onChange={(event) => updateNumericField('weaponStats', 'pityAverage', event.target.value)}
                      placeholder="Info only"
                    />
                  </label>
                </div>
                <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
                  Applies when pulling a 5★ without a Fate Point. With 1 Fate Point, your chosen weapon is always guaranteed.
                </p>
              </section>
            </div>
          </form>

          {/* SECTION 2: CAPTURING RADIANCE GUIDE */}
          <section aria-labelledby="cr-guide-title" className="panel p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <p className="eyebrow text-accent-secondary">2 · Capturing Radiance Guide</p>
                <h2 id="cr-guide-title" className="mt-1 font-display text-xl font-bold">How the 0–3 loss counter works</h2>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  Capturing Radiance protects you from long 50/50 losing streaks on character banners. Using the calibrated{' '}
                  <code className="rounded bg-muted px-1.5 py-0.5 text-xs">r₂ = 1/22</code> model, the long-run featured chance converges to{' '}
                  <strong className="text-foreground">~55% overall</strong>. (Weapon banners do not use this system.)
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-accent-secondary/30 bg-accent-secondary/10 px-3 py-1 text-xs font-semibold text-accent-secondary">
                ~55% global rate
              </span>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {radianceStates.map((item) => (
                <div key={item.state} className={`flex flex-col justify-between rounded-xl border p-4 ${item.accentClass}`}>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-2xl font-bold text-foreground">State {item.state}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${item.badgeClass}`}>
                        {item.badge}
                      </span>
                    </div>
                    <p className="mt-2 text-xs font-semibold text-foreground">{item.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.description}</p>
                  </div>
                  <p className="mt-3 border-t border-border/50 pt-2.5 text-[11px] font-semibold text-foreground/90">
                    {item.featuredTotal}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-4 grid gap-2 rounded-xl border border-border/60 bg-background/35 p-4 text-xs text-muted-foreground sm:grid-cols-2 lg:grid-cols-4">
              <p><strong className="text-foreground">Win a 50/50:</strong> Counter goes down by 1 (minimum 0).</p>
              <p><strong className="text-foreground">Lose without rescue:</strong> Counter goes up by 1 (maximum 3).</p>
              <p><strong className="text-foreground">Radiance triggers:</strong> Counter resets back to 1.</p>
              <p><strong className="text-foreground">Guaranteed 5★:</strong> Counter stays unchanged.</p>
            </div>
          </section>

          {/* SECTION 3: JSON BACKUPS */}
          <section aria-labelledby="data-management-title" className="panel p-5 sm:p-6">
            <div className="border-b border-border/70 pb-4">
              <p className="eyebrow">3 · JSON Backups</p>
              <h2 id="data-management-title" className="mt-1 font-display text-xl font-bold">Export & restore your data</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Save a local JSON snapshot containing all goals, characters, logbook entries, and personal statistics.
              </p>
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-background/35 p-5 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent">
                    <Download className="size-5" />
                  </span>
                  <div>
                    <h3 className="font-semibold">Export backup</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Download everything as a safe `.json` file you can keep or move to another device.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={exportData}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
                >
                  <FileJson className="size-4" /> Export JSON
                </button>
              </div>

              <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-background/35 p-5 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-secondary/12 text-accent-secondary">
                    <Upload className="size-5" />
                  </span>
                  <div>
                    <h3 className="font-semibold">Restore JSON</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Choose a backup file to preview what it contains before confirming the overwrite.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => fileInput.current?.click()}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
                >
                  <Upload className="size-4" /> Choose file
                </button>
                <input ref={fileInput} type="file" accept="application/json,.json" onChange={handleFileSelected} className="hidden" />
              </div>
            </div>
          </section>

          {/* SECTION 4: DANGER ZONE */}
          <section aria-labelledby="danger-zone-title" className="rounded-2xl border border-destructive/35 bg-destructive/[0.06] p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-destructive/15 text-destructive">
                  <AlertTriangle className="size-5" />
                </span>
                <div>
                  <p className="eyebrow text-destructive">4 · Danger Zone</p>
                  <h2 id="danger-zone-title" className="mt-1 font-display text-lg font-bold">Delete all data</h2>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                    Permanently wipe every goal, character target, logbook entry, and saved personal statistic. This cannot be undone.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setDeleteConfirmText('')
                  setShowDeleteDialog(true)
                }}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-destructive px-4 text-sm font-semibold text-white hover:bg-destructive/90 disabled:opacity-50"
              >
                <Trash2 className="size-4" /> Delete all data
              </button>
            </div>
          </section>

          {/* Secondary Info Row: About & Sign Out */}
          <section className="grid gap-4 lg:grid-cols-2">
            <div className="panel p-5 sm:p-6">
              <div className="flex items-start gap-3.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <Info className="size-4.5" />
                </span>
                <div>
                  <p className="eyebrow">About</p>
                  <h2 className="mt-1 font-display text-base font-semibold">Estimate disclaimer</h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    Probabilities use discrete convolution over whole executable wishes; leftover primogems stay in your balance. Estimates are for planning only and do not guarantee pull outcomes.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 border-t border-border/60 pt-3 text-xs">
                    <a href="https://git.sparklebox.net/sparkle/paimon-ledger" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline">
                      Repository <ExternalLink className="size-3.5" />
                    </a>
                    <a href="https://git.sparklebox.net/sparkle" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline">
                      Sparkle <ExternalLink className="size-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            </div>

            <div className="panel flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
              <div className="flex items-start gap-3.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <LogOut className="size-4.5" />
                </span>
                <div>
                  <p className="eyebrow">Session</p>
                  <h2 className="mt-1 font-display text-base font-semibold">Sign out</h2>
                  <p className="mt-1 text-xs text-muted-foreground">Close your session on this browser.</p>
                  {logoutError && <p role="alert" className="mt-2 text-xs text-destructive">{logoutError}</p>}
                </div>
              </div>
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={logout}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
              >
                <LogOut className="size-4" />
                {isLoggingOut ? 'Signing out...' : 'Log out'}
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Double Confirmation Modal: Restore JSON Backup */}
      {pendingImport && (
        <AppDialog
          ariaLabel="Confirm JSON backup restore"
          onClose={() => {
            if (!loading) {
              setPendingImport(null)
              setImportAcknowledged(false)
            }
          }}
        >
          <div className="mx-auto my-auto w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-300">
                <ShieldAlert className="size-5" />
              </span>
              <div>
                <p className="eyebrow text-amber-300">Confirm restore</p>
                <h2 className="mt-1 font-display text-xl font-bold">Replace current data?</h2>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              <p className="text-sm leading-relaxed text-muted-foreground">
                Restoring <strong className="text-foreground">{pendingImport.fileName}</strong> will overwrite your existing goals, character targets, logbook entries, and settings.
              </p>

              <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-background/50 p-3.5 text-center">
                <div>
                  <p className="font-display text-lg font-bold text-foreground">{pendingImport.goalCount}</p>
                  <p className="text-[11px] text-muted-foreground">Goal{pendingImport.goalCount === 1 ? '' : 's'}</p>
                </div>
                <div>
                  <p className="font-display text-lg font-bold text-foreground">{pendingImport.logCount}</p>
                  <p className="text-[11px] text-muted-foreground">Log entr{pendingImport.logCount === 1 ? 'y' : 'ies'}</p>
                </div>
                <div>
                  <p className="font-display text-lg font-bold text-foreground">{pendingImport.hasSettings ? 'Yes' : 'No'}</p>
                  <p className="text-[11px] text-muted-foreground">Settings</p>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">Detected format: {pendingImport.formatLabel}</p>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3 text-xs leading-relaxed text-foreground">
                <input
                  type="checkbox"
                  checked={importAcknowledged}
                  onChange={(event) => setImportAcknowledged(event.target.checked)}
                  className="mt-0.5 size-4 accent-amber-400"
                />
                <span>I understand this will replace all current data saved in Paimon's Ledger.</span>
              </label>

              <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-col-reverse gap-2 border-t border-border bg-card px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  disabled={loading}
                  onClick={exportData}
                  className="inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="size-3.5" /> Backup first
                </button>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setPendingImport(null)
                      setImportAcknowledged(false)
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-dialog-primary="true"
                    disabled={!importAcknowledged || loading}
                    onClick={confirmImportData}
                  >
                    {loading ? 'Restoring...' : 'Restore backup'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </AppDialog>
      )}

      {/* Double Confirmation Modal: Delete All Data */}
      {showDeleteDialog && (
        <AppDialog
          ariaLabel="Confirm permanent data deletion"
          onClose={() => {
            if (!loading) {
              setShowDeleteDialog(false)
              setDeleteConfirmText('')
            }
          }}
        >
          <div className="mx-auto my-auto w-full max-w-lg rounded-2xl border border-destructive/40 bg-card p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-destructive/15 text-destructive">
                <AlertTriangle className="size-5" />
              </span>
              <div>
                <p className="eyebrow text-destructive">Irreversible action</p>
                <h2 className="mt-1 font-display text-xl font-bold">Delete all data?</h2>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              <p className="text-sm leading-relaxed text-muted-foreground">
                This will permanently remove <strong className="text-foreground">every goal</strong>,{' '}
                <strong className="text-foreground">character target</strong>,{' '}
                <strong className="text-foreground">logbook entry</strong>, and{' '}
                <strong className="text-foreground">personal banner statistic</strong>. There is no undo.
              </p>

              <label className="field">
                <span>
                  Type <code className="rounded bg-destructive/15 px-1.5 py-0.5 font-bold text-destructive">DELETE</code> to confirm
                </span>
                <input
                  type="text"
                  autoComplete="off"
                  placeholder="DELETE"
                  value={deleteConfirmText}
                  onChange={(event) => setDeleteConfirmText(event.target.value)}
                />
              </label>

              <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-col-reverse gap-2 border-t border-border bg-card px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  disabled={loading}
                  onClick={exportData}
                  className="inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="size-3.5" /> Export first
                </button>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setShowDeleteDialog(false)
                      setDeleteConfirmText('')
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-dialog-danger="true"
                    disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE' || loading}
                    onClick={confirmDeleteAllData}
                  >
                    {loading ? 'Deleting...' : 'Delete permanently'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </AppDialog>
      )}
    </main>
  )
}

function FieldLabel({ label, tag }: { label: string; tag: 'forecast' | 'info' }) {
  return (
    <span className="flex flex-wrap items-center justify-between gap-1.5">
      <span>{label}</span>
      <span
        className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
          tag === 'forecast'
            ? 'bg-accent/15 text-accent'
            : 'bg-muted text-muted-foreground'
        }`}
      >
        {tag === 'forecast' ? 'Affects forecast' : 'Info only'}
      </span>
    </span>
  )
}
