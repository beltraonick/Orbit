import { redirect } from 'next/navigation'
import { Greeting } from '@/components/Greeting'
import { Avatar } from '@/components/ui/Avatar'
import Link from 'next/link'
import { getCurrentUser, getImpersonatorToken } from '@/lib/auth/session'
import { touchAccess } from '@/lib/auth/access'
import { mustSignOut, REVOKED_SIGNOUT_PATH } from '@/lib/auth/revocation'
import { LogoutForm } from '@/components/LogoutForm'
import { ImpersonationBanner } from '@/components/ImpersonationBanner'
import { SupabaseAuthBridge } from '@/components/SupabaseAuthBridge'
import { LocaleProvider } from '@/lib/i18n/LocaleContext'
import { t } from '@/lib/i18n/translate'
import { ClientNav } from './ClientNav'
import { ThemeToggle } from '@/components/ThemeToggle'
import { BugReporter } from '@/components/BugReporter'
import { ConfirmHost } from '@/components/ConfirmHost'
import { PageTracker } from '@/components/PageTracker'
import { paymentsEnabledFor } from '@/lib/payments/config'
import { remindersEnabledFor } from '@/lib/notifications/server'
import { Bell } from '@/components/notifications/Bell'

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const user = getCurrentUser()

  if (!user) redirect('/login')
  if (user.status === 'pending') redirect('/pending')
  if (user.role !== 'client') {
    if (user.role === 'admin') redirect('/admin/dashboard')
    if (user.role === 'owner') redirect('/owner/dashboard')
    redirect('/home')
  }
  if (await mustSignOut(user)) redirect(REVOKED_SIGNOUT_PATH)

  if (!getImpersonatorToken()) await touchAccess(user.id, user.company_id)

  return (
    <LocaleProvider locale={user.language}>
    <SupabaseAuthBridge />
    <div className="min-h-screen bg-background">
      {/* Top bar */}
      <header className="bleed-top glass-bar fixed top-0 left-0 right-0 z-40 bg-surface border-b border-[var(--border)]" style={{ paddingTop: 'var(--sat)' }}>
        <div className="flex items-center justify-between gap-3 pl-5 pr-3 h-14">
        <Link href="/profile" className="flex items-center gap-3 min-w-0">
          <Avatar name={user.full_name} size="md" />
          <Greeting name={user.full_name} />
        </Link>
        <div className="flex items-center gap-2">
          {remindersEnabledFor(user.company_id) && <Bell />}
          <Link href="/profile" className="text-right hidden sm:block hover:opacity-80 transition-opacity">
            <p className="text-xs font-medium text-primary leading-tight">{user.full_name}</p>
            <p className="text-[10px] text-tertiary">{t(user.language, 'common.role.client')}</p>
          </Link>
          <ThemeToggle />
          <LogoutForm>
            <button
              type="submit"
              className="p-2 rounded-button text-secondary hover:text-danger hover:bg-danger/10 transition-colors"
              title={user.language === 'pt' ? 'Sair' : user.language === 'es' ? 'Cerrar sesión' : 'Sign out'}
            >
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                <path fillRule="evenodd" d="M3 3a1 1 0 00-1 1v12a1 1 0 102 0V4a1 1 0 00-1-1zm10.293 9.293a1 1 0 001.414 1.414l3-3a1 1 0 000-1.414l-3-3a1 1 0 10-1.414 1.414L14.586 9H7a1 1 0 100 2h7.586l-1.293 1.293z" clipRule="evenodd" />
              </svg>
            </button>
          </LogoutForm>
        </div>
        </div>
      </header>

      <div style={{ paddingTop: 'calc(3.5rem + var(--sat))' }}>
        <div className="sticky z-30" style={{ top: 'calc(3.5rem + var(--sat))' }}>
          <ClientNav financeEnabled={paymentsEnabledFor(user.company_id)} />
        </div>

        <main className="pb-8 min-h-screen">
          {children}
        </main>
      </div>
    </div>
    <ImpersonationBanner />
    <BugReporter />
    <ConfirmHost />
    <PageTracker />
    </LocaleProvider>
  )
}
