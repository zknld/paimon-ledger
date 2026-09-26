'use client'

import { useEffect, useState } from 'react'
import { Search, Trash2, Filter } from 'lucide-react'
import { PrimogemAmount } from '@/components/primogem-amount'
import { WishAmount } from '@/components/wish-amount'
import { notifySidebarDataChanged, Sidebar } from '@/components/sidebar'
import { fetchJson } from '@/lib/client-fetch'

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
  capturingRadianceGuaranteed: boolean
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

  useEffect(() => {
    fetchJson<Log[]>('/api/logs', 'Could not load log entries.')
      .then((nextLogs) => setLogs(nextLogs))
      .catch((loadError: Error) => setError(loadError.message))
      .finally(() => setIsLoading(false))
  }, [])

  async function removeLog(id: number) {
    setError('')
    const response = await fetch(`/api/logs?id=${id}`, { method: 'DELETE' })
    if (!response.ok) {
      setError('Could not delete the log entry.')
      return
    }
    setLogs((currentLogs) => currentLogs.filter((log) => log.id !== id))
    notifySidebarDataChanged()
  }

  const filteredLogs = logs.filter((log) => {
    const query = search.toLowerCase()
    return (
      log.date.includes(query) ||
      log.version.toLowerCase().includes(query) ||
      log.goalName.toLowerCase().includes(query)
    )
  })

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-[1480px] pb-24 lg:pb-0">
        <Sidebar activeView="logs" />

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

          <section className="panel mt-7 p-6 sm:p-7 border-border/80 bg-card/60 backdrop-blur-sm">
            {/* Header & Controls */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-border/60 pb-5">
              <div>
                <p className="eyebrow">History</p>
                <h2 className="mt-1 font-display text-xl font-bold">
                  {search ? `${filteredLogs.length} of ${logs.length} entries` : `${logs.length} Total Entries`}
                </h2>
              </div>

              <div className="relative w-full sm:w-auto">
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
                  className="h-10 w-full rounded-xl border border-border/80 bg-card pl-10 pr-4 text-sm font-medium outline-none transition-all hover:border-accent/40 focus:ring-2 focus:ring-accent/20 sm:w-72"
                />
              </div>
            </div>

            {/* Content Table */}
            {isLoading ? (
              <div className="py-16 text-center text-sm text-muted-foreground font-medium">
                Loading logbook data...
              </div>
            ) : filteredLogs.length > 0 ? (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border/80 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <th className="py-3 font-semibold">Date</th>
                      <th className="py-3 font-semibold">Goal</th>
                      <th className="py-3 font-semibold">Version</th>
                      <th className="py-3 font-semibold">Primogems</th>
                      <th className="py-3 font-semibold">Wishes</th>
                      <th className="py-3 font-semibold">Char Pity</th>
                      <th className="py-3 font-semibold">Character Status</th>
                      <th className="py-3 font-semibold">Weapon Banner</th>
                      <th className="py-3 font-semibold">Lightrace</th>
                      <th className="py-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {filteredLogs.map((log) => (
                      <tr key={log.id} className="transition-colors hover:bg-muted/30">
                        <td className="py-3.5 font-semibold text-foreground whitespace-nowrap">{log.date}</td>
                        <td className="py-3.5 font-medium text-muted-foreground">{log.goalName}</td>
                        <td className="py-3.5 font-medium text-muted-foreground">{log.version}</td>
                        <td className="py-3.5">
                          <PrimogemAmount value={log.primos} iconClassName="size-4" className="text-sm font-bold" />
                        </td>
                        <td className="py-3.5">
                          <WishAmount value={log.wishes} iconClassName="size-4" className="text-sm font-bold" />
                        </td>
                        <td className="py-3.5 font-bold text-foreground">{log.pity}</td>
                        <td className="py-3.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${
                                log.guaranteed
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                  : 'bg-muted text-muted-foreground'
                              }`}
                            >
                              {log.guaranteed ? 'Guaranteed' : '50 / 50'}
                            </span>
                            {log.capturingRadianceGuaranteed && (
                              <span className="inline-flex items-center rounded-full bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 text-[10px] font-bold text-purple-400">
                                CR Guaranteed
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 text-xs text-muted-foreground whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 rounded-md bg-muted/50 px-2 py-1 font-mono text-xs">
                            Pity <strong>{log.weaponPity}</strong> · Fate <strong>{log.fatePoints}</strong>
                          </span>
                        </td>
                        <td className="py-3.5 text-xs text-muted-foreground whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 rounded-md bg-muted/50 px-2 py-1 font-mono text-xs">
                            Pity <strong>{log.lightracePity}</strong> · Fate <strong>{log.lightraceFatePoints}</strong>
                          </span>
                        </td>
                        <td className="py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => removeLog(log.id)}
                            aria-label={`Delete entry from ${log.date}`}
                            className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mt-6 rounded-xl border border-dashed border-border/80 bg-muted/10 px-5 py-12 text-center text-sm text-muted-foreground">
                {search ? 'No entries match your search query.' : 'No logbook entries found.'}
              </div>
            )}
          </section>
        </section>
      </div>
    </main>
  )
}