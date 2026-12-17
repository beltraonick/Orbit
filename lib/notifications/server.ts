import 'server-only'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { notifyProfiles } from '@/lib/push'
import { localDateTimeParts, zonedTimeToUtc, addMinutesToTime, DEFAULT_CLOCK_WINDOW } from '@/lib/clock-window'
import { DEFAULT_LATE_CUTOFF, isDayOff, normalizeWeeklyDaysOff } from '@/lib/schedule'
import { noticeText, type NoticeKind } from './text'

// The bell + daily clock reminders. Only READS time entries, schedules and
// the company's clock times; the only thing it writes is the notifications
// table (migration 066).
//
// ORBIT_CLOCK_REMINDERS
//   unset / "off"   → no bell, no reminders (default).
//   "on"            → every company.
//   "<id>,<id>,..." → only these companies (pilot).

export function remindersEnabledFor(companyId: string | null | undefined): boolean {
  const v = (process.env.ORBIT_CLOCK_REMINDERS ?? '').trim()
  if (!v || v === 'off') return false
  if (v === 'on') return true
  if (!companyId) return false
  return v.split(',').map(s => s.trim()).includes(companyId)
}

const db = () => createServiceRoleClient()
type Lang = 'en' | 'pt' | 'es'
const asLang = (l: unknown): Lang => (l === 'pt' || l === 'es' ? l : 'en')

interface NewNotice {
  company_id: string
  profile_id: string
  kind: NoticeKind
  params: Record<string, unknown>
  url: string
  dedupe_key: string
}

/** Saves notices (each dedupe_key at most once) and sends a phone notification for the new ones. */
async function addNotices(rows: NewNotice[]): Promise<number> {
  if (rows.length === 0) return 0
  const { data, error } = await db()
    .from('notifications')
    .upsert(rows, { onConflict: 'dedupe_key', ignoreDuplicates: true })
    .select('profile_id, kind, params, url')
  if (error || !data || data.length === 0) return 0
  const ids = Array.from(new Set(data.map(r => r.profile_id as string)))
  const { data: people } = await db().from('profiles').select('id, language').in('id', ids)
  const langOf = new Map((people ?? []).map(p => [p.id as string, asLang(p.language)]))
  for (const r of data) {
    try {
      await notifyProfiles([{ id: r.profile_id as string, language: langOf.get(r.profile_id as string) ?? 'en' }], lang => ({
        ...noticeText(r.kind as string, (r.params ?? {}) as Record<string, unknown>, lang),
        url: (r.url as string) || '/',
      }))
    } catch { /* the bell still has it */ }
  }
  return data.length
}

export interface CompanyClockTimes {
  timezone: string
  start: string      // reminder to clock in (start of the clock-in window)
  lateCutoff: string // after this the company is told who didn't clock in
  end: string        // end of the working day (reminder to clock out ~15 min before)
}

export async function companyClockTimes(companyId: string): Promise<CompanyClockTimes> {
  const { data } = await db().from('company_document_settings').select('*').eq('company_id', companyId).maybeSingle()
  const timezone = (data?.timezone as string | undefined) || DEFAULT_CLOCK_WINDOW.timezone
  const start = (data?.clock_in_window_start as string | undefined) || DEFAULT_CLOCK_WINDOW.clock_in_window_start
  // Same rule as the "didn't clock in" alert the admin already sees.
  const lateCutoff = data?.enforce_clock_window && typeof data.clock_in_window_end === 'string' ? data.clock_in_window_end : DEFAULT_LATE_CUTOFF
  const end = (data?.normal_clock_out_time as string | undefined) || (data?.clock_out_deadline as string | undefined) || DEFAULT_CLOCK_WINDOW.clock_out_deadline
  return { timezone, start, lateCutoff, end }
}

/**
 * Creates today's reminders for one company, as of now. Safe to run any
 * number of times: each reminder exists at most once per person per day.
 */
export async function runClockReminders(companyId: string): Promise<{ created: number }> {
  if (!remindersEnabledFor(companyId)) return { created: 0 }
  const times = await companyClockTimes(companyId)
  const { date: today, time: now } = localDateTimeParts(new Date(), times.timezone)
  if (now < times.start) return { created: 0 }

  const { data: emps } = await db()
    .from('profiles')
    .select('id, full_name, weekly_days_off')
    .eq('company_id', companyId)
    .eq('role', 'employee')
    .eq('status', 'active')
    .order('full_name')
  const employees = (emps ?? []).map(p => ({ id: p.id as string, name: p.full_name as string, off: normalizeWeeklyDaysOff(p.weekly_days_off) }))
  if (employees.length === 0) return { created: 0 }

  const { data: overrides } = await db()
    .from('schedule_overrides')
    .select('employee_id, date, is_off')
    .eq('company_id', companyId)
    .eq('date', today)
  const overrideOf = new Map((overrides ?? []).map(o => [o.employee_id as string, o.is_off as boolean]))
  const working = employees.filter(e => !isDayOff(e.off, overrideOf.get(e.id), today))

  const dayStart = zonedTimeToUtc(today, '00:00', times.timezone).toISOString()
  const { data: entries } = await db()
    .from('time_entries')
    .select('employee_id, clock_out')
    .eq('company_id', companyId)
    .gte('clock_in', dayStart)
  const clockedInToday = new Set((entries ?? []).map(e => e.employee_id as string | null).filter(Boolean) as string[])
  const stillOpen = new Set((entries ?? []).filter(e => !e.clock_out).map(e => e.employee_id as string | null).filter(Boolean) as string[])

  const rows: NewNotice[] = []
  // 1) Clock in: from the start of the window until the end of the day.
  if (now >= times.start && now < times.end) {
    for (const e of working) {
      if (clockedInToday.has(e.id)) continue
      rows.push({ company_id: companyId, profile_id: e.id, kind: 'clock_in_reminder', params: { time: times.start }, url: '/home?clock=in', dedupe_key: `cin:${e.id}:${today}` })
    }
  }
  // 2) Clock out: from 15 minutes before the end of the day, for whoever is still clocked in.
  if (now >= addMinutesToTime(times.end, -15)) {
    for (const id of Array.from(stillOpen)) {
      rows.push({ company_id: companyId, profile_id: id, kind: 'clock_out_reminder', params: { time: times.end }, url: '/home?clock=out', dedupe_key: `cout:${id}:${today}` })
    }
  }
  // 3) The company: once a day, who hadn't clocked in by the cutoff.
  if (now >= times.lateCutoff && now < times.end) {
    const missing = working.filter(e => !clockedInToday.has(e.id))
    if (missing.length > 0) {
      const { data: admins } = await db().from('profiles').select('id').eq('company_id', companyId).eq('role', 'admin')
      for (const a of admins ?? []) {
        rows.push({
          company_id: companyId, profile_id: a.id as string, kind: 'missed_clock_in',
          params: { count: missing.length, names: missing.map(m => m.name), time: times.lateCutoff },
          url: '/admin/team-clock', dedupe_key: `miss:${a.id}:${today}`,
        })
      }
    }
  }
  return { created: await addNotices(rows) }
}

// A sweep at most every 2 minutes per company, per server instance, when
// someone opens the bell — so reminders appear even if no scheduler ran.
const lastSweep = new Map<string, number>()
export async function sweepIfDue(companyId: string) {
  const last = lastSweep.get(companyId) ?? 0
  if (Date.now() - last < 120_000) return
  lastSweep.set(companyId, Date.now())
  try { await runClockReminders(companyId) } catch { /* never blocks the bell */ }
}

/** Every company that has reminders on (for the scheduled sweep). */
export async function companiesWithReminders(): Promise<string[]> {
  const v = (process.env.ORBIT_CLOCK_REMINDERS ?? '').trim()
  if (!v || v === 'off') return []
  if (v !== 'on') return v.split(',').map(s => s.trim()).filter(Boolean)
  const { data } = await db().from('companies').select('id')
  return (data ?? []).map(c => c.id as string)
}
