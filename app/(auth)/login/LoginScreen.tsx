'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { LoginForm } from './LoginForm'
import { LanguageSwitcher } from './LanguageSwitcher'
import { getStoredLocale, storeLocale, t, type Locale } from '@/lib/i18n/login'
import { restoreSession } from '@/app/actions/auth'
import { getRememberToken, clearRememberToken, roleRedirectPath, saveRememberToken } from '@/lib/auth/remember'
import { getSavedAccounts, removeSavedAccount, saveAccount, type SavedAccount } from '@/lib/auth/saved-accounts'

export function LoginScreen({ showOwnerRole = false }: { showOwnerRole?: boolean }) {
  const router = useRouter()
  const [locale, setLocale] = useState<Locale>('en')
  // Starts true so we don't flash the login form while checking for a
  // saved session to silently restore (see lib/auth/remember.ts).
  const [restoring, setRestoring] = useState(true)
  const [saved, setSaved] = useState<SavedAccount[]>([])
  const [showForm, setShowForm] = useState(false)
  const [switching, setSwitching] = useState<string | null>(null)
  const [savedError, setSavedError] = useState('')

  useEffect(() => { setSaved(getSavedAccounts()) }, [])

  async function continueAs(a: SavedAccount) {
    setSwitching(a.email)
    setSavedError('')
    try {
      // The flag picked on this screen wins over the language of that old login.
      const result = await restoreSession(a.token, locale)
      if (result.error) {
        removeSavedAccount(a.email)
        setSaved(getSavedAccounts())
        setSavedError(t(locale, 'savedExpired'))
        setSwitching(null)
        setShowForm(true)
        return
      }
      const token = result.token ?? a.token
      if (result.token) saveAccount({ email: a.email, name: a.name, role: a.role, token })
      saveRememberToken(token)
      router.push(roleRedirectPath(result.role, result.status))
    } catch {
      setSwitching(null)
    }
  }

  function forget(email: string) {
    removeSavedAccount(email)
    const left = getSavedAccounts()
    setSaved(left)
    if (left.length === 0) setShowForm(true)
  }

  useEffect(() => {
    setLocale(getStoredLocale())
  }, [])

  useEffect(() => {
    const token = getRememberToken()
    if (!token) { setRestoring(false); return }

    restoreSession(token)
      .then(result => {
        if (result.error) {
          clearRememberToken()
          setRestoring(false)
          return
        }
        if (result.token) saveRememberToken(result.token)
        router.push(roleRedirectPath(result.role, result.status))
      })
      .catch(() => setRestoring(false))
  }, [router])

  function handleChange(l: Locale) {
    setLocale(l)
    storeLocale(l)
  }

  if (restoring) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="w-7 h-7 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-sm">

        <LanguageSwitcher locale={locale} onChange={handleChange} />

        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.png" alt="Orbit Constructions" className="w-14 h-14 rounded-2xl mb-4 shadow-lg object-cover" />
          <h1 className="text-2xl font-bold text-primary tracking-tight">Orbit Constructions</h1>
          <p className="text-sm text-secondary mt-1">{t(locale, 'tagline')}</p>
        </div>

        {/* Accounts saved on this device (one tap to get back in) */}
        {saved.length > 0 && !showForm && (
          <div className="bg-surface rounded-card border border-[var(--border)] p-4 mb-4">
            <p className="text-xs font-semibold text-tertiary uppercase tracking-wide mb-2">{t(locale, 'savedTitle')}</p>
            <div className="divide-y divide-[var(--border)]">
              {saved.map(a => (
                <div key={a.email} className="flex items-center gap-3 py-2.5">
                  <div className="w-10 h-10 rounded-full bg-brand/10 text-brand font-semibold text-sm flex items-center justify-center flex-shrink-0">
                    {(a.name || a.email).split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-primary truncate">{a.name || a.email}</p>
                    <p className="text-xs text-tertiary truncate">{a.email}</p>
                  </div>
                  <button
                    onClick={() => continueAs(a)}
                    disabled={!!switching}
                    className="text-xs px-3 py-1.5 rounded-button bg-brand text-white font-medium disabled:opacity-60"
                  >
                    {switching === a.email ? '…' : t(locale, 'savedContinue')}
                  </button>
                  <button
                    onClick={() => forget(a.email)}
                    aria-label={t(locale, 'savedRemove')}
                    title={t(locale, 'savedRemove')}
                    className="p-1.5 text-tertiary hover:text-danger"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <button onClick={() => setShowForm(true)} className="w-full mt-2 text-sm text-brand font-medium py-2">
              {t(locale, 'savedOther')}
            </button>
          </div>
        )}

        {savedError && <p className="text-xs text-danger text-center mb-3">{savedError}</p>}

        {(saved.length === 0 || showForm) && (
        <div className="bg-surface rounded-card border border-[var(--border)] p-6">
          <LoginForm locale={locale} showOwnerRole={showOwnerRole} />
        </div>
        )}


      </div>
    </div>
  )
}
