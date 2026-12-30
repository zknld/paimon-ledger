'use client'

import Image from 'next/image'
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, LoaderCircle, LockKeyhole } from 'lucide-react'
import { LanguageSwitcher } from '@/components/sidebar'
import { useLanguage } from '@/lib/i18n/context'

export default function LoginPage() {
  const router = useRouter()
  const { t } = useLanguage()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isTransitioning, setIsTransitioning] = useState(false)

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting || isTransitioning) return
    setError('')
    setIsSubmitting(true)

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      if (!response.ok) {
        setError(t.login.signInError)
        return
      }
      const loginScreen = document.querySelector<HTMLElement>('[data-login-screen]')
      if (loginScreen) {
        const overlay = document.createElement('div')
        overlay.className = 'login-transition-overlay'
        overlay.dataset.loginTransitionOverlay = 'true'
        overlay.setAttribute('aria-hidden', 'true')

        const loginSnapshot = loginScreen.cloneNode(true) as HTMLElement
        loginSnapshot.removeAttribute('data-login-screen')
        loginSnapshot.classList.add('login-transition-snapshot')
        loginSnapshot.querySelectorAll<HTMLInputElement>('input').forEach((input) => {
          input.value = ''
          input.removeAttribute('autofocus')
        })
        loginSnapshot.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
          button.disabled = true
        })
        overlay.append(loginSnapshot)
        document.body.append(overlay)
        window.setTimeout(() => overlay.remove(), 5000)
      }
      setIsTransitioning(true)
      router.replace('/dashboard')
    } catch {
      setError(t.login.serverError)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main data-login-screen aria-busy={isSubmitting || isTransitioning} className="relative isolate grid min-h-svh overflow-hidden bg-background text-foreground lg:grid-cols-[minmax(0,1fr)_minmax(420px,0.78fr)]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_18%_38%,rgba(239,175,255,0.10),transparent_55%)]" />

      <section className="relative hidden min-h-svh flex-col justify-start overflow-hidden border-r border-border/70 px-10 py-9 lg:flex xl:px-16 xl:py-11">
        <div className="relative flex items-center gap-3">
          <Image src="/assets/wish.png" alt="" aria-hidden="true" width={48} height={48} className="size-12 object-contain" />
          <div>
            <p className="font-display text-lg font-semibold leading-none">Paimon's <span className="text-accent">Ledger</span></p>
            <p className="mt-2 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{t.login.brandSubtitle}</p>
          </div>
        </div>

        <div className="relative my-auto max-w-xl py-16">
          <p className="eyebrow text-accent/80">{t.login.eyebrow}</p>
          <h1 className="mt-5 font-display text-5xl font-semibold leading-[1.08] tracking-tight xl:text-6xl">
            {t.login.headline}<br />
            <span className="text-accent">{t.login.headlineAccent}</span>
          </h1>
          <div className="mt-10 flex items-center gap-5">
            <Image src="/assets/primogem.png" alt="" aria-hidden="true" width={68} height={68} className="size-[68px] object-contain drop-shadow-[0_0_20px_rgba(175,240,255,0.16)]" />
            <div className="h-px w-36 bg-gradient-to-r from-accent/40 to-transparent" />
          </div>
        </div>

      </section>

      <section className="relative grid min-h-svh grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)] justify-items-center px-6 sm:px-10 lg:flex lg:items-center lg:justify-center lg:py-10">
        <div className="flex items-center justify-center lg:hidden">
          <div className="flex items-center gap-3">
            <Image src="/assets/wish.png" alt="" aria-hidden="true" width={44} height={44} className="size-11 object-contain" />
            <div>
              <p className="font-display text-lg font-semibold leading-none">Paimon's <span className="text-accent">Ledger</span></p>
              <p className="mt-2 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{t.login.brandSubtitle}</p>
            </div>
          </div>
        </div>

        <div className="w-full max-w-[390px]">
          <div className="mb-6 flex justify-end">
            <LanguageSwitcher />
          </div>
          <div className="mb-9 text-center lg:text-left">
            <div className="mb-6 hidden size-11 place-items-center rounded-xl border border-accent/20 bg-accent/10 text-accent lg:grid">
              <LockKeyhole className="size-5" />
            </div>
            <p className="eyebrow">{t.login.accountAccess}</p>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight">{t.login.welcomeBack}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{t.login.description}</p>
          </div>

          <form onSubmit={signIn} className="space-y-5">
            <label className="block text-sm font-medium">
              <span>{t.login.password}</span>
              <input
                autoFocus
                autoComplete="current-password"
                type="password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'login-error' : undefined}
                className="mt-2 h-12 w-full rounded-lg border border-border/80 bg-card/60 px-4 text-sm outline-none transition-colors placeholder:text-muted-foreground/60 hover:border-border focus:border-accent/50 focus:ring-2 focus:ring-accent/15"
              />
            </label>
            {error && <p id="login-error" role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">{error}</p>}
            <button type="submit" disabled={isSubmitting || isTransitioning} className="group inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-[transform,box-shadow,opacity] hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(239,175,255,0.18)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50">
              {isSubmitting || isTransitioning ? <><LoaderCircle className="size-4 animate-spin" />{t.login.signingIn}</> : <>{t.login.continue}<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></>}
            </button>
          </form>
        </div>
        <div aria-hidden="true" />
      </section>
    </main>
  )
}
