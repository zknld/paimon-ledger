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
import { LanguageSwitcher, notifySidebarDataChanged, SIDEBAR_DATA_CHANGED_EVENT } from '@/components/sidebar'
import { interpolate, useLanguage } from '@/lib/i18n/context'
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

function inspectBackupPreview(
  fileName: string,
  contents: string,
  invalidJsonObjectMessage: string,
  unknownFormatMessage: string,
): PendingImport {
  const parsed = JSON.parse(contents) as {
    format?: unknown
    version?: unknown
    goals?: unknown
    logs?: unknown
    settings?: unknown
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(invalidJsonObjectMessage)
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
      : unknownFormatMessage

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
  const { t, formatNumber } = useLanguage()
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
        if (!response.ok) {
          if (active) setError(t.settings.profileLoadError)
          return
        }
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
        if (active) setError(t.settings.profileLoadError)
      }
    }

    void loadSettings()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadSettings)
    return () => {
      active = false
      window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadSettings)
    }
  }, [t.settings.profileLoadError])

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
      if (!response.ok) throw new Error(t.settings.saveSettingsError)
      hasUnsavedProfileChanges.current = false
      settingsSnapshotRef.current = JSON.stringify(nextSettings)
      notifySidebarDataChanged()
      setStatus(t.settings.saveStatisticsSuccess)
    } catch {
      setError(t.settings.saveSettingsError)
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
      if (!response.ok) throw new Error(t.settings.createBackupError)
      const backup = await response.json()
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `paimons-ledger-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setStatus(t.settings.exportSuccess)
    } catch {
      setError(t.settings.exportBackupError)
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
      setError(t.settings.fileTooLarge)
      return
    }
    try {
      const contents = await file.text()
      const preview = inspectBackupPreview(
        file.name,
        contents,
        t.settings.invalidJsonObject,
        t.settings.unknownJsonFormat,
      )
      setImportAcknowledged(false)
      setPendingImport(preview)
    } catch {
      setError(t.settings.invalidBackup)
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
      const result = (await response.json().catch(() => ({}))) as { imported?: number }
      if (!response.ok) throw new Error(t.settings.restoreBackupError)
      hasUnsavedProfileChanges.current = false
      settingsSnapshotRef.current = ''
      setPendingImport(null)
      setImportAcknowledged(false)
      notifySidebarDataChanged()
      setStatus(interpolate(t.settings.restoredGoals, {
        count: formatNumber(result.imported ?? 0),
        plural: result.imported === 1 ? '' : 's',
      }))
    } catch {
      setError(t.settings.restoreBackupError)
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
        setError(t.settings.deleteAllError)
        return
      }
      hasUnsavedProfileChanges.current = false
      settingsSnapshotRef.current = ''
      setSettings(EMPTY_SETTINGS)
      setShowDeleteDialog(false)
      setDeleteConfirmText('')
      notifySidebarDataChanged()
      setStatus(t.settings.deleteAllSuccess)
    } catch {
      setError(t.settings.serverError)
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
      if (!response.ok) throw new Error(t.settings.signOutError)
      window.location.replace('/login')
    } catch {
      setLogoutError(t.settings.signOutError)
      setIsLoggingOut(false)
    }
  }

  const effectiveCharWinRate = getWin50Percent(settings.characterStats)
  const effectiveWeaponWinRate = getWin50Percent(settings.weaponStats)
  const levelTwoRescueText = formatNumber(CAPTURING_RADIANCE_LEVEL_TWO_RATE, {
    style: 'percent',
    maximumFractionDigits: 1,
  })
  const levelTwoTotalText = formatNumber(CAPTURING_RADIANCE_LEVEL_TWO_TOTAL_RATE, {
    style: 'percent',
    maximumFractionDigits: 1,
  })

  const radianceStates = [
    {
      state: '0',
      badge: t.settings.rescueAtStart,
      featuredTotal: interpolate(t.settings.featuredProbability, {
        chance: formatNumber(CHARACTER_FEATURED_RATE, { style: 'percent', minimumFractionDigits: 1 }),
      }),
      title: t.settings.standardOdds,
      description: t.settings.standardOddsDescription,
      accentClass: 'border-border bg-background/40',
      badgeClass: 'bg-muted text-muted-foreground',
    },
    {
      state: '1',
      badge: t.settings.rescueStart,
      featuredTotal: interpolate(t.settings.featuredProbability, {
        chance: formatNumber(CHARACTER_FEATURED_RATE, { style: 'percent', minimumFractionDigits: 1 }),
      }),
      title: t.settings.defaultStartingState,
      description: t.settings.defaultStateDescription,
      accentClass: 'border-border bg-background/40',
      badgeClass: 'bg-muted text-foreground',
    },
    {
      state: '2',
      badge: interpolate(t.settings.rescueChance, { chance: `~${levelTwoRescueText}` }),
      featuredTotal: interpolate(t.settings.featuredProbability, { chance: `~${levelTwoTotalText}` }),
      title: t.settings.smallRescueChance,
      description: interpolate(t.settings.afterTwoLosses, { chance: levelTwoRescueText }),
      accentClass: 'border-accent-secondary/35 bg-accent-secondary/[0.07]',
      badgeClass: 'border border-accent-secondary/30 bg-accent-secondary/15 text-accent-secondary',
    },
    {
      state: '3',
      badge: t.settings.rescueOneHundred,
      featuredTotal: t.settings.featuredOneHundred,
      title: t.settings.guaranteedFeaturedFiveStar,
      description: t.settings.guaranteedRadianceDescription,
      accentClass: 'border-emerald-500/35 bg-emerald-500/[0.07]',
      badgeClass: 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
    },
  ]

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-[1280px] px-5 py-6 sm:px-8 lg:px-10 lg:py-9">
        <header className="border-b border-border/70 pb-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="eyebrow">{t.settings.preferences}</p>
              <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">{t.settings.pageTitle}</h1>
              <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
                {t.settings.pageDescription}
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-border bg-card/70 px-3 py-2">
              <span className="text-xs font-medium text-muted-foreground">{t.common.language}</span>
              <LanguageSwitcher />
            </div>
          </div>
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
              {t.settings.dismissMessage}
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
                  <p className="eyebrow">{t.settings.personalStatistics}</p>
                  <h2 className="mt-1 font-display text-xl font-bold">{t.settings.bannerHistory}</h2>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                    {t.settings.bannerHistoryDescription}
                  </p>
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-transform hover:-translate-y-0.5 disabled:opacity-50"
              >
                <Save className="size-4" />
                {loading ? t.settings.saving : t.settings.saveStatistics}
              </button>
            </div>

            {/* Explicit clarification banner */}
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-accent-secondary/25 bg-accent-secondary/[0.06] px-4 py-3 text-xs leading-relaxed text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-accent-secondary" />
              <p>
                {interpolate(t.settings.forecastClarification, {
                  characterRate: t.settings.characterWinRate,
                  weaponRate: t.settings.weaponSuccessRate,
                  totalFiveStars: t.settings.totalFiveStars,
                  averagePity: t.settings.historicalAveragePity,
                  referenceOnly: t.settings.referenceOnly,
                })}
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
                      <h3 className="text-base font-semibold">{t.settings.characters}</h3>
                      <p className="text-xs text-muted-foreground">{t.settings.characterBanners}</p>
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
                      ? interpolate(t.settings.customRate, {
                          rate: formatNumber(effectiveCharWinRate, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
                        })
                      : interpolate(t.settings.standardRate, {
                          rate: formatNumber(CHARACTER_FEATURED_RATE, { style: 'percent', maximumFractionDigits: 0 }),
                        })}
                  </span>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="field">
                    <FieldLabel label={t.settings.winRateField} tag="forecast" />
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={settings.characterStats.win50Percent ?? ''}
                        onChange={(event) => updateNumericField('characterStats', 'win50Percent', event.target.value)}
                        placeholder={t.settings.defaultFifty}
                        className="min-w-0 flex-1"
                      />
                      {settings.characterStats.win50Percent !== undefined && (
                        <button
                          type="button"
                          title={t.settings.resetToFifty}
                          onClick={() => resetRateField('characterStats')}
                          className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground hover:text-foreground"
                        >
                          <RotateCcw className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </label>
                  <label className="field">
                    <FieldLabel label={t.settings.wins} tag="info" />
                    <input
                      type="number"
                      min="0"
                      value={settings.characterStats.win50Wins ?? ''}
                      onChange={(event) => updateNumericField('characterStats', 'win50Wins', event.target.value)}
                      placeholder={t.settings.optional}
                    />
                  </label>
                  <label className="field">
                    <FieldLabel label={t.settings.totalPulled} tag="info" />
                    <input
                      type="number"
                      min="0"
                      value={settings.characterStats.totalFiveStars ?? ''}
                      onChange={(event) => updateNumericField('characterStats', 'totalFiveStars', event.target.value)}
                      placeholder={t.settings.infoOnly}
                    />
                  </label>
                  <label className="field">
                    <FieldLabel label={t.settings.averagePity} tag="info" />
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      max="89"
                      value={settings.characterStats.pityAverage ?? ''}
                      onChange={(event) => updateNumericField('characterStats', 'pityAverage', event.target.value)}
                      placeholder={t.settings.infoOnly}
                    />
                  </label>
                </div>
                <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
                  {t.settings.sampleSizeNote}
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
                      <h3 className="text-base font-semibold">{t.settings.weapons}</h3>
                      <p className="text-xs text-muted-foreground">{t.settings.weaponBanners}</p>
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
                      ? interpolate(t.settings.customRate, {
                          rate: formatNumber(effectiveWeaponWinRate, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
                        })
                      : interpolate(t.settings.standardRate, {
                          rate: formatNumber(WEAPON_TARGET_RATE, { style: 'percent', maximumFractionDigits: 1 }),
                        })}
                  </span>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="field">
                    <FieldLabel label={t.settings.targetWeaponRate} tag="forecast" />
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={settings.weaponStats.win50Percent ?? ''}
                        onChange={(event) => updateNumericField('weaponStats', 'win50Percent', event.target.value)}
                        placeholder={t.settings.defaultWeaponRate}
                        className="min-w-0 flex-1"
                      />
                      {settings.weaponStats.win50Percent !== undefined && (
                        <button
                          type="button"
                          title={t.settings.resetToWeaponRate}
                          onClick={() => resetRateField('weaponStats')}
                          className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-muted-foreground hover:text-foreground"
                        >
                          <RotateCcw className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </label>
                  <label className="field">
                    <FieldLabel label={t.settings.targetWeaponWins} tag="info" />
                    <input
                      type="number"
                      min="0"
                      value={settings.weaponStats.win50Wins ?? ''}
                      onChange={(event) => updateNumericField('weaponStats', 'win50Wins', event.target.value)}
                      placeholder={t.settings.optional}
                    />
                  </label>
                  <label className="field">
                    <FieldLabel label={t.settings.totalPulled} tag="info" />
                    <input
                      type="number"
                      min="0"
                      value={settings.weaponStats.totalFiveStars ?? ''}
                      onChange={(event) => updateNumericField('weaponStats', 'totalFiveStars', event.target.value)}
                      placeholder={t.settings.infoOnly}
                    />
                  </label>
                  <label className="field">
                    <FieldLabel label={t.settings.averagePity} tag="info" />
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      max="79"
                      value={settings.weaponStats.pityAverage ?? ''}
                      onChange={(event) => updateNumericField('weaponStats', 'pityAverage', event.target.value)}
                      placeholder={t.settings.infoOnly}
                    />
                  </label>
                </div>
                <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
                  {t.settings.weaponRateNote}
                </p>
              </section>
            </div>
          </form>

          {/* SECTION 2: CAPTURING RADIANCE GUIDE */}
          <section aria-labelledby="cr-guide-title" className="panel p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <p className="eyebrow text-accent-secondary">{t.settings.radianceGuide}</p>
                <h2 id="cr-guide-title" className="mt-1 font-display text-xl font-bold">{t.settings.radianceHowItWorks}</h2>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  {interpolate(t.settings.radianceDescription, {
                    model: 'r₂ = 1/22',
                    chance: t.settings.globalRate,
                  })}
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-accent-secondary/30 bg-accent-secondary/10 px-3 py-1 text-xs font-semibold text-accent-secondary">
                {t.settings.globalRate}
              </span>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {radianceStates.map((item) => (
                <div key={item.state} className={`flex flex-col justify-between rounded-xl border p-4 ${item.accentClass}`}>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-2xl font-bold text-foreground">
                        {interpolate(t.settings.state, { state: formatNumber(Number(item.state)) })}
                      </span>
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
              <p><strong className="text-foreground">{t.settings.winFiftyHeading}</strong> {t.settings.winFiftyDetail}</p>
              <p><strong className="text-foreground">{t.settings.loseFiftyHeading}</strong> {t.settings.loseFiftyDetail}</p>
              <p><strong className="text-foreground">{t.settings.radianceTriggersHeading}</strong> {t.settings.radianceTriggersDetail}</p>
              <p><strong className="text-foreground">{t.settings.guaranteedFiveHeading}</strong> {t.settings.guaranteedFiveDetail}</p>
            </div>
          </section>

          {/* SECTION 3: JSON BACKUPS */}
          <section aria-labelledby="data-management-title" className="panel p-5 sm:p-6">
            <div className="border-b border-border/70 pb-4">
              <p className="eyebrow">{t.settings.backups}</p>
              <h2 id="data-management-title" className="mt-1 font-display text-xl font-bold">{t.settings.exportRestore}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t.settings.backupDescription}
              </p>
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-background/35 p-5 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent">
                    <Download className="size-5" />
                  </span>
                  <div>
                    <h3 className="font-semibold">{t.settings.exportBackup}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {t.settings.exportDescription}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={exportData}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
                >
                  <FileJson className="size-4" /> {t.settings.exportJson}
                </button>
              </div>

              <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-background/35 p-5 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-secondary/12 text-accent-secondary">
                    <Upload className="size-5" />
                  </span>
                  <div>
                    <h3 className="font-semibold">{t.settings.restoreJson}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {t.settings.restoreDescription}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => fileInput.current?.click()}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
                >
                  <Upload className="size-4" /> {t.settings.chooseFile}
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
                  <p className="eyebrow text-destructive">{t.settings.dangerZone}</p>
                  <h2 id="danger-zone-title" className="mt-1 font-display text-lg font-bold">{t.settings.deleteAllData}</h2>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                    {t.settings.dangerDescription}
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
                <Trash2 className="size-4" /> {t.settings.deleteAllData}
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
                  <p className="eyebrow">{t.settings.about}</p>
                  <h2 className="mt-1 font-display text-base font-semibold">{t.settings.estimateDisclaimer}</h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {t.settings.estimateDescription}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 border-t border-border/60 pt-3 text-xs">
                    <a href="https://git.sparklebox.net/sparkle/paimon-ledger" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline">
                      {t.settings.repository} <ExternalLink className="size-3.5" />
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
                  <p className="eyebrow">{t.settings.session}</p>
                  <h2 className="mt-1 font-display text-base font-semibold">{t.settings.signOut}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{t.settings.signOutDescription}</p>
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
                {isLoggingOut ? t.settings.signingOut : t.settings.logOut}
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Double Confirmation Modal: Restore JSON Backup */}
      {pendingImport && (
        <AppDialog
          ariaLabel={t.settings.restoreConfirmationAria}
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
                <p className="eyebrow text-amber-300">{t.settings.confirmRestore}</p>
                <h2 className="mt-1 font-display text-xl font-bold">{t.settings.replaceData}</h2>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              <p className="text-sm leading-relaxed text-muted-foreground">
                {interpolate(t.settings.restoreWarning, { file: pendingImport.fileName })}
              </p>

              <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-background/50 p-3.5 text-center">
                <div>
                  <p className="font-display text-lg font-bold text-foreground">{pendingImport.goalCount}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {interpolate(t.settings.goalCount, { plural: pendingImport.goalCount === 1 ? '' : 's' })}
                  </p>
                </div>
                <div>
                  <p className="font-display text-lg font-bold text-foreground">{pendingImport.logCount}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {pendingImport.logCount === 1 ? t.settings.logEntryCountSingular : t.settings.logEntryCountPlural}
                  </p>
                </div>
                <div>
                  <p className="font-display text-lg font-bold text-foreground">{pendingImport.hasSettings ? t.settings.yes : t.settings.no}</p>
                  <p className="text-[11px] text-muted-foreground">{t.settings.settings}</p>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                {interpolate(t.settings.detectedFormat, { format: pendingImport.formatLabel })}
              </p>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3 text-xs leading-relaxed text-foreground">
                <input
                  type="checkbox"
                  checked={importAcknowledged}
                  onChange={(event) => setImportAcknowledged(event.target.checked)}
                  className="mt-0.5 size-4 accent-amber-400"
                />
                <span>{t.settings.restoreAcknowledgment}</span>
              </label>

              <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-col-reverse gap-2 border-t border-border bg-card px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  disabled={loading}
                  onClick={exportData}
                  className="inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="size-3.5" /> {t.settings.backupFirst}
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
                    {t.settings.cancel}
                  </button>
                  <button
                    type="button"
                    data-dialog-primary="true"
                    disabled={!importAcknowledged || loading}
                    onClick={confirmImportData}
                  >
                    {loading ? t.settings.restoring : t.settings.restoreBackup}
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
          ariaLabel={t.settings.deleteConfirmationAria}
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
                <p className="eyebrow text-destructive">{t.settings.irreversible}</p>
                <h2 className="mt-1 font-display text-xl font-bold">{t.settings.deleteDataQuestion}</h2>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              <p className="text-sm leading-relaxed text-muted-foreground">
                {interpolate(t.settings.deletionWarning, {
                  goals: t.settings.everyGoal,
                  characters: t.settings.characterTarget,
                  entries: t.settings.logbookEntry,
                  statistics: t.settings.personalBannerStatistic,
                })}
              </p>

              <label className="field">
                <span>
                  {t.settings.typeDelete}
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
                  <Download className="size-3.5" />                   {t.settings.backupFirst}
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
                    {t.settings.cancel}
                  </button>
                  <button
                    type="button"
                    data-dialog-danger="true"
                    disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE' || loading}
                    onClick={confirmDeleteAllData}
                  >
                    {loading ? t.settings.deleting : t.settings.deletePermanently}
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
  const { t } = useLanguage()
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
        {tag === 'forecast' ? t.settings.affectsForecast : t.settings.infoOnly}
      </span>
    </span>
  )
}
