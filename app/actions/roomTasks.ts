'use server'

import { getCurrentUser } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'

type Item = { text: string; done: boolean }
type Room = { status: string; checklist: Item[] }
type Change = { field: string; old_value: unknown; new_value: unknown }

const items = (v: unknown): Item[] => (Array.isArray(v) ? (v as Item[]) : [])

// The "Complete" button on the project board. Admin only.
//   done = true  → room completed, every checklist item ticked.
//   done = false → room back to how it was before that click (from the history).
// Never touches hours, payroll or people. Safe to call twice.
export async function setRoomDone(taskId: string, done: boolean): Promise<{ error: string } | ({ ok: true } & Room)> {
  const user = getCurrentUser()
  if (!user || user.role !== 'admin' || !user.company_id) return { error: 'Unauthorized' }
  const supabase = createClient()

  const { data: task, error: readErr } = await supabase
    .from('tasks')
    .select('id, title, status, checklist, project_id')
    .eq('id', taskId)
    .eq('company_id', user.company_id)
    .maybeSingle()
  if (readErr) return { error: readErr.message }
  if (!task) return { error: 'Task not found' }

  const now = items(task.checklist)
  // Already there (second tap, another admin, a retry after a lost answer).
  if (done === (task.status === 'completed')) return { ok: true, status: task.status, checklist: now }

  const next: Room = done
    ? { status: 'completed', checklist: now.map(c => ({ ...c, done: true })) }
    : await beforeCompletion(supabase, taskId, user.company_id, now)

  // Only if nobody changed the status in the meantime.
  const { data: saved, error } = await supabase
    .from('tasks')
    .update({ ...next, completed_at: done ? new Date().toISOString() : null })
    .eq('id', taskId)
    .eq('company_id', user.company_id)
    .eq('status', task.status)
    .select('status, checklist')
    .maybeSingle()
  if (error) return { error: error.message }
  if (!saved) return { error: 'This task was just changed by someone else.' }

  // From here on the room is saved: a problem below never undoes or hides that.
  const changes: Change[] = [{ field: 'status', old_value: task.status, new_value: next.status }]
  if (JSON.stringify(now) !== JSON.stringify(next.checklist)) changes.push({ field: 'checklist', old_value: now, new_value: next.checklist })
  const [{ data: profile }, { data: all }] = await Promise.all([
    supabase.from('profiles').select('id, full_name').eq('email', user.email).eq('company_id', user.company_id).maybeSingle(),
    supabase.from('tasks').select('status').eq('project_id', task.project_id).eq('company_id', user.company_id),
  ])
  const { error: logErr } = await supabase.from('task_audit_log').insert({
    task_id: taskId,
    project_id: task.project_id,
    company_id: user.company_id,
    changed_by_profile_id: profile?.id ?? null,
    changed_by_name: profile?.full_name ?? user.full_name,
    task_title: task.title,
    changes,
    is_read: true, // the admin did it, so it isn't a "changed by employees" alert
  })
  if (logErr) console.error('[room-done] history not saved:', logErr.message)
  if (all?.length) {
    const progress = Math.round((all.filter(t => t.status === 'completed').length / all.length) * 100)
    const { error: progErr } = await supabase.from('projects').update({ progress }).eq('id', task.project_id).eq('company_id', user.company_id)
    if (progErr) console.error('[room-done] progress not saved:', progErr.message)
  }
  return { ok: true, ...next }
}

// How the room was before it was last completed. Ticks are only taken back if
// the checklist is still exactly as the button left it; otherwise it stays.
async function beforeCompletion(supabase: ReturnType<typeof createClient>, taskId: string, companyId: string, now: Item[]): Promise<Room> {
  const { data } = await supabase
    .from('task_audit_log')
    .select('changes')
    .eq('task_id', taskId)
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(10)
  // Newest entry that changed the status; useful only if it was the completion.
  const entry = (data ?? []).map(r => (r.changes ?? []) as Change[]).find(c => c.some(x => x.field === 'status'))
  const change = entry?.find(x => x.field === 'status')
  const last = change?.new_value === 'completed' ? entry : undefined
  const status = last && change?.old_value
  const list = last?.find(x => x.field === 'checklist')
  const untouched = !!list && JSON.stringify(items(list.new_value)) === JSON.stringify(now)
  return {
    status: status === 'pending' || status === 'in_progress' ? status : 'in_progress',
    checklist: untouched ? items(list?.old_value) : now,
  }
}
