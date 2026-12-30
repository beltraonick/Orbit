'use server'

import { getCurrentUser } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import type { PayMap, PayPerson, ServiceItem, TaskPay } from '@/lib/task-services'

// Pay per service inside a room task (task_pay_items). Releasing one creates a
// normal "production" entry in manual_compensations, which payroll already
// reads. Nothing here touches hours, rates or a finalized payroll.

// Who may set amounts and release pay. The table's own policy says the same.
const mayRelease = (user: ReturnType<typeof getCurrentUser>) => !!user && user.role === 'admin' && !!user.company_id

/** null = the feature isn't on in this database (or not allowed): the board simply doesn't show it. */
export async function loadTaskPay(projectId: string): Promise<{ pay: PayMap; people: PayPerson[] } | null> {
  const user = getCurrentUser()
  if (!mayRelease(user)) return null
  const supabase = createClient()
  const [rows, emps, workers] = await Promise.all([
    supabase.rpc('orbit_task_pay_read', { p_project: projectId }),
    supabase.from('profiles').select('id, full_name, daily_rate, hourly_rate').eq('company_id', user!.company_id!).eq('auth_status', 'approved').in('role', ['admin', 'employee']).order('full_name'),
    supabase.from('workers').select('id, full_name, daily_rate, hourly_rate').eq('company_id', user!.company_id!).eq('status', 'active').order('full_name'),
  ])
  if (rows.error) {
    // PGRST202 = function not there yet. Anything else is worth a log line.
    if (rows.error.code !== 'PGRST202') console.error('[task-pay] load:', rows.error.message)
    return null
  }
  type P = { id: string; full_name: string; daily_rate: number | null; hourly_rate: number | null }
  const person = (type: PayPerson['type']) => (p: P): PayPerson =>
    ({ id: p.id, type, full_name: p.full_name, also: Number(p.daily_rate) > 0 ? 'day' : Number(p.hourly_rate) > 0 ? 'hour' : null })
  const pay: PayMap = {}
  for (const r of (rows.data ?? []) as { task_id: string; items: ServiceItem[]; version: string }[]) pay[r.task_id] = { items: r.items, version: r.version }
  return { pay, people: [...((emps.data ?? []) as P[]).map(person('employee')), ...((workers.data ?? []) as P[]).map(person('worker'))] }
}

export type PayError = 'not_admin' | 'task_gone' | 'changed' | 'locked' | 'person' | 'invalid' | 'bad_day' | 'failed'

/** Saves the whole list of one task, all or nothing. Sending the same list twice changes nothing. */
export async function saveTaskPay(taskId: string, room: string, items: ServiceItem[], seen: string | null, day: string): Promise<{ ok: true; saved: TaskPay } | { error: PayError }> {
  const user = getCurrentUser()
  if (!mayRelease(user)) return { error: 'not_admin' }
  const { data, error } = await createClient().rpc('orbit_task_pay_save', {
    p_task: taskId,
    p_room: room,
    p_seen: seen,
    p_day: day,
    p_items: items.map(i => ({ id: i.id, service: i.service, person_type: i.person_type, person_id: i.person_id, amount: i.amount, done: i.done, by_room: i.by_room })),
  })
  if (error) {
    const known = /pay:(not_admin|task_gone|changed|locked|person|invalid|bad_day)/.exec(error.message)?.[1] as PayError | undefined
    if (!known) console.error('[task-pay] save:', error.message)
    return { error: known ?? 'failed' }
  }
  return { ok: true, saved: data as TaskPay }
}

/** id = the payroll entry's id. */
export interface MyServicePay { id: string; room: string; service: string; amount: number; day: string }

/** What the signed-in person did per service and hasn't been paid yet, from `from` (YYYY-MM-DD) on. */
export async function myServicePay(from: string): Promise<MyServicePay[]> {
  const user = getCurrentUser()
  if (!user?.company_id || !/^\d{4}-\d{2}-\d{2}$/.test(from)) return []
  // The amount, day and person come from the payroll entry itself, never from a copy.
  const { data } = await createClient()
    .from('task_pay_items')
    .select('room, service, compensation_id, entry:compensation_id!inner(amount, compensation_date)')
    .eq('entry.person_type', 'employee')
    .eq('entry.person_id', user.id)
    .is('entry.payroll_period_id', null)
    .gte('entry.compensation_date', from)
    .limit(300)
  type Row = { room: string; service: string; compensation_id: string; entry: { amount: number; compensation_date: string } }
  return ((data ?? []) as unknown as Row[])
    .map(r => ({ id: r.compensation_id, room: r.room, service: r.service, amount: Number(r.entry.amount), day: r.entry.compensation_date }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.room.localeCompare(b.room, undefined, { numeric: true }))
}
