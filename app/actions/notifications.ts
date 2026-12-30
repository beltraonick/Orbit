'use server'

import { getCurrentUser } from '@/lib/auth/session'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { remindersEnabledFor, sweepIfDue } from '@/lib/notifications/server'

export interface BellNotice {
  id: string
  kind: string
  params: Record<string, unknown>
  url: string | null
  read: boolean
  createdAt: string
}

/** The signed-in person's latest notices (and creates any reminder that is due now). */
export async function listMyNotifications(): Promise<{ items: BellNotice[]; unread: number } | null> {
  const user = getCurrentUser()
  if (!user || !user.company_id || !remindersEnabledFor(user.company_id)) return null
  await sweepIfDue(user.company_id)
  const { data } = await createServiceRoleClient()
    .from('notifications')
    .select('id, kind, params, url, read_at, created_at')
    .eq('profile_id', user.id)
    .eq('company_id', user.company_id)
    .order('created_at', { ascending: false })
    .limit(30)
  const items = (data ?? []).map(n => ({
    id: n.id as string,
    kind: n.kind as string,
    params: (n.params ?? {}) as Record<string, unknown>,
    url: (n.url as string | null) ?? null,
    read: !!n.read_at,
    createdAt: n.created_at as string,
  }))
  return { items, unread: items.filter(i => !i.read).length }
}

/** Marks one notice (or all of them, with 'all') as read — only the signed-in person's own. */
export async function markNotificationsRead(id: string | 'all'): Promise<void> {
  const user = getCurrentUser()
  if (!user || !user.company_id) return
  let q = createServiceRoleClient()
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('profile_id', user.id)
    .is('read_at', null)
  if (id !== 'all') q = q.eq('id', id)
  await q
}

export interface ReminderSlot { kind: 'in' | 'out'; again?: boolean; at: string; url: string; time: string }
export interface ReminderPlan { slots: ReminderSlot[]; lang: string; openToday: boolean }

/**
 * The next 7 days of clock reminders for the signed-in employee (company
 * times, their days off), so the phone app can schedule them on the device —
 * they then ring even with the app closed and no internet.
 */
export async function getMyReminderPlan(): Promise<ReminderPlan | null> {
  const user = getCurrentUser()
  if (!user || user.role !== 'employee' || !user.company_id || !remindersEnabledFor(user.company_id)) return null
  const { companyClockTimes } = await import('@/lib/notifications/server')
  const { localDateTimeParts, zonedTimeToUtc, addMinutesToTime } = await import('@/lib/clock-window')
  const { isDayOff, normalizeWeeklyDaysOff, addDays } = await import('@/lib/schedule')
  const db = createServiceRoleClient()
  const times = await companyClockTimes(user.company_id)
  const { date: today } = localDateTimeParts(new Date(), times.timezone)
  const until = addDays(today, 6)
  const [{ data: me }, { data: overrides }, { data: entries }] = await Promise.all([
    db.from('profiles').select('weekly_days_off, permissions').eq('id', user.id).maybeSingle(),
    db.from('schedule_overrides').select('date, is_off').eq('employee_id', user.id).gte('date', today).lte('date', until),
    db.from('time_entries').select('clock_out').eq('employee_id', user.id).gte('clock_in', zonedTimeToUtc(today, '00:00', times.timezone).toISOString()),
  ])
  // No clock button of their own (a supervisor records their time): nothing to remind.
  if ((me?.permissions as { self_clockin?: boolean } | null)?.self_clockin === false) return { slots: [], lang: user.language, openToday: false }
  const off = normalizeWeeklyDaysOff(me?.weekly_days_off)
  const overrideOf = new Map((overrides ?? []).map(o => [String(o.date).slice(0, 10), o.is_off as boolean]))
  const clockedInToday = (entries ?? []).length > 0
  const openToday = (entries ?? []).some(e => !e.clock_out)
  const outAt = addMinutesToTime(times.end, -15)
  const slots: ReminderSlot[] = []
  for (let i = 0; i < 7; i++) {
    const day = addDays(today, i)
    if (isDayOff(off, overrideOf.get(day), day)) continue
    const at = (time: string) => zonedTimeToUtc(day, time, times.timezone).toISOString()
    if (times.on.clockIn && !(i === 0 && clockedInToday)) {
      slots.push({ kind: 'in', at: at(times.start), url: '/home?clock=in', time: times.start })
      if (times.startAgain) slots.push({ kind: 'in', again: true, at: at(times.startAgain), url: '/home?clock=in', time: times.start })
    }
    if (times.on.clockOut && !(i === 0 && clockedInToday && !openToday)) {
      slots.push({ kind: 'out', at: at(outAt), url: '/home?clock=out', time: times.end })
      if (times.endAgain) slots.push({ kind: 'out', again: true, at: at(times.endAgain), url: '/home?clock=out', time: times.end })
    }
  }
  return { slots, lang: user.language, openToday }
}

/** Settings page: whether this company has the clock reminders feature at all. */
export async function remindersAvailableForMe(): Promise<boolean> {
  const user = getCurrentUser()
  return !!user && user.role === 'admin' && remindersEnabledFor(user.company_id)
}
