import { redirect } from 'next/navigation'
import { getCurrentUser, getImpersonatorToken } from '@/lib/auth/session'
import { touchAccess } from '@/lib/auth/access'
import { mustSignOut, REVOKED_SIGNOUT_PATH } from '@/lib/auth/revocation'
import { documentsEnabledFor } from '@/lib/documents/server'
import { Sidebar } from '@/components/admin/Sidebar'
import { CompanyProvider } from '@/lib/company-context'
import { UserProvider } from '@/lib/user-context'
import { LocaleProvider } from '@/lib/i18n/LocaleContext'
import { OfflineBanner } from '@/components/OfflineBanner'
import { ImpersonationBanner } from '@/components/ImpersonationBanner'
import { SupabaseAuthBridge } from '@/components/SupabaseAuthBridge'
import { getPendingRequests } from '@/app/actions/membership'
import { createClient } from '@/lib/supabase/server'
import { getAttendanceStatus } from '@/app/actions/scheduleActions'
import { countUnseenPayApprovals } from '@/app/actions/payApprovalActions'
import { getCompanyAccess, type CompanyAccess } from '@/lib/billing'
import { AccountBanner } from '@/components/billing/AccountBanner'
import { BugReporter } from '@/components/BugReporter'
import { ConfirmHost } from '@/components/ConfirmHost'
import { PageTracker } from '@/components/PageTracker'
import { getPlanState } from '@/lib/plan-state'
import { PlanProvider, OverPlanBanner, type PlanState } from '@/components/plans/PlanUpgrade'
import { paymentsEnabledFor } from '@/lib/payments/config'
import { remindersEnabledFor } from '@/lib/notifications/server'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = getCurrentUser()

  if (!user) redirect('/login')
  if (user.status === 'pending') redirect('/pending')
  if (user.role === 'client') redirect('/client')
  if (user.role === 'owner') redirect('/owner/dashboard')
  if (user.role !== 'admin') redirect('/home')
  if (await mustSignOut(user)) redirect(REVOKED_SIGNOUT_PATH)

  // Skip while the owner is impersonating — otherwise their own
  // browsing would masquerade as this account's real activity.
  if (!getImpersonatorToken()) await touchAccess(user.id, user.company_id)

  const [{ requests }, attendance, newPayApprovals] = await Promise.all([
    getPendingRequests(),
    getAttendanceStatus(),
    countUnseenPayApprovals(),
  ])
  const pendingCount = requests?.length ?? 0
  const alerts = {
    notClockedIn: attendance?.missing.length ?? 0,
    dayOffRequests: attendance?.pendingRequests ?? 0,
    newPayApprovals,
  }

  let auditCount = 0
  try {
    const supabase = createClient()
    const { count } = await supabase
      .from('task_audit_log')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', user.company_id)
      .eq('is_read', false)
    auditCount = count ?? 0
  } catch {
    // table may not exist yet
  }

  let access: CompanyAccess | null = null
  try {
    access = await getCompanyAccess(createClient(), user.company_id as string)
  } catch {
    // never block the admin screens over this
  }

  let planState: PlanState | null = null
  try {
    planState = await getPlanState(createClient(), user.company_id as string, true, access)
  } catch {
    // plan prompts just stay hidden
  }

  return (
    // Every non-owner profile always has a company_id — owner is the
    // only role that isn't scoped to one, and it's redirected above.
    <LocaleProvider locale={user.language}>
      <CompanyProvider companyId={user.company_id as string}>
        <UserProvider user={{ id: user.id, name: user.full_name }}>
          <div className="admin-shell flex h-[var(--app-h)] bg-background overflow-hidden">
            <SupabaseAuthBridge />
            <OfflineBanner />
            <Sidebar user={user} pendingCount={pendingCount} auditCount={auditCount} alerts={alerts} financeEnabled={paymentsEnabledFor(user.company_id)} bellEnabled={remindersEnabledFor(user.company_id)} documentsEnabled={documentsEnabledFor(user.company_id)} />
            {/* mobile top = 3.5rem + safe-area-top via .pt-safe-header; resets at md */}
            <main className="flex-1 md:ml-[240px] overflow-y-auto overscroll-y-contain pt-safe-header pb-admin-nav md:pb-0">
              {access && (
                <AccountBanner role="admin" state={access.state} blocked={access.blocked} trialDaysLeft={access.trialDaysLeft} subscribed={access.subscribed} provider={access.provider} />
              )}
              {planState ? (
                <PlanProvider value={planState}>
                  <OverPlanBanner />
                  {children}
                </PlanProvider>
              ) : children}
            </main>
            <ImpersonationBanner />
            <BugReporter />
            <ConfirmHost />
            <PageTracker />
          </div>
        </UserProvider>
      </CompanyProvider>
    </LocaleProvider>
  )
}
