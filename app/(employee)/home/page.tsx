import type { ReactNode } from 'react'
import { getCurrentUser } from '@/lib/auth/session'
import { redirect } from 'next/navigation'
import { Card } from '@/components/ui/Card'
import { Avatar } from '@/components/ui/Avatar'
import { LogoutForm } from '@/components/LogoutForm'
import { ClockButtons } from './ClockButtons'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { Greeting } from '@/components/Greeting'
import { Bell } from '@/components/notifications/Bell'
import { ClockFocus } from '@/components/notifications/ClockFocus'
import { ReminderPermissionCard } from '@/components/notifications/NativeReminders'
import { PushInviteCard } from '@/components/notifications/PushInviteCard'
import { PendingDocsCard } from '@/components/documents/MyDocuments'
import { documentsEnabledFor, pendingDocumentsCount } from '@/lib/documents/server'
import { remindersEnabledFor } from '@/lib/notifications/server'
import { t } from '@/lib/i18n/translate'
import { hasPermission, type EmployeePermissions } from '@/lib/permissions'
import {
  DEFAULT_CLOCK_WINDOW,
  OVERTIME_PROMPT_GRACE_MINUTES,
  addMinutesToTime,
  localDateTimeParts,
  type ClockWindowSettings,
  type JobSite,
} from '@/lib/clock-window'
import { ThemeToggle } from '@/components/ThemeToggle'
import { calcEntryPay, findDailyPayCaps, isDailyPayMode } from '@/lib/payroll-calc'
import { getPayPeriodRange, isAwaitingPayment, loadCompanyPeriodSettings } from '@/lib/employee-period'
import { closeStaleEntriesForCompany } from '@/lib/auto-clockout'

const supabaseReady =
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  !process.env.NEXT_PUBLIC_SUPABASE_URL.startsWith('your_')


export default async function EmployeeHomePage() {
  const user = getCurrentUser()
  if (!user) redirect('/login')
  if (user.status === 'pending') redirect('/pending')

  const locale = user.language
  const today = new Date()
  // Bell + clock reminders only where turned on (ORBIT_CLOCK_REMINDERS).
  const bellOn = remindersEnabledFor(user.company_id)

  let profileId: string | null = null
  let openEntryId: string | null = null
  let clockInTime: string | null = null
  // Only a true admin account bypasses clock-in rules (window, geofence).
  // The "supervisor" permission alone (kanban access, photo uploads) must
  // NOT exempt someone from the same clock-in restrictions as any employee.
  let bypassClockRules = false
  let canSelfClock = true
  // Each quick-action tile is gated by its OWN specific permission — not by
  // "supervisor" alone, which only grants kanban/photo access and must not
  // also unlock Team Clock, Mileage or Expenses for someone who wasn't
  // granted those individually.
  let canCheckinTeam = false
  let canTrackMileage = false
  let canUploadReceipts = false
  let needsOvertimeCheck = false
  let clockWindow: ClockWindowSettings = DEFAULT_CLOCK_WINDOW
  let geofenceEnabled = false
  let jobSites: JobSite[] = []
  let periodDays = 0
  let fullDaysCount = 0
  let halfDaysCount = 0
  let periodHours = 0
  let periodEarnings = 0
  let isDailyMode = false
  let dailyRate = 0
  let hourlyRate = 0
  let periodStartDate: Date | null = null
  let periodEndDate: Date | null = null
  let awaitingPayment = false

  if (supabaseReady) {
    try {
      const supabase = createClient()

      let { data: profile } = await supabase
        .from('profiles')
        .select('id, hourly_rate, daily_rate, permissions')
        .eq('email', user.email)
        .maybeSingle()

      if (!profile) {
        const { data: newProfile } = await supabase
          .from('profiles')
          .insert({
            company_id: user.company_id,
            role: user.role,
            full_name: user.full_name,
            email: user.email,
            status: 'active',
          })
          .select('id, hourly_rate, daily_rate, permissions')
          .single()
        profile = newProfile
      }

      if (profile) {
        profileId = profile.id
        bypassClockRules = user.role === 'admin'
        const perms = profile.permissions as EmployeePermissions | null
        canCheckinTeam = user.role === 'admin' || hasPermission(perms, 'checkin_team')
        canTrackMileage = user.role === 'admin' || hasPermission(perms, 'track_mileage') || hasPermission(perms, 'manual_mileage')
        canUploadReceipts = user.role === 'admin' || hasPermission(perms, 'upload_receipts')
        canSelfClock = user.role === 'admin' || perms?.self_clockin !== false

        const [{ data: openEntry }, { data: docSettings }, { data: jobSitesData }] = await Promise.all([
          supabase
            .from('time_entries')
            .select('id, clock_in')
            .eq('employee_id', profile.id)
            .is('clock_out', null)
            .order('clock_in', { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('company_document_settings')
            .select('timezone, enforce_clock_window, clock_in_window_start, clock_in_window_end, clock_out_deadline, normal_clock_out_time, home_period_type, geofence_enabled')
            .eq('company_id', user.company_id)
            .maybeSingle(),
          supabase
            .from('job_sites')
            .select('id, name, latitude, longitude, radius_meters')
            .eq('company_id', user.company_id)
            .eq('active', true),
        ])

        if (docSettings) {
          clockWindow = {
            timezone: docSettings.timezone ?? DEFAULT_CLOCK_WINDOW.timezone,
            enforce_clock_window: docSettings.enforce_clock_window ?? false,
            clock_in_window_start: docSettings.clock_in_window_start ?? DEFAULT_CLOCK_WINDOW.clock_in_window_start,
            clock_in_window_end: docSettings.clock_in_window_end ?? DEFAULT_CLOCK_WINDOW.clock_in_window_end,
            clock_out_deadline: docSettings.clock_out_deadline ?? DEFAULT_CLOCK_WINDOW.clock_out_deadline,
            normal_clock_out_time: docSettings.normal_clock_out_time ?? docSettings.clock_out_deadline ?? DEFAULT_CLOCK_WINDOW.normal_clock_out_time,
          }
          geofenceEnabled = docSettings.geofence_enabled ?? false
        }
        if (jobSitesData) {
          jobSites = jobSitesData
        }

        let currentOpenEntry = openEntry

        // Sweep the whole company's stale clock-ins on every Home load,
        // instead of relying only on the scheduled cron — a GitHub Actions
        // free-tier schedule does not reliably fire hourly (observed gaps of
        // 3-8+ hours), so the first person in the company to open the app
        // after the deadline now closes everyone out, no scheduler needed.
        if (clockWindow.enforce_clock_window) {
          await closeStaleEntriesForCompany(supabase, user.company_id as string, clockWindow.timezone, clockWindow.clock_out_deadline)
          if (openEntry) {
            const { data: refreshed } = await supabase
              .from('time_entries')
              .select('id, clock_in')
              .eq('id', openEntry.id)
              .is('clock_out', null)
              .maybeSingle()
            currentOpenEntry = refreshed
          }
        }

        if (currentOpenEntry) {
          openEntryId = currentOpenEntry.id
          clockInTime = currentOpenEntry.clock_in
        }

        // Past normal end of day (+ a grace window that's still a normal
        // day, same tolerance as the pay rule), ask whoever's still clocked
        // in whether they're really still working — instead of silently
        // assuming either way. Asked on every app open in this window (not
        // throttled): each "yes" logs its own timestamped, location-checked
        // confirmation, building a running proof trail for as long as they
        // keep working.
        if (currentOpenEntry && clockWindow.enforce_clock_window) {
          const { time: nowLocal } = localDateTimeParts(new Date(), clockWindow.timezone)
          const promptsFrom = addMinutesToTime(clockWindow.normal_clock_out_time, OVERTIME_PROMPT_GRACE_MINUTES)
          needsOvertimeCheck = nowLocal >= promptsFrom && nowLocal < clockWindow.clock_out_deadline
        }

        // Same company pay period Admin Payroll uses (type + optional start date).
        const periodSettings = await loadCompanyPeriodSettings(supabase, user.company_id)
        // The period being paid: an ended, not-yet-finalized cycle comes
        // first, so Home shows what the employee is about to receive.
        const { start: periodStart, end: periodEnd } = getPayPeriodRange(periodSettings, today)
        periodStartDate = periodStart
        periodEndDate = periodEnd
        awaitingPayment = isAwaitingPayment({ end: periodEnd }, today)

        const periodStartISO = periodStart.toISOString().slice(0, 10)
        const periodEndISO = periodEnd.toISOString().slice(0, 10)

        const [{ data: periodEntries }, { data: manualComps }, { data: reimbExpenses }] = await Promise.all([
          supabase
            .from('time_entries')
            .select('clock_in, clock_out, is_full_day')
            .eq('employee_id', profile.id)
            .gte('clock_in', periodStart.toISOString())
            .lte('clock_in', periodEnd.toISOString())
            .or('approval_status.is.null,approval_status.neq.rejected') // "Don't pay" entries are left out of pay
            .not('clock_out', 'is', null),
          supabase
            .from('manual_compensations')
            .select('amount')
            .eq('person_type', 'employee')
            .eq('person_id', profile.id)
            .gte('compensation_date', periodStartISO)
            .lte('compensation_date', periodEndISO),
          supabase
            .from('expenses')
            .select('amount')
            .eq('company_id', user.company_id)
            .eq('expense_type', 'reimbursement')
            .eq('approval_status', 'approved')
            .eq('submitted_by_profile_id', profile.id)
            .is('payroll_period_id', null)
            .gte('expense_date', periodStartISO)
            .lte('expense_date', periodEndISO),
        ])

        const closed = periodEntries ?? []
        isDailyMode = isDailyPayMode({ daily_rate: profile.daily_rate, hourly_rate: profile.hourly_rate })
        dailyRate = Number(profile.daily_rate) || 0
        hourlyRate = Number(profile.hourly_rate) || 0

        // Same calcEntryPay() Days and Pay use, so Home can't show a
        // different "days worked" or earnings figure for the same period.
        const entryCalcs = closed.map(e => ({
          date: e.clock_in.slice(0, 10),
          calc: calcEntryPay({
            clock_in: e.clock_in,
            clock_out: e.clock_out,
            hours_worked: null, // not a column in production; derived from clock_in/clock_out
            is_full_day: e.is_full_day,
            daily_rate: profile.daily_rate,
            hourly_rate: profile.hourly_rate,
          }),
        }))
        // A daily-rate employee clocking in/out more than once in a day still
        // only counts as one diária — same rule Payroll uses.
        const capInputs = entryCalcs.map(ec => ({ ec, personKey: profile.id, date: ec.date, payMode: ec.calc.payMode, totalPay: ec.calc.totalPay, overtimePay: ec.calc.overtimePay }))
        const dailyCaps = findDailyPayCaps(capInputs)
        for (const c of capInputs) {
          if (dailyCaps.has(c)) continue
          const { calc } = c.ec
          if (calc.fullDay) fullDaysCount += 1
          else if (isDailyMode) halfDaysCount += 1
          periodDays += calc.fullDay ? 1 : 0.5
          periodHours += calc.hoursWorked ?? 0
          periodEarnings += calc.totalPay
        }

        // Add manual compensations (production pay, bonuses, corrections)
        for (const mc of manualComps ?? []) {
          periodEarnings += Number(mc.amount)
        }

        // Add approved expense reimbursements
        for (const r of reimbExpenses ?? []) {
          periodEarnings += Number(r.amount)
        }
      }
    } catch {
      // silent fallback
    }
  }

  // Plain "Days Worked"/"Hours Worked"/"Est. Earnings" — the adjacent Pay
  // Period card already shows which period, so these don't need to repeat
  // "This Week"/"This Month" themselves.
  const daysLabel = t(locale, isDailyMode ? 'employee.home.daysWorkedLabel' : 'employee.home.hoursWorkedLabel')
  const earningsLabel = t(locale, 'employee.home.estEarnings')
  const periodStatValue = isDailyMode ? periodDays : periodHours

  const dateFmtLocale = locale === 'pt' ? 'pt-BR' : locale === 'es' ? 'es-ES' : 'en-US'
  const payPeriodLabel = periodStartDate && periodEndDate
    ? `${periodStartDate.toLocaleDateString(dateFmtLocale, { month: 'short', day: 'numeric' })} – ${periodEndDate.toLocaleDateString(dateFmtLocale, { month: 'short', day: 'numeric' })}`
    : null

  const daysBreakdown = isDailyMode && (fullDaysCount > 0 || halfDaysCount > 0)
    ? [
        fullDaysCount > 0 ? t(locale, fullDaysCount === 1 ? 'employee.home.fullDaySingular' : 'employee.home.fullDayPlural').replace('{n}', String(fullDaysCount)) : null,
        halfDaysCount > 0 ? t(locale, halfDaysCount === 1 ? 'employee.home.halfDaySingular' : 'employee.home.halfDayPlural').replace('{n}', String(halfDaysCount)) : null,
      ].filter(Boolean).join(' • ')
    : null

  const rateCaption = isDailyMode
    ? t(locale, 'employee.home.dailyRateCaption').replace('{rate}', dailyRate.toFixed(0)).replace('{half}', (dailyRate / 2).toFixed(0))
    : t(locale, 'employee.home.hourlyRateCaption').replace('{rate}', hourlyRate.toFixed(0))

  // Quick actions config — same card design as admin QuickActionsWidget.
  // Each tile is gated by its own specific permission, never by
  // "supervisor" alone (that grants kanban/photo access only).
  type QA = { href: string; label: string; iconBg: string; iconColor: string; icon: ReactNode }
  const payAction: QA = {
    href: '/pagamento',
    label: t(locale, 'employee.home.actionPay'),
    iconBg: 'bg-green/10',
    iconColor: 'text-green',
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-13a1 1 0 10-2 0v.092a4.535 4.535 0 00-1.676.662C6.602 6.234 6 7.009 6 8c0 .99.602 1.765 1.324 2.246.48.32 1.054.545 1.676.662v1.941c-.391-.127-.68-.317-.843-.504a1 1 0 10-1.51 1.31c.562.649 1.413 1.076 2.353 1.253V15a1 1 0 102 0v-.092a4.535 4.535 0 001.676-.662C13.398 13.766 14 12.991 14 12c0-.99-.602-1.765-1.324-2.246A4.535 4.535 0 0011 9.092V7.151c.391.127.68.317.843.504a1 1 0 101.511-1.31c-.563-.649-1.413-1.076-2.354-1.253V5z" clipRule="evenodd" />
      </svg>
    ),
  }
  const timeAction: QA = {
    href: '/ponto',
    label: t(locale, 'employee.home.actionTime'),
    iconBg: 'bg-blue/10',
    iconColor: 'text-blue',
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd" />
      </svg>
    ),
  }
  const teamClockAction: QA = {
    href: '/team/checkin',
    label: t(locale, 'employee.home.actionTeamClock'),
    iconBg: 'bg-blue/10',
    iconColor: 'text-blue',
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
        <path d="M9 6a3 3 0 11-6 0 3 3 0 016 0zM17 6a3 3 0 11-6 0 3 3 0 016 0zM12.93 17c.046-.327.07-.66.07-1a6.97 6.97 0 00-1.5-4.33A5 5 0 0119 16v1h-6.07zM6 11a5 5 0 015 5v1H1v-1a5 5 0 015-5z" />
      </svg>
    ),
  }
  const mileageAction: QA = {
    href: '/mileage',
    label: t(locale, 'employee.home.actionMileage'),
    iconBg: 'bg-blue/10',
    iconColor: 'text-blue',
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
        <path d="M8 16.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zM15 16.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" />
        <path d="M3 4a1 1 0 00-1 1v10a1 1 0 001 1h1.05a2.5 2.5 0 014.9 0H10a1 1 0 001-1v-1h3.05a2.5 2.5 0 014.9 0H19a1 1 0 001-1v-5a1 1 0 00-.293-.707l-2-2A1 1 0 0017 6h-3V5a1 1 0 00-1-1H3zm11 4h2.586L18 9.414V10h-4V8z" />
      </svg>
    ),
  }
  const expensesAction: QA = {
    href: '/expenses',
    label: t(locale, 'employee.home.actionExpenses'),
    iconBg: 'bg-amber/10',
    iconColor: 'text-amber',
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
        <path fillRule="evenodd" d="M4 4a2 2 0 00-2 2v4a2 2 0 002 2V6h10a2 2 0 00-2-2H4zm2 6a2 2 0 012-2h8a2 2 0 012 2v4a2 2 0 01-2 2H8a2 2 0 01-2-2v-4zm6 4a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
      </svg>
    ),
  }

  // Days off: see fixed/upcoming days off and ask for one (see /folgas).
  const daysOffAction: QA = {
    href: '/folgas',
    label: t(locale, 'schedule.employee.homeAction'),
    iconBg: 'bg-amber/10',
    iconColor: 'text-amber',
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
        <path fillRule="evenodd" d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z" clipRule="evenodd" />
      </svg>
    ),
  }
  // Documents to sign / notices (only where turned on: ORBIT_DOCUMENTS).
  const docsOn = documentsEnabledFor(user.company_id)
  const pendingDocs = docsOn ? await pendingDocumentsCount(user.id, user.company_id) : 0
  const docsAction: QA = {
    href: '/documentos',
    label: locale === 'en' ? 'Documents' : 'Documentos',
    iconBg: 'bg-brand/10',
    iconColor: 'text-brand',
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
        <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4zm2 6a1 1 0 011-1h6a1 1 0 110 2H7a1 1 0 01-1-1zm1 3a1 1 0 100 2h4a1 1 0 100-2H7z" clipRule="evenodd" />
      </svg>
    ),
  }
  const quickActions = [
    payAction,
    timeAction,
    ...(canCheckinTeam ? [teamClockAction] : []),
    ...(canTrackMileage ? [mileageAction] : []),
    ...(canUploadReceipts ? [expensesAction] : []),
    daysOffAction,
    ...(docsOn ? [docsAction] : []),
  ]

  return (
    <div className="max-w-lg mx-auto px-4 py-6 md:py-8">

      {/* Greeting */}
      <div className="flex items-center gap-4 mb-8">
        <Link href="/profile" aria-label={locale === 'pt' ? 'Perfil e configurações' : locale === 'es' ? 'Perfil y configuración' : 'Profile & Settings'}>
          <Avatar name={user.full_name} size="xl" />
        </Link>
        <Greeting name={user.full_name} variant="hero" />
        <div className="flex items-center gap-1">
          {bellOn && <Bell />}
          <ThemeToggle layout="icon" />
          <LogoutForm>
            <button
              type="submit"
              className="p-2 rounded-button text-secondary hover:text-danger hover:bg-danger/10 transition-colors"
              aria-label={locale === 'pt' ? 'Sair' : locale === 'es' ? 'Cerrar sesión' : 'Sign Out'}
            >
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                <path fillRule="evenodd" d="M3 3a1 1 0 00-1 1v12a1 1 0 102 0V4a1 1 0 00-1-1zm10.293 9.293a1 1 0 001.414 1.414l3-3a1 1 0 000-1.414l-3-3a1 1 0 10-1.414 1.414L14.586 9H7a1 1 0 100 2h7.586l-1.293 1.293z" clipRule="evenodd" />
              </svg>
            </button>
          </LogoutForm>
        </div>
      </div>

      {/* Something to sign: shown only when waiting (Documents) */}
      {docsOn && <PendingDocsCard count={pendingDocs} lang={locale === 'pt' || locale === 'es' ? locale : 'en'} />}

      {/* Phone app only: explains the clock reminders before the system permission pop-up */}
      {bellOn && <ReminderPermissionCard lang={locale === 'pt' || locale === 'es' ? locale : 'en'} />}
      {/* Browser or Home Screen icon only: offers to turn the notices on for this device */}
      {bellOn && <PushInviteCard lang={locale === 'pt' || locale === 'es' ? locale : 'en'} />}

      {/* Clock In/Out — a reminder opens /home?clock=in|out, which glows here */}
      <ClockFocus>
      <Card>
        {profileId ? (
          <ClockButtons
            employeeId={profileId}
            companyId={user.company_id as string}
            openEntryId={openEntryId}
            clockInTime={clockInTime}
            bypassClockRules={bypassClockRules}
            clockWindow={clockWindow}
            canSelfClock={canSelfClock}
            geofenceEnabled={geofenceEnabled}
            jobSites={jobSites}
            needsOvertimeCheck={needsOvertimeCheck}
          />
        ) : (
          <div className="flex flex-col items-center gap-4 py-2">
            <p className="text-sm text-secondary">
              {supabaseReady ? t(locale, 'employee.home.settingUpProfile') : t(locale, 'employee.home.supabaseNotConnected')}
            </p>
            <button
              disabled
              className="inline-flex items-center justify-center gap-2 font-medium rounded-button bg-brand text-white h-12 px-6 text-base w-full disabled:opacity-40"
            >
              {t(locale, 'employee.home.clockIn')}
            </button>
          </div>
        )}
      </Card>
      </ClockFocus>

      {/* Period Stats */}
      <div className="grid grid-cols-3 gap-2.5 mb-5">
        <Card padding="sm">
          <p className="text-[10px] text-secondary uppercase tracking-wide mb-1">{t(locale, 'employee.home.payPeriod')}</p>
          <p className="text-base font-bold text-primary leading-snug">
            {payPeriodLabel ?? '—'}
          </p>
          <p className="text-[11px] text-secondary mt-0.5">{t(locale, awaitingPayment ? 'employee.home.awaitingPayment' : 'employee.home.currentPeriod')}</p>
        </Card>
        <Card padding="sm">
          <p className="text-[10px] text-secondary uppercase tracking-wide mb-1">{daysLabel}</p>
          <p className="text-xl font-bold text-primary tabular-nums">
            {supabaseReady && profileId
              ? (periodStatValue % 1 === 0 ? periodStatValue : periodStatValue.toFixed(1))
              : '—'}
          </p>
          {daysBreakdown && (
            <p className="text-[11px] text-secondary mt-0.5 leading-snug">{daysBreakdown}</p>
          )}
        </Card>
        <Card padding="sm">
          <p className="text-[10px] text-secondary uppercase tracking-wide mb-1">{earningsLabel}</p>
          <p className="text-xl font-bold text-primary tabular-nums">
            {supabaseReady && profileId && periodEarnings > 0
              ? `$${periodEarnings.toFixed(0)}`
              : supabaseReady && profileId && periodStatValue === 0
              ? '$0'
              : '—'}
          </p>
          {periodEarnings > 0 && (
            <p className="text-[11px] text-secondary mt-0.5 leading-snug">{rateCaption}</p>
          )}
          {/* "$0" + why, instead of a bare dash that looked like an error. */}
          {supabaseReady && profileId && periodEarnings <= 0 && periodStatValue === 0 && (
            <p className="text-[11px] text-secondary mt-0.5 leading-snug">
              {locale === 'pt' ? 'Nada trabalhado ainda neste período' : locale === 'es' ? 'Nada trabajado aún en este período' : 'Nothing worked yet this period'}
            </p>
          )}
        </Card>
      </div>

      {/* Quick Actions */}
      <div>
        <p className="text-xs font-medium text-secondary uppercase tracking-wide mb-3">
          {t(locale, 'employee.home.quickActions')}
        </p>
        <div className={`grid gap-3 ${quickActions.length <= 2 ? 'grid-cols-2' : 'grid-cols-2'}`}>
          {quickActions.map(action => (
            <Link
              key={action.href}
              href={action.href}
              className="flex flex-col items-center gap-3 p-4 rounded-card bg-surface border border-[var(--border)] hover:border-brand/30 hover:bg-surface-elevated transition-colors"
            >
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${action.iconBg}`}>
                <span className={action.iconColor}>{action.icon}</span>
              </div>
              <span className="text-sm font-medium text-primary text-center leading-tight">{action.label}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
