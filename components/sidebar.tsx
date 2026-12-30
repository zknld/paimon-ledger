'use client'

import { createContext, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { fetchJson, invalidatePendingJsonRequests } from '@/lib/client-fetch'
import { ChangelogDialogGate } from '@/components/changelog-dialog'
import { WishAmount } from '@/components/wish-amount'
import { interpolate, useLanguage } from '@/lib/i18n/context'
import {
  ArrowUpCircle,
  CalendarDays,
  ExternalLink,
  Flag,
  LayoutDashboard,
  LineChart,
  ListChecks,
  Menu,
  Settings,
  X,
} from 'lucide-react'

type SidebarView = 'dashboard' | 'logs' | 'goals' | 'forecast' | 'versions' | 'settings'

type Goal = {
  id: number
  name: string
  targetWishes: number
  targetVersion: string | null
  status: 'active' | 'archived' | 'completed'
}

type Log = {
  primos: number
  wishes: number
}

export const SIDEBAR_DATA_CHANGED_EVENT = 'paimons-ledger:sidebar-data-changed'
export const DASHBOARD_READY_EVENT = 'paimons-ledger:dashboard-ready'
export const DashboardReadyContext = createContext<() => void>(() => {})
const REMOTE_DATA_REFRESH_INTERVAL_MS = 20_000

export function notifySidebarDataChanged() {
  invalidatePendingJsonRequests(['/api/goals', '/api/logs', '/api/profile'])
  window.dispatchEvent(new Event(SIDEBAR_DATA_CHANGED_EVENT))
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const previousPathname = useRef(pathname)
  const shouldAnimatePage = previousPathname.current !== pathname && previousPathname.current !== '/login'

  useLayoutEffect(() => {
    previousPathname.current = pathname
  }, [pathname])

  useEffect(() => {
    const handleDashboardReady = () => {
      const overlay = document.querySelector<HTMLElement>('[data-login-transition-overlay]')
      if (!overlay) return

      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        overlay.remove()
        return
      }

      const removeOverlay = () => overlay.remove()
      const fallbackTimeout = window.setTimeout(removeOverlay, 850)
      overlay.addEventListener('animationend', () => {
        window.clearTimeout(fallbackTimeout)
        removeOverlay()
      }, { once: true })
      overlay.classList.add('login-transition-exit')
    }
    window.addEventListener(DASHBOARD_READY_EVENT, handleDashboardReady)
    return () => window.removeEventListener(DASHBOARD_READY_EVENT, handleDashboardReady)
  }, [])

  const notifyDashboardReady = useCallback(() => {
    window.dispatchEvent(new Event(DASHBOARD_READY_EVENT))
  }, [])

  useEffect(() => {
    if (pathname === '/login') return

    const refreshServerData = () => {
      if (document.visibilityState === 'visible') notifySidebarDataChanged()
    }
    const interval = window.setInterval(refreshServerData, REMOTE_DATA_REFRESH_INTERVAL_MS)
    window.addEventListener('focus', refreshServerData)
    document.addEventListener('visibilitychange', refreshServerData)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshServerData)
      document.removeEventListener('visibilitychange', refreshServerData)
    }
  }, [pathname])

  if (pathname === '/login') return children

  const activeView: SidebarView = pathname === '/logs'
    ? 'logs'
    : pathname === '/goals'
      ? 'goals'
      : pathname === '/forecast'
        ? 'forecast'
        : pathname === '/versions'
          ? 'versions'
          : pathname === '/settings'
            ? 'settings'
            : 'dashboard'

  return (
    <div className="flex min-h-screen w-full flex-col lg:flex-row">
      <Sidebar activeView={activeView} />
      <div key={pathname} className={`min-w-0 flex-1 ${shouldAnimatePage ? 'route-page-enter' : ''}`}>
        <DashboardReadyContext.Provider value={notifyDashboardReady}>{children}</DashboardReadyContext.Provider>
      </div>
      <ChangelogDialogGate />
    </div>
  )
}

type SidebarProps = {
  activeView: SidebarView
}

export function Sidebar({ activeView }: SidebarProps) {
  const { t, formatNumber } = useLanguage()
  const [sidebarData, setSidebarData] = useState<{ goals: Goal[]; logs: Log[]; loaded: boolean }>({ goals: [], logs: [], loaded: false })
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false)
  const sidebarSnapshotRef = useRef<string>('')
  const [appVersion, setAppVersion] = useState('dev')
  const [availableUpdate, setAvailableUpdate] = useState<{ version: string; url: string } | null>(null)

  useEffect(() => {
    let isMounted = true
    let requestId = 0

    async function loadSidebarData() {
      const currentRequestId = ++requestId
      try {
        const [goals, logs] = await Promise.all([fetchJson<Goal[]>('/api/goals'), fetchJson<Log[]>('/api/logs')])
        if (!isMounted || currentRequestId !== requestId) return
        const nextSnapshot = JSON.stringify([goals, logs])
        if (nextSnapshot === sidebarSnapshotRef.current) return
        sidebarSnapshotRef.current = nextSnapshot
        setSidebarData({ goals, logs, loaded: true })
      } catch {
        if (!isMounted || currentRequestId !== requestId) return
        setSidebarData((current) => (current.loaded ? current : { ...current, loaded: true }))
      }
    }

    const versionAbortController = new AbortController()

    async function loadAppVersion() {
      try {
        const response = await fetch('/api/app-version', { signal: versionAbortController.signal })
        if (!response.ok) return
        const { version } = await response.json() as { version: string }
        if (!isMounted || !version) return

        setAppVersion(version)
        const updateResponse = await fetch(`/api/update-check?current=${encodeURIComponent(version)}`, { signal: versionAbortController.signal })
        if (!updateResponse.ok) return
        const update = await updateResponse.json() as { updateAvailable: boolean; version?: string; url?: string }
        if (isMounted && update.updateAvailable && update.version && update.url) {
          setAvailableUpdate({ version: update.version, url: update.url })
        }
      } catch {
        // Keep the local development fallback when version metadata is unavailable.
      }
    }

    loadSidebarData()
    loadAppVersion()
    window.addEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadSidebarData)
    return () => {
      isMounted = false
      versionAbortController.abort()
      window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadSidebarData)
    }
  }, [])

  useEffect(() => {
    if (!isMobileSidebarOpen) return

    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMobileSidebarOpen(false)
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [isMobileSidebarOpen])

  const activeGoal = sidebarData.goals.find((goal) => goal.status === 'active') ?? null
  const currentLog = sidebarData.logs[0]
  const availableWishes = Math.floor((currentLog?.primos ?? 0) / 160) + (currentLog?.wishes ?? 0)
  const goalProgress = activeGoal && activeGoal.targetWishes > 0
    ? Math.min(100, Math.round((availableWishes / activeGoal.targetWishes) * 100))
    : 0

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/70 bg-sidebar/95 px-4 backdrop-blur lg:hidden">
        <button
          type="button"
          aria-label={isMobileSidebarOpen ? t.nav.closeNavigation : t.nav.openNavigation}
          aria-expanded={isMobileSidebarOpen}
          aria-controls="mobile-sidebar"
          onClick={() => setIsMobileSidebarOpen((isOpen) => !isOpen)}
          className="icon-button size-10 shrink-0"
        >
          {isMobileSidebarOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
        <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5">
          <Image src="/assets/wish.png" alt="" aria-hidden="true" width={34} height={34} className="size-8.5 shrink-0 object-contain" />
          <span className="truncate font-display text-sm font-semibold">
            Paimon's <span className="text-accent">Ledger</span>
          </span>
        </Link>
        <LanguageSwitcher className="ml-auto shrink-0" />
      </header>

      {isMobileSidebarOpen && (
        <button
          type="button"
          aria-label={t.nav.closeNavigation}
          onClick={() => setIsMobileSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[1px] lg:hidden"
        />
      )}
      <aside
        id="mobile-sidebar"
        aria-label={t.nav.mainNavigation}
        className={`sidebar-shell fixed inset-y-0 left-0 z-50 flex h-screen w-[280px] max-w-[85vw] shrink-0 flex-col overflow-y-auto border-r border-border/70 bg-sidebar px-5 pt-6 pb-6 shadow-2xl transition-transform duration-200 lg:sticky lg:inset-y-auto lg:top-0 lg:z-auto lg:translate-x-0 lg:visible lg:shadow-none lg:pt-10 ${
          isMobileSidebarOpen ? 'translate-x-0 visible' : '-translate-x-full invisible'
        }`}
      >
        <div className="mb-8 flex items-center justify-between gap-3">
          <Link href="/dashboard" onClick={() => setIsMobileSidebarOpen(false)} className="flex min-w-0 items-center gap-3 rounded-xl px-2 py-1 transition-colors hover:bg-card/60">
            <Image src="/assets/wish.png" alt="" aria-hidden="true" width={44} height={44} className="size-11 shrink-0 object-contain" />
            <div className="min-w-0">
              <p className="whitespace-nowrap font-display text-base font-semibold leading-none tracking-tight lg:text-lg">
                Paimon's <span className="text-accent">Ledger</span>
              </p>
              <p className="mt-1.5 whitespace-nowrap text-[10px] uppercase leading-relaxed tracking-[0.18em] text-muted-foreground">{t.sidebar.brandSubtitle}</p>
            </div>
          </Link>
          <button
            type="button"
            aria-label={t.nav.closeNavigation}
            onClick={() => setIsMobileSidebarOpen(false)}
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:bg-muted hover:text-foreground lg:hidden"
          >
            <X className="size-4.5" />
          </button>
        </div>

        <nav className="flex flex-col gap-1.5 lg:mt-10" aria-label={t.nav.workspace}>
          <p className="eyebrow mb-1 px-4">{t.nav.workspace}</p>
          <SidebarLink href="/dashboard" active={activeView === 'dashboard'} icon={LayoutDashboard} onClick={() => setIsMobileSidebarOpen(false)}>
            {t.nav.dashboard}
          </SidebarLink>
          <SidebarLink href="/goals" active={activeView === 'goals'} icon={Flag} onClick={() => setIsMobileSidebarOpen(false)}>
            {t.nav.goals}
          </SidebarLink>
          <SidebarLink href="/logs" active={activeView === 'logs'} icon={ListChecks} count={sidebarData.logs.length} onClick={() => setIsMobileSidebarOpen(false)}>
            {t.nav.logbook}
          </SidebarLink>
          <SidebarLink href="/forecast" active={activeView === 'forecast'} icon={LineChart} onClick={() => setIsMobileSidebarOpen(false)}>
            {t.nav.forecast}
          </SidebarLink>
          <SidebarLink href="/versions" active={activeView === 'versions'} icon={CalendarDays} onClick={() => setIsMobileSidebarOpen(false)}>
            {t.nav.versions}
          </SidebarLink>

          <p className="eyebrow mt-5 mb-1 px-4">{t.nav.system}</p>
          <SidebarLink href="/settings" active={activeView === 'settings'} icon={Settings} onClick={() => setIsMobileSidebarOpen(false)}>
            {t.nav.settings}
          </SidebarLink>
        </nav>

        <Link
          href="/goals"
          onClick={() => setIsMobileSidebarOpen(false)}
          className="group mt-auto rounded-2xl border border-border bg-card p-4 transition-colors hover:border-accent/40 hover:bg-card/90"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Flag className="size-3.5 text-accent" />
              {t.sidebar.activeGoal}
            </span>
            {activeGoal && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                <span className="size-1.5 rounded-full bg-emerald-400" />
                {t.sidebar.activeBadge}
              </span>
            )}
          </div>
          {activeGoal ? (
            <>
              <p className="truncate text-sm font-semibold text-foreground">{activeGoal.name}</p>
              <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                <span>{formatNumber(availableWishes)}</span>
                <span>/</span>
                <WishAmount value={formatNumber(activeGoal.targetWishes)} label={t.common.wishes} iconClassName="size-3.5" gapClassName="gap-1" />
                {activeGoal.targetVersion ? <span>· v{activeGoal.targetVersion}</span> : null}
              </p>
              <div className="mt-3.5 h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${goalProgress}%` }} />
              </div>
              <p className="mt-1.5 text-[11px] font-medium text-muted-foreground">
                {interpolate(t.sidebar.targetSaved, { progress: goalProgress })}
              </p>
            </>
          ) : (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {sidebarData.loaded ? t.sidebar.noActiveGoal : t.sidebar.loadingGoal}
            </p>
          )}
        </Link>

        <div className="mt-5 border-t border-border/70 px-2 pt-3 text-xs text-muted-foreground">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-muted-foreground">{t.common.language}</span>
            <LanguageSwitcher />
          </div>
          <div className="flex h-7 items-center justify-between gap-2">
            {appVersion === 'dev' ? (
              <span className="min-w-0 truncate">{interpolate(t.sidebar.versionLabel, { version: appVersion })}</span>
            ) : (
              <a href={`https://git.sparklebox.net/sparkle/paimon-ledger/releases/tag/${encodeURIComponent(appVersion)}`} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate transition-colors hover:text-foreground">
                {interpolate(t.sidebar.versionLabel, { version: appVersion })}
              </a>
            )}
            <a href="https://git.sparklebox.net/sparkle/paimon-ledger" target="_blank" rel="noopener noreferrer" aria-label={t.sidebar.openRepository} title={t.sidebar.openRepository} className="grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-card hover:text-foreground">
              <ExternalLink className="size-3.5" />
            </a>
          </div>
          {availableUpdate && (
            <a href={availableUpdate.url} target="_blank" rel="noopener noreferrer" aria-label={interpolate(t.sidebar.updateAvailableAria, { version: availableUpdate.version })} className="mt-1 flex h-7 items-center gap-2 font-medium text-accent transition-colors hover:text-foreground">
              <ArrowUpCircle className="size-3.5 shrink-0" />
              <span>{interpolate(t.sidebar.updateLabel, { version: availableUpdate.version })}</span>
            </a>
          )}
          <p className="mt-1 text-[11px] text-muted-foreground/80">
            {t.sidebar.byAuthor} <a href="https://git.sparklebox.net/sparkle" target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-foreground">Sparkle</a>
          </p>
        </div>
      </aside>
    </>
  )
}

type SidebarLinkProps = {
  href: string
  active: boolean
  icon: typeof LayoutDashboard
  count?: number
  onClick?: () => void
  children: React.ReactNode
}

export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { locale, setLocale, t } = useLanguage()

  return (
    <div
      role="group"
      aria-label={t.common.selectLanguage}
      className={`inline-flex items-center rounded-lg border border-border bg-card p-0.5 text-[11px] font-semibold tracking-wide ${className}`}
    >
      <button
        type="button"
        onClick={() => setLocale('en')}
        aria-pressed={locale === 'en'}
        aria-label={t.common.switchToEnglish}
        className={`rounded-md px-2 py-0.5 transition-colors ${
          locale === 'en'
            ? 'bg-accent/15 text-accent ring-1 ring-accent/30'
            : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        {t.common.englishShort}
      </button>
      <span aria-hidden="true" className="px-0.5 text-border">|</span>
      <button
        type="button"
        onClick={() => setLocale('es')}
        aria-pressed={locale === 'es'}
        aria-label={t.common.switchToSpanish}
        className={`rounded-md px-2 py-0.5 transition-colors ${
          locale === 'es'
            ? 'bg-accent/15 text-accent ring-1 ring-accent/30'
            : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        {t.common.spanishShort}
      </button>
    </div>
  )
}

function SidebarLink({ href, active, icon: Icon, count, onClick, children }: SidebarLinkProps) {
  const { formatNumber } = useLanguage()

  return (
    <Link href={href} onClick={onClick} aria-current={active ? 'page' : undefined} className={`nav-item py-3 text-sm ${active ? 'nav-item-active text-foreground ring-1 ring-accent/25' : ''}`}>
      <Icon className={`size-4.5 shrink-0 ${active ? 'text-accent' : ''}`} />
      <span>{children}</span>
      {count !== undefined ? <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium ${active ? 'bg-accent/15 text-accent' : 'bg-muted text-muted-foreground'}`}>{formatNumber(count)}</span> : null}
    </Link>
  )
}
