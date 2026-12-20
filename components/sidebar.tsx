'use client'

import { createContext, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { fetchJson, invalidatePendingJsonRequests } from '@/lib/client-fetch'
import { ChangelogDialogGate } from '@/components/changelog-dialog'
import { WishAmount } from '@/components/wish-amount'
import {
  ArrowUpCircle,
  CalendarDays,
  ExternalLink,
  Flag,
  LayoutDashboard,
  ListChecks,
  Settings,
} from 'lucide-react'

type SidebarView = 'dashboard' | 'logs' | 'goals' | 'versions' | 'settings'

type Goal = {
  id: number
  name: string
  targetWishes: number
  targetVersion: string | null
  status: 'active' | 'archived' | 'completed'
}

type Log = {
  goalId: number
  primos: number
  wishes: number
}

export const SIDEBAR_DATA_CHANGED_EVENT = 'paimons-ledger:sidebar-data-changed'
export const DASHBOARD_READY_EVENT = 'paimons-ledger:dashboard-ready'
export const DashboardReadyContext = createContext<() => void>(() => {})
const REMOTE_DATA_REFRESH_INTERVAL_MS = 2_000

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
      : pathname === '/versions'
        ? 'versions'
        : pathname === '/settings'
          ? 'settings'
          : 'dashboard'

  return (
    <div className="flex min-h-screen w-full pb-24 lg:pb-0">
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
  const [sidebarData, setSidebarData] = useState<{ goals: Goal[]; logs: Log[]; loaded: boolean }>({ goals: [], logs: [], loaded: false })
  const [appVersion, setAppVersion] = useState('dev')
  const [availableUpdate, setAvailableUpdate] = useState<{ version: string; url: string } | null>(null)

  useEffect(() => {
    let isMounted = true
    let requestId = 0

    async function loadSidebarData() {
      const currentRequestId = ++requestId
      try {
        const [goals, logs] = await Promise.all([fetchJson<Goal[]>('/api/goals'), fetchJson<Log[]>('/api/logs')])
        if (isMounted && currentRequestId === requestId) setSidebarData({ goals, logs, loaded: true })
      } catch {
        if (isMounted && currentRequestId === requestId) setSidebarData((current) => ({ ...current, loaded: true }))
      }
    }

    async function loadAppVersion() {
      try {
        const response = await fetch('/api/app-version')
        if (!response.ok) return
        const { version } = await response.json() as { version: string }
        if (!isMounted || !version) return

        setAppVersion(version)
        const updateResponse = await fetch(`/api/update-check?current=${encodeURIComponent(version)}`)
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
      window.removeEventListener(SIDEBAR_DATA_CHANGED_EVENT, loadSidebarData)
    }
  }, [])

  const activeGoal = sidebarData.goals.find((goal) => goal.status === 'active') ?? sidebarData.goals[0]
  const currentLog = activeGoal ? sidebarData.logs.find((log) => log.goalId === activeGoal.id) : undefined
  const availableWishes = Math.floor((currentLog?.primos ?? 0) / 160) + (currentLog?.wishes ?? 0)
  const goalProgress = activeGoal ? Math.min(100, Math.round((availableWishes / activeGoal.targetWishes) * 100)) : 0

  return (
    <>
      <aside className="sidebar-shell sticky top-0 hidden h-screen w-[297px] shrink-0 self-start overflow-y-auto border-r border-border/70 bg-sidebar px-5 pt-12 pb-7 lg:flex lg:flex-col">
      <div className="flex items-center gap-3 px-2">
        <Image src="/assets/wish.png" alt="" aria-hidden="true" width={48} height={48} className="size-12 shrink-0 object-contain" />
        <div className="min-w-0">
          <p className="whitespace-nowrap font-display text-lg font-semibold leading-none tracking-tight">
            Paimon's <span className="text-accent">Ledger</span>
          </p>
          <p className="mt-2 whitespace-nowrap text-[10px] uppercase leading-relaxed tracking-[0.18em] text-muted-foreground">Wish savings planner</p>
        </div>
      </div>

      <nav className="mt-14 flex flex-col gap-3" aria-label="Main navigation">
        <SidebarLink href="/dashboard" active={activeView === 'dashboard'} icon={LayoutDashboard}>
          Dashboard
        </SidebarLink>
        <SidebarLink href="/versions" active={activeView === 'versions'} icon={CalendarDays}>
          Versions
        </SidebarLink>
        <SidebarLink href="/logs" active={activeView === 'logs'} icon={ListChecks} count={sidebarData.logs.length}>
          Logbook
        </SidebarLink>
        <SidebarLink href="/goals" active={activeView === 'goals'} icon={Flag}>
          Goals
        </SidebarLink>
      </nav>

      <div className="mt-auto rounded-2xl border border-border bg-card p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-medium">
          <Flag className="size-4 text-accent" />
          Current goal
        </div>
        {activeGoal ? <><p className="truncate text-base font-semibold">{activeGoal.name}</p><p className="mt-1 text-sm text-muted-foreground"><WishAmount value={activeGoal.targetWishes} iconClassName="size-4" gapClassName="gap-1" />{activeGoal.targetVersion ? ` · ${activeGoal.targetVersion}` : ''}</p><div className="mt-5 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${goalProgress}%` }} /></div><p className="mt-2 text-xs text-muted-foreground">{goalProgress}% complete</p></> : <p className="text-sm leading-relaxed text-muted-foreground">{sidebarData.loaded ? 'You have not created a goal yet.' : 'Loading your goal...'}</p>}
      </div>

      <div className="mt-6 border-t border-border/70 px-4 pt-4 text-xs text-muted-foreground">
        <div className="flex h-8 items-center justify-between">
          {appVersion === 'dev' ? (
            <span className="flex h-full min-w-0 flex-1 items-center">Version {appVersion}</span>
          ) : (
            <a href={`https://git.sparklebox.net/sparkle/paimon-ledger/releases/tag/${encodeURIComponent(appVersion)}`} target="_blank" rel="noreferrer" className="flex h-full min-w-0 flex-1 items-center transition-colors hover:text-foreground">
              Version {appVersion}
            </a>
          )}
          <a href="https://git.sparklebox.net/sparkle/paimon-ledger" target="_blank" rel="noreferrer" aria-label="Open repository" title="Open repository" className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-card hover:text-foreground">
            <ExternalLink className="size-3.5" />
          </a>
        </div>
        {availableUpdate && <a href={availableUpdate.url} target="_blank" rel="noreferrer" aria-label={`Update available: ${availableUpdate.version}`} className="mt-1.5 flex h-8 items-center gap-2 font-medium text-accent transition-colors hover:text-foreground">
          <ArrowUpCircle className="size-3.5 shrink-0" />
          <span>Update available · {availableUpdate.version}</span>
        </a>}
        <div className="mt-1.5 flex h-8 items-center justify-between">
          <p>By <a href="https://git.sparklebox.net/sparkle" target="_blank" rel="noreferrer" className="transition-colors hover:text-foreground">sparkle</a></p>
          <Link href="/settings" aria-label="Settings" title="Settings" aria-current={activeView === 'settings' ? 'page' : undefined} className={`grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-card hover:text-foreground ${activeView === 'settings' ? 'bg-card text-foreground' : ''}`}>
            <Settings className="size-3.5" />
          </Link>
        </div>
      </div>
      </aside>
      <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-border/80 bg-card/95 px-2 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] shadow-[0_-4px_16px_rgba(32,33,36,0.08)] backdrop-blur lg:hidden" aria-label="Mobile navigation">
        <MobileNavLink href="/dashboard" active={activeView === 'dashboard'} icon={LayoutDashboard}>Dashboard</MobileNavLink>
        <MobileNavLink href="/versions" active={activeView === 'versions'} icon={CalendarDays}>Versions</MobileNavLink>
        <MobileNavLink href="/logs" active={activeView === 'logs'} icon={ListChecks}>Logbook</MobileNavLink>
        <MobileNavLink href="/goals" active={activeView === 'goals'} icon={Flag}>Goals</MobileNavLink>
        <MobileNavLink href="/settings" active={activeView === 'settings'} icon={Settings}>Settings</MobileNavLink>
      </nav>
    </>
  )
}

type SidebarLinkProps = {
  href: string
  active: boolean
  icon: typeof LayoutDashboard
  count?: number
  children: React.ReactNode
}

function SidebarLink({ href, active, icon: Icon, count, children }: SidebarLinkProps) {
  return (
    <Link href={href} aria-current={active ? 'page' : undefined} className={`nav-item ${active ? 'nav-item-active' : ''}`}>
      <Icon className="size-5" />
      {children}
      {count !== undefined ? <span className="ml-auto rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">{count}</span> : null}
    </Link>
  )
}

function MobileNavLink({ href, active, icon: Icon, children }: Omit<SidebarLinkProps, 'count'>) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-[10px] font-medium leading-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${active ? 'text-accent' : 'text-muted-foreground hover:text-foreground'}`}
    >
      <Icon className="size-5" />
      <span className="truncate">{children}</span>
    </Link>
  )
}
