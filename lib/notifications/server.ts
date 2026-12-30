import 'server-only'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { pushToProfile } from '@/lib/push'
import { hasPermission, type EmployeePermissions } from '@/lib/permissions'
import { localDateTimeParts, zonedTimeToUtc, addMinutesToTime, DEFAULT_CLOCK_WINDOW } from '@/lib/clock-window'
import { DEFAULT_LATE_CUTOFF, isDayOff, normalizeWeeklyDaysOff } from '@/lib/schedule'
import { noticeText, type NoticeKind } from './text'
import { getPayPeriodRange, loadCompanyPeriodSettings, toDateStr } from '@/lib/employee-period'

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

export interface NewNotice {
  company_id: string
  profile_id: string
  kind: NoticeKind
  params: Record<string, unknown>
  url: string
  dedupe_key: string
}

export interface SendStats { created: number; pushed: number; no_device: number; failed: number; emailed: number }
const emptyStats = (): SendStats => ({ created: 0, pushed: 0, no_device: 0, failed: 0, emailed: 0 })
function addStats(a: SendStats, b: SendStats): SendStats {
  return { created: a.created + b.created, pushed: a.pushed + b.pushed, no_device: a.no_device + b.no_device, failed: a.failed + b.failed, emailed: a.emailed + b.emailed }
}

// Supervisor/admin e-mail when their phone could not be reached (exceptions
// only: the "didn't clock in" alert). Off unless ORBIT_CLOCK_EMAIL_FALLBACK=on
// and RESEND_API_KEY is set. At most one e-mail per person per day (the
// alert itself exists once per day).
function emailFallbackOn() {
  return (process.env.ORBIT_CLOCK_EMAIL_FALLBACK ?? '').trim() === 'on' && Boolean(process.env.RESEND_API_KEY)
}
async function emailNotice(to: string, txt: { title: string; body: string }, url: string): Promise<boolean> {
  try {
    const { Resend } = await import('resend')
    const base = process.env.CANONICAL_APP_HOST ? `https://${process.env.CANONICAL_APP_HOST}` : 'https://app.orbitconstructions.com'
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: process.env.PASSWORD_RESET_FROM ?? 'Orbit Constructions <onboarding@resend.dev>',
      to,
      subject: txt.title,
      text: `${txt.body}\n\n${base}${url}`,
    })
    return !error
  } catch {
    return false
  }
}

/** Records what happened to one reminder's phone notification. Best-effort: works before migration 067 too. */
async function recordPush(id: string, attempts: number, res: { status: string; error?: string }, emailed: boolean) {
  try {
    await db().from('notifications').update({
      push_status: res.status,
      push_attempts: attempts,
      push_last_error: res.error ?? null,
      pushed_at: res.status === 'sent' ? new Date().toISOString() : null,
      ...(emailed ? { email_sent_at: new Date().toISOString() } : {}),
    }).eq('id', id)
  } catch { /* column missing before 067 — the reminder itself is saved */ }
}

/** Saves notices (each dedupe_key at most once) and sends a phone notification for the new ones. */
export async function addNotices(rows: NewNotice[]): Promise<SendStats> {
  const stats = emptyStats()
  if (rows.length === 0) return stats
  const { data, error } = await db()
    .from('notifications')
    .upsert(rows, { onConflict: 'dedupe_key', ignoreDuplicates: true })
    .select('id, profile_id, kind, params, url')
  if (error || !data || data.length === 0) return stats
  stats.created = data.length
  const ids = Array.from(new Set(data.map(r => r.profile_id as string)))
  const { data: people } = await db().from('profiles').select('id, language, email').in('id', ids)
  const langOf = new Map((people ?? []).map(p => [p.id as string, asLang(p.language)]))
  const emailOf = new Map((people ?? []).map(p => [p.id as string, (p.email as string | null) ?? '']))
  for (const r of data) {
    const lang = langOf.get(r.profile_id as string) ?? 'en'
    const txt = noticeText(r.kind as string, (r.params ?? {}) as Record<string, unknown>, lang)
    const url = (r.url as string) || '/'
    let res: { status: 'sent' | 'no_device' | 'failed'; error?: string }
    try { res = await pushToProfile(r.profile_id as string, { ...txt, url }) } catch (err) { res = { status: 'failed', error: String(err).slice(0, 300) } }
    if (res.status === 'sent') stats.pushed++
    else if (res.status === 'no_device') stats.no_device++
    else stats.failed++
    let emailed = false
    if (res.status !== 'sent' && r.kind === 'missed_clock_in' && emailFallbackOn()) {
      const to = emailOf.get(r.profile_id as string)
      if (to) emailed = await emailNotice(to, txt, url)
      if (emailed) stats.emailed++
    }
    await recordPush(r.id as string, 1, res, emailed)
  }
  return stats
}

export interface CompanyClockTimes {
  timezone: string
  start: string      // reminder to clock in (start of the clock-in window)
  lateCutoff: string // after this the company is told who didn't clock in
  end: string        // end of the working day (reminder to clock out ~15 min before)
  // Which reminders the company wants (Settings › Clock reminders). Missing
  // columns (before migration 068) count as on.
  on: { clockIn: boolean; clockOut: boolean; missed: boolean; beforeClose: boolean; autoClosed: boolean }
  autoCloseAt: string | null // the hard auto clock-out time, when the company uses it
  // Second reminder, for whoever still hasn't done it (null = none).
  startAgain: string | null
  endAgain: string | null
}

const AGAIN_AFTER_MINUTES = 15       // second reminder: this long after the start / end of the day
const STILL_OPEN_AFTER_MINUTES = 45  // then the supervisors hear who is still clocked in
// The new notices only go out close to their own time (45 minutes), never hours
// late: after that the rules are the same as before they existed.
const NOTICE_WINDOW_MINUTES = 45
const inWindow = (now: string, from: string | null) => from !== null && now >= from && now < addMinutesToTime(from, NOTICE_WINDOW_MINUTES)

export async function companyClockTimes(companyId: string): Promise<CompanyClockTimes> {
  const { data } = await db().from('company_document_settings').select('*').eq('company_id', companyId).maybeSingle()
  const timezone = (data?.timezone as string | undefined) || DEFAULT_CLOCK_WINDOW.timezone
  const start = (data?.clock_in_window_start as string | undefined) || DEFAULT_CLOCK_WINDOW.clock_in_window_start
  // Same rule as the "didn't clock in" alert the admin already sees.
  const lateCutoff = data?.enforce_clock_window && typeof data.clock_in_window_end === 'string' ? data.clock_in_window_end : DEFAULT_LATE_CUTOFF
  const end = (data?.normal_clock_out_time as string | undefined) || (data?.clock_out_deadline as string | undefined) || DEFAULT_CLOCK_WINDOW.clock_out_deadline
  const on = {
    clockIn: data?.reminder_clock_in !== false,
    clockOut: data?.reminder_clock_out !== false,
    missed: data?.reminder_missed !== false,
    beforeClose: data?.reminder_before_close !== false,
    autoClosed: data?.reminder_auto_closed !== false,
  }
  const autoCloseAt = data?.enforce_clock_window ? ((data?.clock_out_deadline as string | undefined) || DEFAULT_CLOCK_WINDOW.clock_out_deadline) : null
  // No second clock-in reminder once the company's own window is closed (the
  // button no longer works), and none for clock-out once entries close alone.
  const inAgain = addMinutesToTime(start, AGAIN_AFTER_MINUTES)
  const startAgain = inAgain > start && inAgain < end && (!data?.enforce_clock_window || inAgain < lateCutoff) ? inAgain : null
  const outAgain = addMinutesToTime(end, AGAIN_AFTER_MINUTES)
  const endAgain = outAgain > end && (!autoCloseAt || outAgain < autoCloseAt) ? outAgain : null
  return { timezone, start, lateCutoff, end, on, autoCloseAt, startAgain, endAgain }
}

/**
 * Creates today's reminders for one company, as of now. Safe to run any
 * number of times: each reminder exists at most once per person per day.
 */
export async function runClockReminders(companyId: string, nowDate: Date = new Date()): Promise<SendStats> {
  if (!remindersEnabledFor(companyId)) return emptyStats()
  const times = await companyClockTimes(companyId)
  const { date: today, time: now } = localDateTimeParts(nowDate, times.timezone)
  if (now < times.start) return emptyStats()

  const { data: emps } = await db()
    .from('profiles')
    .select('id, full_name, weekly_days_off, permissions')
    .eq('company_id', companyId)
    .eq('role', 'employee')
    .eq('status', 'active')
    .order('full_name')
  const employees = (emps ?? []).map(p => ({
    id: p.id as string, name: p.full_name as string, off: normalizeWeeklyDaysOff(p.weekly_days_off),
    supervisor: hasPermission(p.permissions as EmployeePermissions | null, 'supervisor'),
    // Off = only a supervisor records their time: they have no clock button,
    // so they get no reminder (the supervisors still see them as missing).
    selfClock: (p.permissions as EmployeePermissions | null)?.self_clockin !== false,
  }))
  if (employees.length === 0) return emptyStats()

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
  // 1) Clock in: at the start of the day, and once more 15 minutes later for
  //    whoever still hasn't. One or the other, never both in the same run.
  if (times.on.clockIn && now >= times.start && now < times.end) {
    const again = inWindow(now, times.startAgain)
    for (const e of working) {
      if (clockedInToday.has(e.id) || !e.selfClock) continue
      rows.push({ company_id: companyId, profile_id: e.id, kind: 'clock_in_reminder', params: { time: times.start, ...(again ? { again } : {}) }, url: '/home?clock=in', dedupe_key: `${again ? 'cin2' : 'cin'}:${e.id}:${today}` })
    }
  }
  // 2) Clock out: 15 minutes before the end of the day for whoever is still
  //    clocked in, and once more 15 minutes after it.
  const noButton = new Set(employees.filter(e => !e.selfClock).map(e => e.id))
  if (times.on.clockOut && now >= addMinutesToTime(times.end, -15)) {
    const again = inWindow(now, times.endAgain)
    for (const id of Array.from(stillOpen)) {
      if (noButton.has(id)) continue
      rows.push({ company_id: companyId, profile_id: id, kind: 'clock_out_reminder', params: { time: times.end, ...(again ? { again } : {}) }, url: '/home?clock=out', dedupe_key: `${again ? 'cout2' : 'cout'}:${id}:${today}` })
    }
  }
  // 2b) Still clocked in 45 minutes after the end of the day: admins and
  //     supervisors hear it once. Left out: whoever answered "still working"
  //     today, and companies with automatic clock-out (they get notice 5).
  if (times.on.clockOut && stillOpen.size > 0 && !times.autoCloseAt && inWindow(now, addMinutesToTime(times.end, STILL_OPEN_AFTER_MINUTES))) {
    const { data: confirmed } = await db().from('overtime_confirmations').select('employee_id').eq('company_id', companyId).gte('confirmed_at', dayStart)
    const saidYes = new Set((confirmed ?? []).map(c => c.employee_id as string))
    const open = employees.filter(e => stillOpen.has(e.id) && !saidYes.has(e.id))
    if (open.length > 0) {
      const { data: admins } = await db().from('profiles').select('id').eq('company_id', companyId).eq('role', 'admin')
      const recipients = [
        ...(admins ?? []).map(a => ({ id: a.id as string, url: '/admin/team-clock' })),
        ...employees.filter(e => e.supervisor).map(e => ({ id: e.id, url: '/team' })),
      ]
      for (const a of recipients) {
        rows.push({
          company_id: companyId, profile_id: a.id, kind: 'still_clocked_in',
          params: { count: open.length, names: open.map(o => o.name), time: times.end },
          url: a.url, dedupe_key: `open:${a.id}:${today}`,
        })
      }
    }
  }
  // 3) The company: once a day, who hadn't clocked in by the cutoff.
  if (times.on.missed && now >= times.lateCutoff && now < times.end) {
    const missing = working.filter(e => !clockedInToday.has(e.id))
    if (missing.length > 0) {
      // Admins + crew supervisors (employees with the Supervisor permission).
      const { data: admins } = await db().from('profiles').select('id').eq('company_id', companyId).eq('role', 'admin')
      const recipients = [
        ...(admins ?? []).map(a => ({ id: a.id as string, url: '/admin/team-clock' })),
        ...employees.filter(e => e.supervisor).map(e => ({ id: e.id, url: '/team' })),
      ]
      for (const a of recipients) {
        rows.push({
          company_id: companyId, profile_id: a.id, kind: 'missed_clock_in',
          params: { count: missing.length, names: missing.map(m => m.name), time: times.lateCutoff },
          url: a.url, dedupe_key: `miss:${a.id}:${today}`,
        })
      }
    }
  }
  // 4) The company again, 30 minutes before the day closes: who still hasn't
  //    clocked in today (to check with the crew: forgot, or a day off that
  //    wasn't entered). Skipped when the first alert's time is already that late.
  const closeAlertAt = addMinutesToTime(times.end, -30)
  if (times.on.beforeClose && closeAlertAt > times.lateCutoff && now >= closeAlertAt && now < times.end) {
    const missing = working.filter(e => !clockedInToday.has(e.id))
    if (missing.length > 0) {
      const { data: admins } = await db().from('profiles').select('id').eq('company_id', companyId).eq('role', 'admin')
      const recipients = [
        ...(admins ?? []).map(a => ({ id: a.id as string, url: '/admin/team-clock' })),
        ...employees.filter(e => e.supervisor).map(e => ({ id: e.id, url: '/team' })),
      ]
      for (const a of recipients) {
        rows.push({
          company_id: companyId, profile_id: a.id, kind: 'missed_before_close',
          params: { count: missing.length, names: missing.map(m => m.name), time: times.end },
          url: a.url, dedupe_key: `missb:${a.id}:${today}`,
        })
      }
    }
  }
  // 5) After the automatic clock-out: tell admins + supervisors once a day how
  //    many entries the system closed by itself. Read-only: it only counts
  //    today's entries that end exactly at the auto clock-out time, and waits
  //    until nobody is left open past it (the closing itself is done, as
  //    always, by lib/auto-clockout).
  if (times.on.autoClosed && times.autoCloseAt && now >= times.autoCloseAt && now < addMinutesToTime(times.autoCloseAt, 240)) {
    const closeIso = zonedTimeToUtc(today, times.autoCloseAt, times.timezone).getTime()
    const closedByTheSystem = (entries ?? []).filter(e => e.clock_out && new Date(e.clock_out as string).getTime() === closeIso).length
    if (closedByTheSystem > 0 && stillOpen.size === 0) {
      const { data: admins } = await db().from('profiles').select('id').eq('company_id', companyId).eq('role', 'admin')
      const recipients = [
        ...(admins ?? []).map(a => ({ id: a.id as string, url: '/admin/team-clock' })),
        ...employees.filter(e => e.supervisor).map(e => ({ id: e.id, url: '/team' })),
      ]
      for (const a of recipients) {
        rows.push({
          company_id: companyId, profile_id: a.id, kind: 'auto_closed',
          params: { count: closedByTheSystem, time: times.autoCloseAt },
          url: a.url, dedupe_key: `auto:${a.id}:${today}`,
        })
      }
    }
  }
  return addNotices(rows)
}

/**
 * Pay notices for the crew (Settings › Clock reminders, on by default):
 *  - pay_ready:   the pay period waiting for approval has ended and the person
 *                 worked in it but hasn't approved → a notice that day, then a
 *                 daily reminder, 4 days at most (from 09:00 company time).
 *  - pay_changed: someone else changed a day, an amount or a reimbursement of
 *                 theirs inside that period (pay_change_events, migration 069)
 *                 → "check it" / "approve again" if they had approved.
 * Read-only on pay: it never changes amounts, approvals or periods.
 */
export async function runPayNotices(companyId: string, nowDate: Date = new Date()): Promise<SendStats> {
  if (!remindersEnabledFor(companyId)) return emptyStats()
  const { data: cfg } = await db().from('company_document_settings').select('*').eq('company_id', companyId).maybeSingle()
  const readyOn = cfg?.notify_pay_ready !== false
  const changedOn = cfg?.notify_pay_changed !== false
  const tz = (cfg?.timezone as string | undefined) || DEFAULT_CLOCK_WINDOW.timezone
  const { date: today, time: now } = localDateTimeParts(nowDate, tz)
  const [y, m, d] = today.split('-').map(Number)
  const settings = await loadCompanyPeriodSettings(db(), companyId)
  const period = getPayPeriodRange(settings, new Date(y, m - 1, d, 12))
  const pStart = toDateStr(period.start)
  const pEnd = toDateStr(period.end)
  const ended = pEnd < today
  const rows: NewNotice[] = []

  const { data: approvals } = await db().from('pay_approvals').select('employee_id')
    .eq('company_id', companyId).eq('period_start', pStart).eq('period_end', pEnd)
  const approved = new Set((approvals ?? []).map(a => a.employee_id as string))

  // 1) Ready for approval + daily reminder (4 days at most).
  const daysSinceEnd = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(period.end.getFullYear(), period.end.getMonth(), period.end.getDate())) / 86_400_000)
  if (readyOn && ended && daysSinceEnd >= 1 && daysSinceEnd <= 4 && now >= '09:00') {
    const fromIso = zonedTimeToUtc(pStart, '00:00', tz).toISOString()
    const toIso = zonedTimeToUtc(pEnd, '23:59', tz).toISOString()
    const [{ data: emps }, { data: te }, { data: mc }] = await Promise.all([
      db().from('profiles').select('id').eq('company_id', companyId).eq('role', 'employee').eq('status', 'active'),
      db().from('time_entries').select('employee_id').eq('company_id', companyId).gte('clock_in', fromIso).lte('clock_in', toIso),
      db().from('manual_compensations').select('person_id').eq('company_id', companyId).eq('person_type', 'employee').gte('compensation_date', pStart).lte('compensation_date', pEnd),
    ])
    const active = new Set((emps ?? []).map(e => e.id as string))
    const worked = new Set<string>([
      ...(te ?? []).map(t => t.employee_id as string | null).filter(Boolean) as string[],
      ...(mc ?? []).map(c => c.person_id as string),
    ])
    for (const id of Array.from(worked)) {
      if (!active.has(id) || approved.has(id)) continue
      rows.push({
        company_id: companyId, profile_id: id, kind: 'pay_ready',
        params: { start: pStart, end: pEnd, reminder: daysSinceEnd > 1 },
        url: '/pagamento', dedupe_key: `payr:${id}:${pStart}:${pEnd}:${daysSinceEnd}`,
      })
    }
  }

  // 2) Pay changed by someone else (one notice per person per hour at most).
  try {
    const { data: events } = await db().from('pay_change_events').select('id, employee_id, day')
      .eq('company_id', companyId).is('processed_at', null).order('id').limit(500)
    if (events && events.length) {
      const hour = `${today}T${now.slice(0, 2)}`
      const seen = new Set<string>()
      for (const ev of events) {
        const emp = ev.employee_id as string
        const day = String(ev.day).slice(0, 10)
        if (!changedOn || !ended || day < pStart || day > pEnd || seen.has(emp)) continue
        seen.add(emp)
        rows.push({
          company_id: companyId, profile_id: emp, kind: 'pay_changed',
          params: { start: pStart, end: pEnd, approved: approved.has(emp) },
          url: '/pagamento', dedupe_key: `payc:${emp}:${pStart}:${hour}`,
        })
      }
      await db().from('pay_change_events').update({ processed_at: new Date().toISOString() }).in('id', events.map(e => e.id as number))
    }
  } catch { /* table missing before migration 069 */ }

  return addNotices(rows)
}

// A sweep at most every 2 minutes per company, per server instance, when
// someone opens the bell — so reminders appear even if no scheduler ran.
const lastSweep = new Map<string, number>()
export async function sweepIfDue(companyId: string) {
  const last = lastSweep.get(companyId) ?? 0
  if (Date.now() - last < 120_000) return
  lastSweep.set(companyId, Date.now())
  try { await runClockReminders(companyId) } catch { /* never blocks the bell */ }
  try { await runPayNotices(companyId) } catch { /* never blocks the bell */ }
}

/** Every company that has reminders on (for the scheduled sweep). */
export async function companiesWithReminders(): Promise<string[]> {
  const v = (process.env.ORBIT_CLOCK_REMINDERS ?? '').trim()
  if (!v || v === 'off') return []
  if (v !== 'on') return v.split(',').map(s => s.trim()).filter(Boolean)
  const { data } = await db().from('companies').select('id')
  return (data ?? []).map(c => c.id as string)
}

const LOCK = 'clock-reminders'

/**
 * The scheduler run (Supabase pg_cron → /api/cron/clock-reminders every 5
 * minutes). One run at a time (lock), every company in its own time zone,
 * failed phone sends retried (max 3 tries, same day only), and one audit row
 * in notification_runs per run. Running it twice in a row never repeats a
 * reminder (dedupe_key).
 */
export async function runScheduledReminders(nowDate: Date = new Date()): Promise<SendStats & { companies: number; retried: number; skipped: boolean; errors: string[] }> {
  const errors: string[] = []
  let total = emptyStats()
  let retried = 0
  let locked = true
  try {
    const { data, error } = await db().rpc('orbit_try_lock', { lock_name: LOCK, seconds: 240 })
    if (!error) locked = data === true // before migration 067 the lock doesn't exist: run anyway
  } catch { /* run anyway */ }
  const started = new Date().toISOString()
  if (!locked) {
    try { await db().from('notification_runs').insert({ source: 'cron', started_at: started, finished_at: new Date().toISOString(), skipped: true }) } catch { /* ignore */ }
    return { ...total, companies: 0, retried: 0, skipped: true, errors }
  }
  const ids = await companiesWithReminders()
  try {
    for (const id of ids) {
      try { total = addStats(total, await runClockReminders(id, nowDate)) } catch (err) { errors.push(`${id}: ${String(err).slice(0, 200)}`) }
      try { total = addStats(total, await runPayNotices(id, nowDate)) } catch (err) { errors.push(`pay ${id}: ${String(err).slice(0, 200)}`) }
    }
    // Retry phone sends that failed (not "no device"): up to 3 tries, last 3 hours.
    try {
      const since = new Date(nowDate.getTime() - 3 * 3600_000).toISOString()
      const { data: failed } = await db().from('notifications')
        .select('id, profile_id, kind, params, url, push_attempts')
        .eq('push_status', 'failed').lt('push_attempts', 3).gte('created_at', since)
        .lt('created_at', started) // only earlier runs' failures: never retry in the same run
        .limit(200)
      if (failed && failed.length) {
        const { data: people } = await db().from('profiles').select('id, language').in('id', Array.from(new Set(failed.map(f => f.profile_id as string))))
        const langOf = new Map((people ?? []).map(p => [p.id as string, asLang(p.language)]))
        for (const f of failed) {
          const txt = noticeText(f.kind as string, (f.params ?? {}) as Record<string, unknown>, langOf.get(f.profile_id as string) ?? 'en')
          let res: { status: 'sent' | 'no_device' | 'failed'; error?: string }
          try { res = await pushToProfile(f.profile_id as string, { ...txt, url: (f.url as string) || '/' }) } catch (err) { res = { status: 'failed', error: String(err).slice(0, 300) } }
          retried++
          if (res.status === 'sent') total.pushed++
          await recordPush(f.id as string, Number(f.push_attempts ?? 1) + 1, res, false)
        }
      }
    } catch { /* columns missing before 067 */ }
  } finally {
    try {
      await db().from('notification_runs').insert({
        source: 'cron', started_at: started, finished_at: new Date().toISOString(), companies: ids.length,
        created: total.created, pushed: total.pushed, no_device: total.no_device, failed: total.failed,
        retried, emailed: total.emailed, errors,
      })
    } catch { /* table missing before 067 */ }
    try { await db().rpc('orbit_unlock', { lock_name: LOCK }) } catch { /* expires by itself */ }
  }
  return { ...total, companies: ids.length, retried, skipped: false, errors }
}
