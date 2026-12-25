import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/session'
import { getMyProfile } from '@/app/actions/profile'
import { getCompanyAccess } from '@/lib/billing'
import { createClient } from '@/lib/supabase/server'
import { mustSignOut, REVOKED_SIGNOUT_PATH } from '@/lib/auth/revocation'
import { LogoutForm } from '@/components/LogoutForm'
import { LocaleProvider } from '@/lib/i18n/LocaleContext'
import { t } from '@/lib/i18n/translate'
import { ProfileForm, type ProfilePlan } from './ProfileForm'
import { BugReporter } from '@/components/BugReporter'
import { ConfirmHost } from '@/components/ConfirmHost'

const BACK_BY_ROLE: Record<string, string> = {
  admin: '/admin/dashboard',
  employee: '/home',
  client: '/client',
  owner: '/owner/dashboard',
}

// The paid plan, for the company admin only. Trials, ended subscriptions and
// companies with unlimited access keep the profile as it always was.
async function paidPlan(companyId: string): Promise<ProfilePlan | null> {
  try {
    const a = await getCompanyAccess(createClient(), companyId)
    if (!a.subscribed || a.unlimited || (a.state !== 'active' && a.state !== 'past_due')) return null
    return { planKey: a.planKey, interval: a.interval, pastDue: a.state === 'past_due' }
  } catch {
    return null
  }
}

export default async function ProfilePage() {
  const user = getCurrentUser()
  if (!user) redirect('/login')
  if (await mustSignOut(user)) redirect(REVOKED_SIGNOUT_PATH)

  const [profile, plan] = await Promise.all([
    getMyProfile(),
    user.role === 'admin' && user.company_id ? paidPlan(user.company_id) : null,
  ])
  const backHref = BACK_BY_ROLE[user.role] ?? '/login'
  // The session carries the language chosen at login / saved in Profile.
  const locale = user.language ?? profile?.language

  return (
    <LocaleProvider locale={locale}>
      <div className="min-h-screen bg-background">
        {/* The notch padding sits ABOVE the 56px bar, not inside it: with a
            fixed h-14 the iPhone safe-area inset (~47px) left ~9px for the
            buttons, pushing Back under the status bar where it can't be tapped. */}
        <header
          className="bleed-top glass-bar fixed top-0 left-0 right-0 z-40 bg-surface border-b border-[var(--border)]"
          style={{ paddingTop: 'var(--sat)' }}
        >
          <div className="flex items-center justify-between px-4 h-14">
          <Link href={backHref} className="flex items-center gap-2 text-sm font-medium text-primary min-h-[44px] pr-3">
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
              <path fillRule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
            {t(locale, 'profile.back')}
          </Link>
          <p className="text-sm font-semibold text-primary">{t(locale, 'profile.header')}</p>
          <LogoutForm>
            <button type="submit" className="text-xs text-secondary hover:text-danger transition-colors min-h-[44px] pl-3">{t(locale, 'profile.signOut')}</button>
          </LogoutForm>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-6 md:py-8" style={{ paddingTop: 'calc(3.5rem + var(--sat))' }}>
          <ProfileForm
            plan={plan}
            initialProfile={{
              id: user.id,
              full_name: profile?.full_name ?? user.full_name,
              email: profile?.email ?? user.email,
              phone: profile?.phone ?? null,
              avatar_url: profile?.avatar_url ?? null,
              language: profile?.language ?? user.language,
              email_notifications: profile?.email_notifications ?? true,
              role: user.role,
            }}
          />
        </main>
      </div>
      <BugReporter />
      <ConfirmHost />
    </LocaleProvider>
  )
}
