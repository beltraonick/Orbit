import 'server-only'
import { createServiceRoleClient } from '@/lib/supabase/service-role'

// "First steps" guide on the dashboard of a NEW company account. Only for
// companies created on/after ONBOARDING_SINCE (so existing customers never
// see it) and only in their first 60 days. Read-only: 4 small counts.

const ONBOARDING_SINCE = '2026-12-20T00:00:00Z'
const SHOW_DAYS = 60

export interface OnboardingState {
  companyId: string
  steps: { key: 'settings' | 'employee' | 'project' | 'clock'; done: boolean; href: string }[]
}

export async function getOnboardingState(companyId: string | null | undefined): Promise<OnboardingState | null> {
  if (!companyId) return null
  try {
    const db = createServiceRoleClient()
    const { data: company } = await db.from('companies').select('created_at').eq('id', companyId).maybeSingle()
    const created = company?.created_at as string | undefined
    if (!created || created < ONBOARDING_SINCE) return null
    if (Date.now() - new Date(created).getTime() > SHOW_DAYS * 86_400_000) return null
    const head = { count: 'exact' as const, head: true }
    const [settings, employees, projects, entries] = await Promise.all([
      db.from('company_document_settings').select('id', head).eq('company_id', companyId),
      db.from('profiles').select('id', head).eq('company_id', companyId).eq('role', 'employee'),
      db.from('projects').select('id', head).eq('company_id', companyId),
      db.from('time_entries').select('id', head).eq('company_id', companyId),
    ])
    const steps: OnboardingState['steps'] = [
      { key: 'settings', done: (settings.count ?? 0) > 0, href: '/admin/settings' },
      { key: 'employee', done: (employees.count ?? 0) > 0, href: '/admin/employees' },
      { key: 'project', done: (projects.count ?? 0) > 0, href: '/admin/projects' },
      { key: 'clock', done: (entries.count ?? 0) > 0, href: '/admin/team-clock' },
    ]
    if (steps.every(s => s.done)) return null
    return { companyId, steps }
  } catch {
    return null
  }
}
