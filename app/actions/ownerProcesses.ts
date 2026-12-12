'use server'

import { getCurrentUser } from '@/lib/auth/session'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { revalidatePath } from 'next/cache'

// Owner panel: see the processes companies saved and turn a good one into an
// Orbit Standard process (a copy, without the company name, that every
// company can see). The company keeps its own process unchanged.

export interface OwnerProcessRow {
  id: string
  name: string
  companyName: string
  unitLabel: string | null
  steps: number
  areas: number
  usage: number
  isStandard: boolean
}

export async function ownerListProcesses(): Promise<{ rows: OwnerProcessRow[]; standard: OwnerProcessRow[]; missing?: boolean }> {
  const user = getCurrentUser()
  if (!user || user.role !== 'owner') return { rows: [], standard: [] }
  const sb = createServiceRoleClient()
  const { data, error } = await sb
    .from('processes')
    .select('id, name, unit_label, steps, fixed_items, usage_count, is_standard, company:company_id(name)')
    .order('usage_count', { ascending: false })
    .limit(200)
  if (error) return { rows: [], standard: [], missing: true }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = (data ?? []).map((r: any): OwnerProcessRow => ({
    id: r.id, name: r.name, companyName: r.company?.name ?? '—', unitLabel: r.unit_label,
    steps: Array.isArray(r.steps) ? r.steps.length : 0, areas: Array.isArray(r.fixed_items) ? r.fixed_items.length : 0,
    usage: r.usage_count ?? 0, isStandard: !!r.is_standard,
  }))
  return { rows: rows.filter(r => !r.isStandard), standard: rows.filter(r => r.isStandard) }
}

export async function ownerPromoteProcess(id: string, name: string): Promise<{ error?: string }> {
  const user = getCurrentUser()
  if (!user || user.role !== 'owner') return { error: 'Not authorized.' }
  const sb = createServiceRoleClient()
  const { data: src } = await sb.from('processes').select('category, unit_label, icon, steps, fixed_items').eq('id', id).maybeSingle()
  if (!src) return { error: 'Not found.' }
  const { error } = await sb.from('processes').insert({
    company_id: null, is_standard: true, name: name.trim().slice(0, 80) || 'Process',
    category: src.category, unit_label: src.unit_label, icon: src.icon ?? null, steps: src.steps, fixed_items: src.fixed_items, source_process_id: id,
  })
  if (error) return { error: error.message }
  revalidatePath('/owner/processes')
  return {}
}

export async function ownerRemoveStandard(id: string): Promise<{ error?: string }> {
  const user = getCurrentUser()
  if (!user || user.role !== 'owner') return { error: 'Not authorized.' }
  const { error } = await createServiceRoleClient().from('processes').delete().eq('id', id).eq('is_standard', true)
  if (error) return { error: error.message }
  revalidatePath('/owner/processes')
  return {}
}
