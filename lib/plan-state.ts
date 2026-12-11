import type { SupabaseClient } from '@supabase/supabase-js'
import { accessHasFeature, accessLimits, getCompanyAccess, type CompanyAccess } from '@/lib/billing'
import { countAdmins, countFieldTeam } from '@/lib/plan-limits'
import type { Feature } from '@/lib/plans'
import type { PlanState } from '@/components/plans/PlanUpgrade'

const FEATURES: Feature[] = ['ai', 'receiptAi', 'quickbooks', 'changeOrders', 'supervisors', 'payApproval']

// What the screens need to show plan locks and upgrade prompts.
export async function getPlanState(supabase: SupabaseClient, companyId: string, isAdmin: boolean, known?: CompanyAccess | null): Promise<PlanState> {
  const access = known ?? await getCompanyAccess(supabase, companyId)
  const [fieldTeamUsed, adminsUsed, company] = await Promise.all([
    countFieldTeam(supabase, companyId),
    countAdmins(supabase, companyId),
    supabase.from('companies').select('name').eq('id', companyId).maybeSingle(),
  ])
  const limits = accessLimits(access)
  return {
    planKey: access.effectivePlanKey,
    unlimited: access.unlimited,
    features: Object.fromEntries(FEATURES.map(f => [f, accessHasFeature(access, f)])) as Record<Feature, boolean>,
    fieldTeamLimit: limits.fieldTeam,
    adminLimit: limits.admins,
    fieldTeamUsed,
    adminsUsed,
    companyName: (company.data?.name as string | undefined) ?? '',
    isAdmin,
  }
}
