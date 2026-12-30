'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { en, type Locale, type TranslationDictionary } from '@/lib/i18n/en'
import { es } from '@/lib/i18n/es'

export const LOCALE_STORAGE_KEY = 'paimons-ledger-locale'
const DEFAULT_LOCALE: Locale = 'en'

const DICTIONARIES: Record<Locale, TranslationDictionary> = { en, es }
const INTL_LOCALES: Record<Locale, string> = {
  en: 'en-US',
  es: 'es-ES',
}

function isLocale(value: string | null): value is Locale {
  return value === 'en' || value === 'es'
}

export function interpolate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(vars, key)) {
      return String(vars[key])
    }
    return match
  })
}

export type LanguageContextValue = {
  locale: Locale
  setLocale: (locale: Locale) => void
  t: TranslationDictionary
  formatDate: (value: string | Date, options?: Intl.DateTimeFormatOptions) => string
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string
}

const LanguageContext = createContext<LanguageContextValue | null>(null)

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  // Always start with DEFAULT_LOCALE so SSR and initial client hydration match.
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE)

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY)
      if (isLocale(saved)) {
        setLocaleState(saved)
      }
    } catch {
      // Ignore storage read errors in restricted environments.
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== LOCALE_STORAGE_KEY) return
      setLocaleState(isLocale(event.newValue) ? event.newValue : DEFAULT_LOCALE)
    }

    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  const setLocale = useCallback((nextLocale: Locale) => {
    setLocaleState(nextLocale)
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, nextLocale)
    } catch {
      // Ignore storage write errors in restricted environments.
    }
  }, [])

  const intlLocale = INTL_LOCALES[locale]

  const formatNumber = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) =>
      new Intl.NumberFormat(intlLocale, options).format(value),
    [intlLocale],
  )

  const formatDate = useCallback(
    (value: string | Date, options?: Intl.DateTimeFormatOptions) => {
      if (typeof value === 'string') {
        if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          const parsed = new Date(`${value}T00:00:00Z`)
          if (Number.isNaN(parsed.getTime())) return value
          return new Intl.DateTimeFormat(intlLocale, { timeZone: 'UTC', ...options }).format(parsed)
        }
        const parsed = new Date(value)
        if (Number.isNaN(parsed.getTime())) return value
        return new Intl.DateTimeFormat(intlLocale, options).format(parsed)
      }

      if (Number.isNaN(value.getTime())) return ''
      return new Intl.DateTimeFormat(intlLocale, options).format(value)
    },
    [intlLocale],
  )

  const value = useMemo<LanguageContextValue>(
    () => ({
      locale,
      setLocale,
      t: DICTIONARIES[locale],
      formatDate,
      formatNumber,
    }),
    [locale, setLocale, formatDate, formatNumber],
  )

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext)
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider')
  }
  return context
}
