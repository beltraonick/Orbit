'use server'

import { getCurrentUser } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { expandUnits, MAX_TASKS, type ProcessCategory, type ProcessData, type UnitSpec } from '@/lib/processes'

const CATEGORIES: ProcessCategory[] = ['hotel', 'residential', 'finishing', 'other']

function cleanList(v: unknown, max = 60): string[] {
  if (!Array.isArray(v)) return []
  return v.map(x => String(x ?? '').trim().slice(0, 120)).filter(Boolean).slice(0, max)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowToProcess(r: any): ProcessData {
  return {
    id: r.id,
    name: r.name,
    category: (CATEGORIES.includes(r.category) ? r.category : 'other') as ProcessCategory,
    unitLabel: r.unit_label ?? null,
    icon: r.icon ?? null,
    steps: cleanList(r.steps),
    fixedItems: cleanList(r.fixed_items),
    isStandard: !!r.is_standard,
    usageCount: r.usage_count ?? 0,
    updatedAt: r.updated_at,
  }
}

// Processes saved in the database: the company's own + Orbit Standard ones
// promoted from the owner panel. (The built-in Orbit Standard list comes from
// lib/processes.ts on the client, in the user's language.)
export async function listProcesses(): Promise<{ standard: ProcessData[]; company: ProcessData[]; missingTable?: boolean }> {
  const user = getCurrentUser()
  if (!user || !user.company_id) return { standard: [], company: [] }
  const supabase = createClient()
  const { data, error } = await supabase
    .from('processes')
    .select('id, company_id, is_standard, name, category, unit_label, icon, steps, fixed_items, usage_count, updated_at')
    .or(`is_standard.eq.true,company_id.eq.${user.company_id}`)
    .order('name')
  if (error) return { standard: [], company: [], missingTable: /does not exist|schema cache/i.test(error.message) }
  const rows = (data ?? []).map(rowToProcess)
  return { standard: rows.filter(r => r.isStandard), company: rows.filter(r => !r.isStandard) }
}

export async function saveProcess(input: {
  id?: string | null
  name: string
  category: ProcessCategory
  unitLabel: string | null
  icon?: string | null
  steps: string[]
  fixedItems: string[]
  sourceId?: string | null
  /** When a process with the same name exists: 'update' it or save 'new'. */
  onConflict?: 'ask' | 'update' | 'new'
}): Promise<{ ok?: true; id?: string; conflictId?: string; error?: string }> {
  const user = getCurrentUser()
  if (!user || user.role !== 'admin' || !user.company_id) return { error: 'Unauthorized' }
  const name = input.name.trim().slice(0, 80)
  if (!name) return { error: 'Give the process a name.' }
  const steps = cleanList(input.steps)
  const fixed = cleanList(input.fixedItems)
  if (steps.length === 0 && fixed.length === 0) return { error: 'Add at least one step.' }
  const category = CATEGORIES.includes(input.category) ? input.category : 'other'
  const unitLabel = input.unitLabel?.trim().slice(0, 40) || null

  const supabase = createClient()
  let targetId = input.id ?? null

  if (!targetId) {
    const { data: same } = await supabase
      .from('processes')
      .select('id')
      .eq('company_id', user.company_id)
      .eq('is_standard', false)
      .ilike('name', name)
      .limit(1)
      .maybeSingle()
    if (same) {
      if ((input.onConflict ?? 'ask') === 'ask') return { conflictId: same.id }
      if (input.onConflict === 'update') targetId = same.id
    }
  }

  const row = {
    name,
    category,
    unit_label: unitLabel,
    ...(input.icon !== undefined ? { icon: input.icon && /^[a-z]{2,20}$/.test(input.icon) ? input.icon : null } : {}),
    steps,
    fixed_items: fixed,
    updated_at: new Date().toISOString(),
  }

  if (targetId) {
    const { error } = await supabase.from('processes').update(row)
      .eq('id', targetId).eq('company_id', user.company_id).eq('is_standard', false)
    if (error) return { error: error.message }
    revalidatePath('/admin/processes')
    return { ok: true, id: targetId }
  }

  const { data, error } = await supabase.from('processes')
    .insert({ ...row, company_id: user.company_id, is_standard: false, created_by: user.id, source_process_id: input.sourceId && !input.sourceId.startsWith('orbit:') ? input.sourceId : null })
    .select('id').single()
  if (error) return { error: error.message }
  revalidatePath('/admin/processes')
  return { ok: true, id: data.id as string }
}

export async function deleteProcess(id: string): Promise<{ ok?: true; error?: string }> {
  const user = getCurrentUser()
  if (!user || user.role !== 'admin' || !user.company_id) return { error: 'Unauthorized' }
  const { error } = await createClient().from('processes').delete()
    .eq('id', id).eq('company_id', user.company_id).eq('is_standard', false)
  if (error) return { error: error.message }
  revalidatePath('/admin/processes')
  return { ok: true }
}

// Creates the project and all its tasks in one go. With a unit (room,
// apartment…) every unit becomes a room on the project and one task whose
// checklist is the process steps; without a unit every step is a task.
// Fixed areas become one task each. Nothing about pay, hours or dates.
export async function createProjectFromProcess(input: {
  projectName: string
  unitLabel: string | null
  units: UnitSpec | null
  steps: string[]
  fixedItems: string[]
  processId?: string | null
  saveAs?: { name: string; category: ProcessCategory; onConflict: 'update' | 'new' } | null
}): Promise<{ ok?: true; projectId?: string; tasks?: number; error?: string }> {
  const user = getCurrentUser()
  if (!user || user.role !== 'admin' || !user.company_id) return { error: 'Unauthorized' }
  const companyId = user.company_id
  const projectName = input.projectName.trim().slice(0, 120)
  if (!projectName) return { error: 'Give the project a name.' }
  const steps = cleanList(input.steps)
  const fixed = cleanList(input.fixedItems)
  const unitLabel = input.unitLabel?.trim().slice(0, 40) || null
  const units = unitLabel && input.units ? expandUnits(input.units) : []
  if (unitLabel && units.length === 0) return { error: 'Add at least one unit.' }

  const total = (unitLabel ? units.length : steps.length) + fixed.length
  if (total === 0) return { error: 'Nothing to create.' }
  if (total > MAX_TASKS) return { error: `That is ${total} tasks — the limit is ${MAX_TASKS} at once.` }

  const supabase = createClient()
  const { data: project, error: pErr } = await supabase
    .from('projects')
    .insert({ company_id: companyId, name: projectName, status: 'active' })
    .select('id').single()
  if (pErr || !project) return { error: pErr?.message ?? 'Could not create the project.' }
  const projectId = project.id as string

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tasks: any[] = []
  if (unitLabel) {
    const { data: rooms, error: rErr } = await supabase
      .from('project_rooms')
      .insert(units.map(u => ({ project_id: projectId, company_id: companyId, floor: u.floor, label: `${unitLabel} ${u.label}` })))
      .select('id, label')
    if (rErr) return { error: rErr.message }
    const roomByLabel = new Map((rooms ?? []).map(r => [r.label as string, r.id as string]))
    for (const u of units) {
      const label = `${unitLabel} ${u.label}`
      tasks.push({
        company_id: companyId, project_id: projectId, title: label, area: label,
        room_id: roomByLabel.get(label) ?? null, status: 'pending', priority: 'medium',
        checklist: steps.map(text => ({ text, done: false })),
      })
    }
  } else {
    for (const text of steps) {
      tasks.push({ company_id: companyId, project_id: projectId, title: text, area: null, room_id: null, status: 'pending', priority: 'medium', checklist: [] })
    }
  }
  for (const text of fixed) {
    // Same columns on every row: one batch insert fills any missing column
    // with null, and checklist is NOT NULL.
    tasks.push({ company_id: companyId, project_id: projectId, title: text, area: text, room_id: null, status: 'pending', priority: 'medium', checklist: [] })
  }

  for (let i = 0; i < tasks.length; i += 200) {
    const { error } = await supabase.from('tasks').insert(tasks.slice(i, i + 200))
    if (error) return { error: error.message, projectId }
  }

  if (input.processId && !input.processId.startsWith('orbit:')) {
    const { data: p } = await supabase.from('processes').select('usage_count').eq('id', input.processId).maybeSingle()
    if (p) await supabase.from('processes').update({ usage_count: (p.usage_count ?? 0) + 1 }).eq('id', input.processId).eq('company_id', companyId)
  }
  if (input.saveAs?.name?.trim()) {
    await saveProcess({
      name: input.saveAs.name, category: input.saveAs.category, unitLabel, steps, fixedItems: fixed,
      sourceId: input.processId ?? null, onConflict: input.saveAs.onConflict,
    })
  }

  revalidatePath('/admin/projects')
  revalidatePath('/admin/tasks')
  return { ok: true, projectId, tasks: tasks.length }
}
