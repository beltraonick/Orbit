import { redirect } from 'next/navigation'
import { getCurrentUser, getImpersonatorToken } from '@/lib/auth/session'
import { touchAccess } from '@/lib/auth/access'
import { mustSignOut, REVOKED_SIGNOUT_PATH } from '@/lib/auth/revocation'
import { createClient } from '@/lib/supabase/server'
import { EmployeeNav } from './EmployeeNav'
import { CompanyProvider } from '@/lib/company-context'
import { PermissionsProvider } from '@/lib/permissions-context'
import { LocaleProvider } from '@/lib/i18n/LocaleContext'
import { OfflineBanner } from '@/components/OfflineBanner'
import { ImpersonationBanner } from '@/components/ImpersonationBanner'
import { SupabaseAuthBridge } from '@/components/SupabaseAuthBridge'
import type { EmployeePermissions } from '@/lib/permissions'
import { getCompanyAccess } from '@/lib/billing'
import { AccountBanner } from '@/components/billing/AccountBanner'
import { BugReporter } from '@/components/BugReporter'
import { ConfirmHost } from '@/components/ConfirmHost'
import { PageTracker } from '@/components/PageTracker'
import { NativeReminders } from '@/components/notifications/NativeReminders'
import { remindersEnabledFor } from '@/lib/notifications/server'
import { getPlanState } from '@/lib/plan-state'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { PlanProvider, type PlanState } from '@/components/plans/PlanUpgrade'

const FALLBACK_PLAN: PlanState = {
  planKey: 'business', unlimited: true,
  features: { ai: true, receiptAi: true, quickbooks: true, changeOrders: true, supervisors: true, payApproval: true },
  fieldTeamLimit: null, adminLimit: null, fieldTeamUsed: 0, adminsUsed: 0, companyName: '', isAdmin: false,
}

const supabaseReady =
  !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
  !process.env.NEXT_PUBLIC_SUPABASE_URL.startsWith('your_')

export default async function EmployeeLayout({ children }: { children: React.ReactNode }) {
  const user = getCurrentUser()

  if (!user) redirect('/login')
  if (user.status === 'pending') redirect('/pending')
  if (user.role === 'admin') redirect('/admin/dashboard')
  if (user.role === 'client') redirect('/client')
  if (user.role === 'owner') redirect('/owner/dashboard')
  if (await mustSignOut(user)) redirect(REVOKED_SIGNOUT_PATH)

  if (!getImpersonatorToken()) await touchAccess(user.id, user.company_id)

  let planState: PlanState | null = null
  if (supabaseReady && user.company_id) {
    try {
      planState = await getPlanState(createServiceRoleClient(), user.company_id, false)
    } catch {
      // plan locks just stay off
    }
  }

  let permissions: EmployeePermissions = {}
  if (supabaseReady) {
    try {
      const supabase = createClient()
      const { data: profile } = await supabase
        .from('profiles')
        .select('permissions')
        .eq('email', user.email)
        .eq('company_id', user.company_id)
        .maybeSingle()
      permissions = (profile?.permissions as EmployeePermissions | null) ?? {}
      // Supervisor tools are a Pro feature: on a plan without them the
      // menu entries stay hidden (the saved permissions are not changed).
      if (planState && !planState.unlimited && !planState.features.supervisors) {
        permissions = { ...permissions, supervisor: false, checkin_team: false, create_extras: false, close_payroll: false }
      }
    } catch {
      // silent — permission-gated features just stay hidden
    }
  }

  let accountBlocked = false
  if (supabaseReady && user.company_id) {
    try {
      accountBlocked = (await getCompanyAccess(createClient(), user.company_id)).blocked
    } catch {
      // never block the screen over this
    }
  }

  return (
    <LocaleProvider locale={user.language}>
      <CompanyProvider companyId={user.company_id as string}>
        <PermissionsProvider permissions={permissions}>
         <PlanProvider value={planState ?? FALLBACK_PLAN}>
          <div className="min-h-screen bg-background pb-28 safe-top">
            <SupabaseAuthBridge />
            <OfflineBanner />
            {accountBlocked && <AccountBanner role="employee" state="expired" blocked trialDaysLeft={null} subscribed={false} />}
            {children}
            <EmployeeNav />
            <ImpersonationBanner />
            <BugReporter />
            <ConfirmHost />
            <PageTracker />
            {user.role === 'employee' && remindersEnabledFor(user.company_id) && <NativeReminders />}
          </div>
         </PlanProvider>
        </PermissionsProvider>
      </CompanyProvider>
    </LocaleProvider>
  )
}
