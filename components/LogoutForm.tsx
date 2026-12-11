'use client'

import { useContext, useState } from 'react'
import { LocaleCtx } from '@/lib/i18n/LocaleContext'
import { logout } from '@/app/actions/auth'
import { clearRememberToken } from '@/lib/auth/remember'
import { getStoredLocale, t } from '@/lib/i18n/login'

// Drop-in replacement for <form action={logout}>: also clears the
// localStorage session backup (lib/auth/remember.ts) so an explicit
// logout doesn't get silently undone by the auto-restore on next launch.
// The account stays in "Accounts on this device" on the login screen.
// Shows "Signing out…" right away so the tap is never silent.
export function LogoutForm({ children, className }: { children: React.ReactNode; className?: string }) {
  const [leaving, setLeaving] = useState(false)
  const ctxLocale = useContext(LocaleCtx)
  return (
    <form
      action={logout}
      onSubmit={() => { clearRememberToken(); setLeaving(true) }}
      className={className}
    >
      {children}
      {leaving && (
        <div className="fixed inset-0 z-[100] bg-background/90 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
          <p className="text-sm text-secondary">{t(ctxLocale ?? getStoredLocale(), 'signingOut')}</p>
        </div>
      )}
    </form>
  )
}
