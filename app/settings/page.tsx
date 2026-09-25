'use client'

import { useRef, useState, type ChangeEvent } from 'react'
import { AlertTriangle, Download, ExternalLink, FileJson, LogOut, Trash2, Upload } from 'lucide-react'
import { notifySidebarDataChanged, Sidebar } from '@/components/sidebar'

export default function SettingsPage() {
  const fileInput = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')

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
      <div className="mx-auto flex min-h-screen max-w-[1480px]">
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
