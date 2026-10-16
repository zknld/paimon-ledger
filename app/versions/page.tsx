'use client'

import { CalendarDays } from 'lucide-react'
import { Sidebar } from '@/components/sidebar'
import { gameVersions, getVersionStatus } from '@/lib/versions'

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T12:00:00Z`))
}

function getStatusLabel(status: ReturnType<typeof getVersionStatus>) {
  if (status === 'upcoming') return 'Estimated date'
  if (status === 'current') return 'Current'
  return 'Ended'
}

export default function VersionsPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-[1480px] pb-24 lg:pb-0">
        <Sidebar activeView="versions" />
        <section className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-12 lg:py-10">
          <header>
            <p className="eyebrow">Release schedule</p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">Versions</h1>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">
              All configured version phases. Upcoming dates are estimates and may change.
            </p>
          </header>

          <section className="panel mt-7 overflow-hidden border-border/80 bg-card/60">
            <div className="flex items-center justify-between gap-4 border-b border-border/70 px-5 py-5 sm:px-8">
              <div className="flex items-center gap-3">
                <CalendarDays className="size-5 text-accent" />
                <h2 className="font-display text-lg font-semibold">Configured phases</h2>
              </div>
              <span className="text-xs font-medium text-muted-foreground">{gameVersions.length} total</span>
            </div>
            <ol className="divide-y divide-border/70">
              {gameVersions.map((version) => {
                const status = getVersionStatus(version)
                return (
                  <li
                    key={version.id}
                    className="grid gap-4 px-5 py-5 transition-colors hover:bg-muted/20 sm:grid-cols-[minmax(13rem,1fr)_minmax(0,1.4fr)_10rem] sm:items-center sm:px-8 sm:py-6"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{version.version}</span>
                      <span className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">Phase {version.phase}</span>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {formatDate(version.startsOn)} – {formatDate(version.endsOn)}
                    </p>
                    <span
                      className={`w-fit rounded-full px-3 py-1.5 text-xs font-semibold sm:justify-self-end ${
                        status === 'current'
                          ? 'bg-accent/15 text-accent'
                          : status === 'upcoming'
                            ? 'bg-secondary text-secondary-foreground'
                            : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {getStatusLabel(status)}
                    </span>
                  </li>
                )
              })}
            </ol>
          </section>
        </section>
      </div>
    </main>
  )
}