'use client'

import Image from 'next/image'
import { useState, type FormEvent } from 'react'
import { ArrowRight, LockKeyhole } from 'lucide-react'

export default function LoginPage() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      const result = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) {
        setError(result.error ?? 'Could not sign in. Please try again.')
        return
      }
      window.location.replace('/dashboard')
    } catch {
      setError('Could not reach the server. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-5 py-10 text-foreground">
      <section className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <Image src="/assets/wish.png" alt="" aria-hidden="true" width={44} height={44} className="size-11 object-contain" />
          <div>
            <p className="font-display text-xl font-semibold leading-none">Paimon's <span className="text-accent">Ledger</span></p>
            <p className="mt-2 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Wish savings planner</p>
          </div>
        </div>

        <div className="panel p-6 sm:p-8">
          <div className="mb-6 grid size-11 place-items-center rounded-xl bg-accent/10 text-accent"><LockKeyhole className="size-5" /></div>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-2 text-sm text-muted-foreground">Enter your password to continue.</p>

          <form onSubmit={signIn} className="mt-6 space-y-4">
            <label className="field">
              <span>Password</span>
              <input autoFocus autoComplete="current-password" type="password" required value={password} onChange={(event) => setPassword(event.target.value)} className="h-11 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring" />
            </label>
            {error && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
            <button type="submit" disabled={isSubmitting} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">
              {isSubmitting ? 'Signing in...' : 'Continue'}
              {!isSubmitting && <ArrowRight className="size-4" />}
            </button>
          </form>
        </div>
      </section>
    </main>
  )
}
