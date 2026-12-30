'use client'

import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { Sparkles, X } from 'lucide-react'
import { AppDialog } from '@/components/app-dialog'
import { interpolate, useLanguage } from '@/lib/i18n/context'
import type { ParsedChangelog } from '@/lib/changelog'

type ChangelogResponse = {
  shouldShow: boolean
  version: string
  changelog: ParsedChangelog | null
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g)
  return parts.map((part, index) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code key={index} className="break-words rounded bg-muted px-1.5 py-0.5 font-mono text-[0.8em] text-accent-secondary">
          {part.slice(1, -1)}
        </code>
      )
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={index} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      )
    }
    return <Fragment key={index}>{part}</Fragment>
  })
}

function getSectionBadgeClass(title: string) {
  const normalized = title.toLowerCase()
  if (normalized.includes('added')) return 'border-accent/25 bg-accent/10 text-accent'
  if (normalized.includes('fixed')) return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
  if (normalized.includes('security')) return 'border-amber-400/25 bg-amber-400/10 text-amber-200'
  if (normalized.includes('removed')) return 'border-destructive/25 bg-destructive/10 text-destructive'
  return 'border-accent-secondary/25 bg-accent-secondary/10 text-accent-secondary'
}

export function ChangelogDialogGate() {
  const { t, formatDate } = useLanguage()
  const [changelog, setChangelog] = useState<ParsedChangelog | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [isDismissing, setIsDismissing] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let showTimer: number | undefined

    async function loadChangelog() {
      try {
        const response = await fetch('/api/changelog', { cache: 'no-store' })
        if (!response.ok) return
        const data = await response.json() as ChangelogResponse
        if (!active || !data.shouldShow || !data.changelog) return

        const openDialog = () => {
          if (!active) return
          setChangelog(data.changelog)
          setIsOpen(true)
        }

        const hasLoginTransition = Boolean(document.querySelector('[data-login-transition-overlay]'))
        if (hasLoginTransition) {
          showTimer = window.setTimeout(openDialog, 780)
        } else {
          openDialog()
        }
      } catch {
        // Ignore changelog fetch failures so normal app use is unaffected.
      }
    }

    void loadChangelog()
    return () => {
      active = false
      if (showTimer !== undefined) window.clearTimeout(showTimer)
    }
  }, [])

  async function dismissUntilNextUpdate() {
    if (!changelog || isDismissing) return
    setIsDismissing(true)
    setError('')
    try {
      const response = await fetch('/api/changelog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: changelog.version }),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null
        setError(t.dialogs.savePreferenceError)
        return
      }
      setIsOpen(false)
    } catch {
      setError(t.dialogs.serverError)
    } finally {
      setIsDismissing(false)
    }
  }

  if (!isOpen || !changelog) return null

  const formattedDate = changelog.date ? formatDate(changelog.date, { dateStyle: 'medium' }) : null

  return (
    <AppDialog ariaLabel={`${t.dialogs.whatsNew} · ${interpolate(t.dialogs.version, { version: changelog.version })}`} onClose={() => { void dismissUntilNextUpdate() }}>
      <div className="mx-auto my-auto w-full max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="eyebrow">{t.dialogs.whatsNew}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-2xl font-bold tracking-tight">{interpolate(t.dialogs.version, { version: changelog.version })}</h2>
              {formattedDate && (
                <span className="rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                  {formattedDate}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={isDismissing}
            onClick={() => { void dismissUntilNextUpdate() }}
            aria-label={t.dialogs.closeChangelog}
            className="icon-button size-9 shrink-0 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-5 min-w-0 space-y-5 overflow-x-hidden pb-5">
          {changelog.summary.length > 0 && (
            <section className="rounded-xl border border-accent/25 bg-accent/5 p-4 sm:p-5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent">
                <Sparkles className="size-3.5" />
                <span>{t.dialogs.summary}</span>
              </div>
              <div className="mt-2.5 min-w-0 space-y-2.5 break-words text-sm leading-relaxed text-foreground">
                {changelog.summary.map((paragraph, index) => (
                  <p key={index}>{renderInlineMarkdown(paragraph)}</p>
                ))}
              </div>
            </section>
          )}

          {changelog.sections.length > 0 && (
            <section className="min-w-0 space-y-4 border-t border-border/70 pt-5">
              <p className="eyebrow">{t.dialogs.technicalChangelog}</p>
              {changelog.sections.map((section) => (
                <div key={section.title} className="min-w-0 space-y-2.5">
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${getSectionBadgeClass(section.title)}`}>
                    {section.title === 'Added' ? t.dialogs.added
                      : section.title === 'Changed' ? t.dialogs.changed
                        : section.title === 'Fixed' ? t.dialogs.fixed
                          : section.title === 'Removed' ? t.dialogs.removed
                            : section.title === 'Security' ? t.dialogs.security
                              : section.title === 'Tests' ? t.dialogs.tests
                                : section.title}
                  </span>
                  <ul className="min-w-0 list-disc space-y-2 break-words pl-4 text-sm leading-relaxed text-muted-foreground marker:text-accent/70">
                    {section.items.map((item, index) => (
                      <li key={index}>{renderInlineMarkdown(item)}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}

          {error && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-none justify-end border-t border-border bg-card/95 px-6 py-4">
          <button
            type="button"
            data-dialog-primary="true"
            disabled={isDismissing}
            onClick={() => { void dismissUntilNextUpdate() }}
            className="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isDismissing ? t.dialogs.closing : t.dialogs.close}
          </button>
        </div>
      </div>
    </AppDialog>
  )
}
