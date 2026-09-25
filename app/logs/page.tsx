'use client'

import { useEffect, useState } from 'react'
import { Search, Trash2 } from 'lucide-react'
import { PrimogemAmount } from '@/components/primogem-amount'
import { WishAmount } from '@/components/wish-amount'
import { notifySidebarDataChanged, Sidebar } from '@/components/sidebar'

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
}

export default function LogsPage() {
  const [logs, setLogs] = useState<Log[]>([])
  const [search, setSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/logs')
      .then((response) => {
        if (!response.ok) throw new Error('Could not load log entries.')
        return response.json()
      })
      .then((nextLogs: Log[]) => setLogs(nextLogs))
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
    return log.date.includes(query) || log.version.toLowerCase().includes(query) || log.goalName.toLowerCase().includes(query)
  })

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-[1480px]">
        <Sidebar activeView="logs" />
        <section className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-12 lg:py-10">
          <header>
            <p className="eyebrow">Logbook</p>
            <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight">Savings logbook</h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">Browse and search daily entries across all goals.</p>
          </header>

          {error && <p role="alert" className="mt-6 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</p>}

          <section className="panel mt-8 p-6 sm:p-7">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="eyebrow">All entries</p>
                <h2 className="mt-2 font-display text-xl font-semibold">{logs.length} total</h2>
              </div>
              <label className="relative">
                <span className="sr-only">Search by date, version, or goal</span>
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search entries..." className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring sm:w-64" />
              </label>
            </div>

            {isLoading ? (
              <p className="mt-7 text-sm text-muted-foreground">Loading entries...</p>
            ) : filteredLogs.length > 0 ? (
              <div className="mt-7 overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      <th className="pb-3 font-medium">Date</th>
                      <th className="pb-3 font-medium">Goal</th>
                      <th className="pb-3 font-medium">Version</th>
                      <th className="pb-3 font-medium">Primogems</th>
                      <th className="pb-3 font-medium">Wishes</th>
                      <th className="pb-3 font-medium">Pity</th>
                      <th className="pb-3 font-medium">Status</th>
                      <th className="pb-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLogs.map((log) => (
                      <tr key={log.id} className="border-b border-border/70 last:border-0">
                        <td className="py-4 font-medium">{log.date}</td>
                        <td className="py-4 text-muted-foreground">{log.goalName}</td>
                        <td className="py-4 text-muted-foreground">{log.version}</td>
                        <td className="py-4"><PrimogemAmount value={log.primos} iconClassName="size-4" /></td>
                        <td className="py-4"><WishAmount value={log.wishes} iconClassName="size-4" /></td>
                        <td className="py-4">{log.pity}</td>
                        <td className="py-4">
                          <span className={`rounded-full px-2.5 py-1 text-[11px] ${log.guaranteed ? 'bg-accent/10 text-accent' : 'bg-muted text-muted-foreground'}`}>
                            {log.guaranteed ? 'Guaranteed' : '50 / 50'}
                          </span>
                        </td>
                        <td className="py-4 text-right">
                          <button type="button" onClick={() => removeLog(log.id)} aria-label={`Delete entry from ${log.date}`} className="text-muted-foreground hover:text-destructive">
                            <Trash2 className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mt-7 rounded-xl border border-dashed border-border px-5 py-10 text-center text-sm text-muted-foreground">
                {search ? 'No entries match your search.' : 'No entries yet. Add one from the dashboard.'}
              </div>
            )}
          </section>
        </section>
      </div>
    </main>
  )
}