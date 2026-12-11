'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { T } from '@/lib/i18n/literal'
import { setMyLanguage } from '@/app/actions/profile'
import { LOCALES, storeLocale, type Locale } from '@/lib/i18n/login'
import { getRememberToken, saveRememberToken } from '@/lib/auth/remember'
import { getSavedAccounts, saveAccount } from '@/lib/auth/saved-accounts'

// One tap changes the language of the whole app. Saved on the account, on
// this device's login screen and on the saved sign-in, so it sticks.
export function LanguagePicker() {
  const { locale } = useTranslation()
  const router = useRouter()
  const [busy, setBusy] = useState<Locale | null>(null)

  async function pick(next: Locale) {
    if (next === locale || busy) return
    setBusy(next)
    const res = await setMyLanguage(next)
    if (res.token) {
      try {
        storeLocale(next)
        const old = getRememberToken()
        if (old) {
          saveRememberToken(res.token)
          const mine = getSavedAccounts().find(a => a.token === old)
          if (mine) saveAccount({ email: mine.email, name: mine.name, role: mine.role, token: res.token })
        }
      } catch { /* device storage is optional */ }
      router.refresh()
    }
    setBusy(null)
  }

  return (
    <div className="bg-surface border border-[var(--border)] rounded-card p-4">
      <p className="text-xs text-secondary mb-3"><T s="Your language for the whole app. Saved on your account." /></p>
      <div className="grid grid-cols-3 gap-2">
        {LOCALES.map(l => (
          <button
            key={l.value}
            type="button"
            onClick={() => pick(l.value)}
            disabled={!!busy}
            className={[
              'flex flex-col items-center gap-1 py-2.5 rounded-button border text-sm transition-colors disabled:opacity-60',
              l.value === locale
                ? 'border-brand bg-brand/10 text-primary font-semibold'
                : 'border-[var(--border)] text-secondary hover:text-primary hover:bg-surface-elevated',
            ].join(' ')}
          >
            <span className="text-lg leading-none">{l.flag}</span>
            <span>{busy === l.value ? '…' : l.label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
