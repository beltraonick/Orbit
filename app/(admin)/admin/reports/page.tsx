'use client'

import { dateLocale } from '@/lib/date-locale'
import Link from 'next/link'

import { usePersistentState, oneOf } from '@/lib/use-persistent-state'
import { T, useTx } from '@/lib/i18n/literal'
import { SkeletonRows } from '@/components/ui/Skeleton'
import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useCompanyId } from '@/lib/company-context'
import { Card } from '@/components/ui/Card'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import { DayTypeBadge } from '@/components/ui/DayTypeBadge'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { SharePdfButton } from '@/components/SharePdfButton'
import { EmployeePayments } from '@/components/reports/EmployeePayments'
import { PrintPageButton } from '@/components/PrintPageButton'
import type { ExportData } from '@/lib/exports/exportPayrollXLSX'
import { calcEntryPay, findDailyPayCaps } from '@/lib/payroll-calc'
import type { PeriodType } from '@/lib/employee-period'

// Reads every row of a report query, 1000 at a time (the database sends at
// most 1000 per request). Before, reports stopped at 500 entries, so long
// periods counted less than what was worked.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchAllRows(build: () => any, pageSize = 1000): Promise<{ data: any[] }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out: any[] = []
  for (let from = 0; from < 200_000; from += pageSize) {
    const { data, error } = await build().range(from, from + pageSize - 1)
    if (error || !data) break
    out.push(...data)
    if (data.length < pageSize) break
  }
  return { data: out }
}
import { getPayPeriodRange, getPreviousPayPeriodRange, loadCompanyPeriodSettings, toDateStr } from '@/lib/employee-period'

interface ReportRow {
  personId: string
  full_name: string
  email: string
  payMode: 'daily' | 'hourly'
  totalEntries: number
  totalHours: number
  regularHours: number
  overtimeHours: number
  totalDays: number
  totalPay: number
  overtimePay: number
  /** Manual compensation (extra work, bonus, correction, production) — already included in totalPay. */
  manualPay: number
}

interface EntryRow {
  id: string
  employee_id: string | null
  worker_id: string | null
  clock_in: string
  clock_out: string | null
  hours_worked: number | null
  is_full_day: boolean | null
  city: string | null
  state: string | null
  approval_status: string | null
  project: { name: string } | null
  profile: { full_name: string; email: string; daily_rate: number | null; hourly_rate: number | null } | null
  worker: { full_name: string; daily_rate: number | null; hourly_rate: number | null } | null
}

interface ExpenseRow {
  id: string
  description: string
  amount: number
  expense_date: string
  expense_type: string
  approval_status: string
  category: { name: string } | null
  project: { name: string } | null
  submitted_by: { full_name: string } | null
}

interface MileageRow {
  id: string
  trip_date: string
  origin: string
  destination: string
  distance_miles: number
  reimbursement_amount: number
  approval_status: string
  purpose: string | null
  employee: { full_name: string } | null
}

const fmt = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })

function usePeriodOptions() {
  const { t } = useTranslation()
  const tx = useTx()
  return [
    { value: 'week', label: t('common.thisWeek') },
    { value: 'last_week', label: t('admin.reports.periodLastWeek') },
    { value: 'month', label: t('common.thisMonth') },
    { value: 'last_month', label: t('admin.reports.periodLastMonth') },
    { value: 'all', label: t('admin.reports.periodAllTime') },
    { value: 'custom', label: tx('Período Personalizado') },
  ]
}

function getPeriodStart(p: string, customStart?: string): Date | null {
  if (p === 'custom') {
    if (!customStart) return null
    const d = new Date(customStart + 'T00:00:00')
    return isNaN(d.getTime()) ? null : d
  }
  const now = new Date()
  if (p === 'week') {
    const d = new Date(now); d.setDate(now.getDate() - now.getDay()); d.setHours(0, 0, 0, 0); return d
  }
  if (p === 'last_week') {
    const d = new Date(now); d.setDate(now.getDate() - now.getDay() - 7); d.setHours(0, 0, 0, 0); return d
  }
  if (p === 'month') {
    return new Date(now.getFullYear(), now.getMonth(), 1)
  }
  if (p === 'last_month') {
    return new Date(now.getFullYear(), now.getMonth() - 1, 1)
  }
  return null
}

function getPeriodEnd(p: string, customEnd?: string): Date | null {
  if (p === 'custom') {
    if (!customEnd) return null
    const d = new Date(customEnd + 'T23:59:59')
    return isNaN(d.getTime()) ? null : d
  }
  const now = new Date()
  if (p === 'last_week') {
    const d = new Date(now); d.setDate(now.getDate() - now.getDay() - 1); d.setHours(23, 59, 59, 999); return d
  }
  if (p === 'last_month') {
    return new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999)
  }
  return null
}

function statusBadge(status: string) {
  if (status === 'approved') return <Badge variant="green"><T s={"Approved"} /></Badge>
  if (status === 'rejected') return <Badge variant="red"><T s={"Rejected"} /></Badge>
  if (status === 'needs_review') return <Badge variant="amber"><T s={"Needs Review"} /></Badge>
  if (status === 'submitted') return <Badge variant="blue"><T s={"Submitted"} /></Badge>
  if (status === 'paid') return <Badge variant="green"><T s={"Paid"} /></Badge>
  if (status === 'draft') return <Badge variant="default"><T s={"Draft"} /></Badge>
  return <Badge variant="default">{status || 'Unknown'}</Badge>
}

// ─── Payroll Tab ──────────────────────────────────────────────────────────────

function PayrollReport({ period, customStart, customEnd }: { period: string; customStart?: string; customEnd?: string }) {
  const { t } = useTranslation()
  const companyId = useCompanyId()
  const [rows, setRows] = useState<ReportRow[]>([])
  const [entries, setEntries] = useState<EntryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [view, setView] = usePersistentState<'summary' | 'detail'>('reports.view', 'summary', oneOf(['summary', 'detail'] as const))
  const [homePeriodType, setHomePeriodType] = useState<PeriodType>('biweekly')
  const tx = useTx()
  // "Employee" filter: one person's payments, one by one (EmployeePayments).
  const [people, setPeople] = useState<{ id: string; name: string; ids: string[] }[]>([])
  const [personId, setPersonId] = useState('')

  useEffect(() => {
    if (!companyId) return
    const supabase = createClient()
    Promise.all([
      supabase.from('profiles').select('id, full_name').eq('company_id', companyId).eq('role', 'employee'),
      supabase.from('workers').select('id, full_name').eq('company_id', companyId),
    ]).then(([p, w]) => {
      // The same person can exist twice: a no-login worker created first and
      // a login profile later, with no link between them. Same name → one
      // option, and the list shows the payments of both records together.
      // Two LOGIN profiles with the same name stay separate (different people).
      const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
      const groups = new Map<string, { name: string; profiles: string[]; workers: string[] }>()
      const add = (rows: { id: unknown; full_name: unknown }[] | null, kind: 'profiles' | 'workers') => {
        for (const r of rows ?? []) {
          if (typeof r.id !== 'string' || typeof r.full_name !== 'string' || !r.full_name.trim()) continue
          const key = norm(r.full_name)
          const g = groups.get(key) ?? { name: r.full_name.trim().replace(/\s+/g, ' '), profiles: [], workers: [] }
          if (!g[kind].includes(r.id)) g[kind].push(r.id)
          groups.set(key, g)
        }
      }
      add(p.data, 'profiles')
      add(w.data, 'workers')
      const list: { id: string; name: string; ids: string[] }[] = []
      groups.forEach(g => {
        if (g.profiles.length <= 1) {
          const ids = [...g.profiles, ...g.workers]
          list.push({ id: ids[0], name: g.name, ids })
        } else {
          g.profiles.forEach((id, i) => list.push({ id, name: i === 0 ? g.name : `${g.name} (${i + 1})`, ids: [id] }))
          if (g.workers.length) list.push({ id: g.workers[0], name: `${g.name} (${g.profiles.length + 1})`, ids: g.workers })
        }
      })
      setPeople(list.sort((a, b) => a.name.localeCompare(b.name)))
    })
  }, [companyId])

  const load = useCallback(async () => {
    if (period === 'custom' && (!customStart || !customEnd)) return
    setLoading(true)
    try {
    const supabase = createClient()
    const start = getPeriodStart(period, customStart)
    const end = getPeriodEnd(period, customEnd)

    supabase
      .from('company_document_settings')
      .select('home_period_type')
      .eq('company_id', companyId)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.home_period_type) setHomePeriodType(data.home_period_type as PeriodType)
      })

    const buildQuery = () => { let query = supabase
      .from('time_entries')
      .select(`
        id, employee_id, worker_id, clock_in, clock_out, is_full_day,
        city, state, approval_status,
        project:project_id(name),
        profile:employee_id(full_name, email, daily_rate, hourly_rate),
        worker:worker_id(full_name, daily_rate, hourly_rate)
      `)
      .eq('company_id', companyId)
      .or('approval_status.is.null,approval_status.neq.rejected') // "Don't pay" entries are left out of pay
      .not('clock_out', 'is', null)
      .order('clock_in', { ascending: false })
      .order('id', { ascending: true })

    if (start) query = query.gte('clock_in', start.toISOString())
    if (end) query = query.lte('clock_in', end.toISOString())
    return query }

    // A finalized (paid) period reports its frozen rate/hours/day-type, not
    // today's live values, so this report can't drift from what was actually
    // paid once rates or the company Pay System change later.
    const buildFrozen = () => { let frozenQuery = supabase
      .from('payroll_period_entries')
      .select('source_time_entry_id, daily_rate, hourly_rate, hours_worked, is_full_day')
      .eq('company_id', companyId)
      .order('id', { ascending: true })
    if (start) frozenQuery = frozenQuery.gte('entry_date', start.toISOString().slice(0, 10))
    if (end) frozenQuery = frozenQuery.lte('entry_date', end.toISOString().slice(0, 10))
    return frozenQuery }

    // Manual compensation, same sources as the XLSX export and Payroll:
    // the live table for unpaid periods, the frozen snapshot once paid.
    const buildLiveManual = () => { let liveManualQuery = supabase
      .from('manual_compensations')
      .select('person_id, person_name, amount')
      .eq('company_id', companyId)
      .is('payroll_period_id', null)
      .order('id', { ascending: true })
    if (start) liveManualQuery = liveManualQuery.gte('compensation_date', start.toISOString().slice(0, 10))
    if (end) liveManualQuery = liveManualQuery.lte('compensation_date', end.toISOString().slice(0, 10))
    return liveManualQuery }
    const buildFrozenManual = () => { let frozenManualQuery = supabase
      .from('payroll_period_entries')
      .select('person_id, person_name, total_pay')
      .eq('company_id', companyId)
      .eq('source_type', 'manual_compensation')
      .order('id', { ascending: true })
    if (start) frozenManualQuery = frozenManualQuery.gte('entry_date', start.toISOString().slice(0, 10))
    if (end) frozenManualQuery = frozenManualQuery.lte('entry_date', end.toISOString().slice(0, 10))
    return frozenManualQuery }

    const buildLiveReimb = () => { let liveReimbQuery = supabase
      .from('expenses')
      .select('submitted_by_profile_id, submitted_by:submitted_by_profile_id(full_name), amount')
      .eq('company_id', companyId)
      .eq('expense_type', 'reimbursement')
      .eq('approval_status', 'approved')
      .is('payroll_period_id', null)
      .order('id', { ascending: true })
    if (start) liveReimbQuery = liveReimbQuery.gte('expense_date', start.toISOString().slice(0, 10))
    if (end) liveReimbQuery = liveReimbQuery.lte('expense_date', end.toISOString().slice(0, 10))
    return liveReimbQuery }
    const buildFrozenReimb = () => { let frozenReimbQuery = supabase
      .from('payroll_period_entries')
      .select('person_id, person_name, total_pay')
      .eq('company_id', companyId)
      .eq('source_type', 'expense_reimbursement')
      .order('id', { ascending: true })
    if (start) frozenReimbQuery = frozenReimbQuery.gte('entry_date', start.toISOString().slice(0, 10))
    if (end) frozenReimbQuery = frozenReimbQuery.lte('entry_date', end.toISOString().slice(0, 10))
    return frozenReimbQuery }

    const [{ data: ents }, { data: frozenEntries }, { data: liveManual }, { data: frozenManual }, { data: liveReimb }, { data: frozenReimb }] =
      await Promise.all([fetchAllRows(buildQuery), fetchAllRows(buildFrozen), fetchAllRows(buildLiveManual), fetchAllRows(buildFrozenManual), fetchAllRows(buildLiveReimb), fetchAllRows(buildFrozenReimb)])
    const fetchedEntries = (ents ?? []) as unknown as EntryRow[]
    setEntries(fetchedEntries)

    type FrozenEntry = {
      source_time_entry_id: string | null
      daily_rate: number
      hourly_rate: number
      hours_worked: number | null
      is_full_day: boolean | null
    }
    const frozenById = new Map(
      ((frozenEntries ?? []) as unknown as FrozenEntry[])
        .filter(f => f.source_time_entry_id)
        .map(f => [f.source_time_entry_id as string, f]),
    )

    // Same calcEntryPay() the Admin Payroll page and XLSX export use — this
    // report can't disagree with those on what a given entry is worth.
    const entryCalcs = fetchedEntries.flatMap(e => {
      const personId = e.employee_id ?? e.worker_id
      if (!personId) return []
      const frozen = frozenById.get(e.id)
      const calc = calcEntryPay({
        clock_in: e.clock_in,
        clock_out: e.clock_out,
        hours_worked: frozen ? frozen.hours_worked : e.hours_worked,
        is_full_day: frozen ? frozen.is_full_day : e.is_full_day,
        daily_rate: frozen ? frozen.daily_rate : (e.profile?.daily_rate ?? e.worker?.daily_rate ?? null),
        hourly_rate: frozen ? frozen.hourly_rate : (e.profile?.hourly_rate ?? e.worker?.hourly_rate ?? null),
      })
      return [{ e, personId, date: e.clock_in.slice(0, 10), calc }]
    })

    // A daily-rate person clocking in/out more than once in a day must still
    // only count as one diária, not one per session — same rule Payroll and
    // the frozen finalize snapshot use.
    const capInputs = entryCalcs.map(ec => ({
      ec,
      personKey: ec.personId,
      date: ec.date,
      payMode: ec.calc.payMode,
      totalPay: ec.calc.totalPay,
      overtimePay: ec.calc.overtimePay,
    }))
    const dailyCaps = findDailyPayCaps(capInputs)

    const empMap = new Map<string, ReportRow>()
    capInputs.forEach(c => {
      const { e, personId, calc } = c.ec
      const capped = dailyCaps.has(c)

      if (!empMap.has(personId)) {
        empMap.set(personId, {
          personId,
          full_name: e.profile?.full_name ?? e.worker?.full_name ?? '—',
          email: e.profile?.email ?? '',
          payMode: calc.payMode,
          totalEntries: 0, totalHours: 0, regularHours: 0,
          overtimeHours: 0, totalDays: 0, totalPay: 0, overtimePay: 0, manualPay: 0,
        })
      }
      const row = empMap.get(personId)!
      row.totalEntries++
      const hours = calc.hoursWorked ?? 0
      row.totalHours += hours
      row.overtimeHours += calc.overtimeHours
      row.regularHours += Math.max(hours - calc.overtimeHours, 0)
      if (!capped) {
        row.totalDays += calc.payMode === 'daily' ? (calc.fullDay ? 1 : 0.5) : 0
        row.totalPay += calc.totalPay + calc.overtimePay
        row.overtimePay += calc.overtimePay
      }
    })

    type ManualRow = { person_id: string; person_name: string; amount?: number; total_pay?: number }
    const manualRows = [
      ...((liveManual ?? []) as unknown as ManualRow[]).map(m => ({ ...m, value: Number(m.amount) })),
      ...((frozenManual ?? []) as unknown as ManualRow[]).map(m => ({ ...m, value: Number(m.total_pay) })),
    ]
    for (const m of manualRows) {
      if (!m.person_id || !Number.isFinite(m.value)) continue
      if (!empMap.has(m.person_id)) {
        // Someone paid only by manual compensation in this period.
        empMap.set(m.person_id, {
          personId: m.person_id,
          full_name: m.person_name || '—',
          email: '',
          payMode: 'daily',
          totalEntries: 0, totalHours: 0, regularHours: 0,
          overtimeHours: 0, totalDays: 0, totalPay: 0, overtimePay: 0, manualPay: 0,
        })
      }
      const row = empMap.get(m.person_id)!
      row.manualPay += m.value
      row.totalPay += m.value
    }

    type ReimbRow = { submitted_by_profile_id?: string; person_id?: string; person_name?: string; submitted_by?: { full_name: string } | null; amount?: number; total_pay?: number }
    const reimbRows = [
      ...((liveReimb ?? []) as unknown as ReimbRow[]).map(r => ({
        person_id: r.submitted_by_profile_id!,
        person_name: (r.submitted_by as { full_name: string } | null)?.full_name ?? '—',
        value: Number(r.amount),
      })),
      ...((frozenReimb ?? []) as unknown as ReimbRow[]).map(r => ({
        person_id: r.person_id!,
        person_name: r.person_name ?? '—',
        value: Number(r.total_pay),
      })),
    ]
    for (const r of reimbRows) {
      if (!r.person_id || !Number.isFinite(r.value)) continue
      if (!empMap.has(r.person_id)) {
        empMap.set(r.person_id, {
          personId: r.person_id,
          full_name: r.person_name || '—',
          email: '',
          payMode: 'daily',
          totalEntries: 0, totalHours: 0, regularHours: 0,
          overtimeHours: 0, totalDays: 0, totalPay: 0, overtimePay: 0, manualPay: 0,
        })
      }
      const row = empMap.get(r.person_id)!
      row.manualPay += r.value
      row.totalPay += r.value
    }

    setRows(Array.from(empMap.values()).sort((a, b) => b.totalPay - a.totalPay))
    } finally {
      setLoading(false)
    }
  }, [period, customStart, customEnd, companyId])

  useEffect(() => { load() }, [load])

  // Days and hours are kept separate (per-person pay mode) instead of a
  // single "Total Hours" figure that has no meaning for a Daily-mode crew —
  // same rule admin/time and calcEntryPay() use.
  const grandDays = rows.reduce((s, r) => s + r.totalDays, 0)
  const grandHours = rows.reduce((s, r) => s + (r.payMode === 'hourly' ? r.totalHours : 0), 0)
  const grandPay = rows.reduce((s, r) => s + r.totalPay, 0)
  const allDaily = rows.length > 0 && rows.every(r => r.payMode === 'daily')
  const hasManual = rows.some(r => r.manualPay !== 0)
  const person = people.find(p => p.id === personId) ?? null
  const periodReady = period !== 'custom' || (!!customStart && !!customEnd)

  const personPicker = people.length > 0 && (
    <div className="mb-4">
      <label htmlFor="reports-person" className="block text-xs font-medium text-secondary mb-1.5">
        <T s={"See every payment of one person"} />
      </label>
      <select
        id="reports-person"
        value={personId}
        onChange={ev => setPersonId(ev.target.value)}
        className="h-11 w-full md:w-80 rounded-input bg-surface-elevated border border-[var(--border)] px-3 text-sm text-primary focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand/60 transition-colors"
      >
        <option value="">{tx('All employees')}</option>
        {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </div>
  )

  if (person && periodReady) {
    return (
      <>
        {personPicker}
        <EmployeePayments
          personIds={person.ids}
          personName={person.name}
          start={getPeriodStart(period, customStart)}
          end={getPeriodEnd(period, customEnd)}
        />
      </>
    )
  }

  return (
    <>
      {personPicker}
      {!loading && rows.length > 0 && (
        <Card className="mb-6 bg-brand/5 border-brand/20">
          <p className="text-sm font-semibold text-primary">
            {t(`admin.reports.periodLabel_${homePeriodType}`)}
          </p>
          <p className="text-xs text-secondary mt-1">
            {t('admin.reports.periodExplainer')}
          </p>
        </Card>
      )}

      {!loading && rows.length > 0 && (
        <div className={`grid grid-cols-2 gap-3 mb-6 ${grandDays > 0 && grandHours > 0 ? 'md:grid-cols-5' : 'md:grid-cols-4'}`}>
          <Card>
            <p className="text-xs text-secondary uppercase tracking-wide mb-1">{t('admin.reports.employees')}</p>
            <p className="text-2xl font-bold text-primary">{rows.length}</p>
          </Card>
          {grandDays > 0 && (
            <Card>
              <p className="text-xs text-secondary uppercase tracking-wide mb-1">{t('admin.reports.totalDays')}</p>
              <p className="text-2xl font-bold text-primary">{grandDays % 1 === 0 ? grandDays : grandDays.toFixed(1)}</p>
            </Card>
          )}
          {grandHours > 0 && (
            <Card>
              <p className="text-xs text-secondary uppercase tracking-wide mb-1">{t('admin.reports.totalHours')}</p>
              <p className="text-2xl font-bold text-primary">{grandHours.toFixed(1)}h</p>
            </Card>
          )}
          <Card>
            <p className="text-xs text-secondary uppercase tracking-wide mb-1">{t('admin.reports.estPayroll')}</p>
            <p className="text-2xl font-bold text-primary">{fmt(grandPay)}</p>
          </Card>
          <Card>
            <p className="text-xs text-secondary uppercase tracking-wide mb-1">{t('admin.reports.entries')}</p>
            <p className="text-2xl font-bold text-primary">{entries.length}</p>
          </Card>
        </div>
      )}

      <div className="flex gap-1 mb-4">
        {(['summary', 'detail'] as const).map(v => (
          <button key={v} onClick={() => setView(v)}
            className={['px-3 py-2 text-xs font-medium rounded-button transition-colors',
              view === v ? 'bg-brand text-white' : 'text-secondary hover:text-primary bg-surface-elevated border border-[var(--border)]',
            ].join(' ')}>
            {v === 'summary' ? t('admin.reports.viewSummary') : t('admin.reports.viewDetail')}
          </button>
        ))}
      </div>

      {view === 'summary' ? (
        <Card padding="none">
          <div className="px-5 py-4 border-b border-[var(--border)]">
            <h2 className="text-sm font-semibold text-primary">{t('admin.reports.byEmployee')}</h2>
          </div>
          {loading ? (
            <SkeletonRows />
          ) : rows.length === 0 ? (
            <p className="px-5 py-10 text-sm text-secondary text-center">{t('admin.reports.noDataPeriod')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th className="text-left px-5 py-3 text-xs font-medium text-tertiary uppercase tracking-wide">{t('admin.reports.tableEmployee')}</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide">{t('admin.reports.entries')}</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide">
                      {allDaily ? t('admin.reports.days') : t('admin.reports.regular')}
                    </th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide">{t('admin.reports.overtime')}</th>
                    {hasManual && (
                      <th className="text-right px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide">{t('admin.reports.manual')}</th>
                    )}
                    <th className="text-right px-5 py-3 text-xs font-medium text-tertiary uppercase tracking-wide">{t('admin.reports.estPay')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {rows.map(r => (
                    <tr key={r.personId} className="hover:bg-surface-elevated/40 transition-colors">
                      <td className="px-5 py-3">
                        <p className="font-medium text-primary">{r.full_name}</p>
                        <p className="text-xs text-tertiary">{r.email}</p>
                      </td>
                      <td className="text-right px-4 py-3 text-secondary tabular-nums">{r.totalEntries}</td>
                      <td className="text-right px-4 py-3 text-secondary tabular-nums">
                        {r.payMode === 'daily'
                          ? (r.totalDays % 1 === 0 ? r.totalDays : r.totalDays.toFixed(1))
                          : `${r.regularHours.toFixed(1)}h`}
                      </td>
                      <td className="text-right px-4 py-3 tabular-nums">
                        {r.overtimeHours > 0
                          ? <span className="text-amber">{r.overtimeHours.toFixed(1)}h</span>
                          : <span className="text-tertiary">—</span>}
                      </td>
                      {hasManual && (
                        <td className="text-right px-4 py-3 tabular-nums text-secondary">
                          {r.manualPay !== 0 ? fmt(r.manualPay) : <span className="text-tertiary">—</span>}
                        </td>
                      )}
                      <td className="text-right px-5 py-3 font-semibold text-primary tabular-nums">{fmt(r.totalPay)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card padding="none">
          <div className="px-5 py-4 border-b border-[var(--border)]">
            <h2 className="text-sm font-semibold text-primary">{t('admin.reports.allEntries')}</h2>
          </div>
          {loading ? (
            <SkeletonRows />
          ) : entries.length === 0 ? (
            <p className="px-5 py-10 text-sm text-secondary text-center">{t('admin.reports.noEntriesPeriod')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th className="text-left px-5 py-3 text-xs font-medium text-tertiary uppercase tracking-wide">{t('admin.reports.tableEmployee')}</th>
                    <th className="text-left px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide">{t('admin.reports.date')}</th>
                    <th className="text-left px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide">{t('admin.reports.location')}</th>
                    <th className="text-left px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide">{t('admin.reports.dayType')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {entries.map(e => {
                    const rates = e.profile ?? e.worker
                    const calc = rates && e.clock_out
                      ? calcEntryPay({
                          clock_in: e.clock_in,
                          clock_out: e.clock_out,
                          hours_worked: e.hours_worked != null ? Number(e.hours_worked) : null,
                          is_full_day: e.is_full_day,
                          daily_rate: rates.daily_rate,
                          hourly_rate: rates.hourly_rate,
                        })
                      : null
                    return (
                      <tr key={e.id} className="hover:bg-surface-elevated/40 transition-colors">
                        <td className="px-5 py-3 font-medium text-primary whitespace-nowrap">
                          {e.profile?.full_name ?? e.worker?.full_name ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-secondary whitespace-nowrap">
                          {new Date(e.clock_in).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' })}
                        </td>
                        <td className="px-4 py-3 text-secondary text-xs">
                          {[e.city, e.state].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td className="px-4 py-3">
                          {calc?.payMode === 'daily' ? (
                            <DayTypeBadge
                              fullDay={calc.fullDay}
                              label={calc.fullDay ? t('admin.time.fullDay') : t('admin.time.halfDay')}
                            />
                          ) : (
                            <span className="text-tertiary text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </>
  )
}

// ─── Expenses Tab ─────────────────────────────────────────────────────────────

function ExpensesReport({ period, customStart, customEnd }: { period: string; customStart?: string; customEnd?: string }) {
  const tx = useTx()
  const companyId = useCompanyId()
  const [expenses, setExpenses] = useState<ExpenseRow[]>([])
  const [loading, setLoading] = useState(true)
  const [employeeFilter, setEmployeeFilter] = useState('')
  const [searchText, setSearchText] = useState('')

  const load = useCallback(async () => {
    if (period === 'custom' && (!customStart || !customEnd)) return
    setLoading(true)
    try {
    const supabase = createClient()
    const start = getPeriodStart(period, customStart)
    const end = getPeriodEnd(period, customEnd)

    const buildQuery = () => { let query = supabase
      .from('expenses')
      .select('id, description, amount, expense_date, expense_type, approval_status, category:category_id(name), project:project_id(name), submitted_by:submitted_by_profile_id(full_name)')
      .eq('company_id', companyId)
      .order('expense_date', { ascending: false })
      .order('id', { ascending: true })

    if (start) query = query.gte('expense_date', start.toISOString().slice(0, 10))
    if (end) query = query.lte('expense_date', end.toISOString().slice(0, 10))
    return query }

    const { data } = await fetchAllRows(buildQuery)
    setExpenses((data ?? []) as unknown as ExpenseRow[])
    } finally {
      setLoading(false)
    }
  }, [period, customStart, customEnd, companyId])

  useEffect(() => { load() }, [load])

  const employeeNames = Array.from(
    new Set(expenses.map(e => e.submitted_by?.full_name).filter((n): n is string => !!n))
  ).sort()

  const filtered = expenses.filter(e => {
    if (employeeFilter && e.submitted_by?.full_name !== employeeFilter) return false
    if (searchText && !e.description.toLowerCase().includes(searchText.toLowerCase())) return false
    return true
  })

  const totalAmount = filtered.reduce((s, e) => s + (e.amount ?? 0), 0)
  const approvedAmount = filtered.filter(e => e.approval_status === 'approved').reduce((s, e) => s + (e.amount ?? 0), 0)
  const pendingCount = filtered.filter(e => ['submitted', 'needs_review', 'draft'].includes(e.approval_status)).length

  return (
    <>
      {!loading && expenses.length > 0 && (
        <div className="flex gap-2 flex-wrap mb-4">
          <input
            type="text"
            value={searchText}
            onChange={ev => setSearchText(ev.target.value)}
            placeholder={tx("Search by store / description…")}
            className="flex-1 min-w-[180px] h-10 rounded-input bg-surface-elevated border border-[var(--border)] px-3 text-sm text-primary placeholder:text-tertiary focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand/60 transition-colors"
          />
          <select
            value={employeeFilter}
            onChange={ev => setEmployeeFilter(ev.target.value)}
            className="h-10 rounded-input bg-surface-elevated border border-[var(--border)] px-3 text-sm text-primary focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand/60 transition-colors"
          >
            <option value=""><T s={"All employees"} /></option>
            {employeeNames.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
      )}

      {!loading && expenses.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6">
          <Card>
            <p className="text-xs text-secondary uppercase tracking-wide mb-1"><T s={"Total Expenses"} /></p>
            <p className="text-2xl font-bold text-primary">{fmt(totalAmount)}</p>
          </Card>
          <Card>
            <p className="text-xs text-secondary uppercase tracking-wide mb-1"><T s={"Approved"} /></p>
            <p className="text-2xl font-bold text-green">{fmt(approvedAmount)}</p>
          </Card>
          <Card>
            <p className="text-xs text-secondary uppercase tracking-wide mb-1"><T s={"Pending Review"} /></p>
            <p className="text-2xl font-bold text-amber">{pendingCount}</p>
          </Card>
        </div>
      )}

      <Card padding="none">
        <div className="px-5 py-4 border-b border-[var(--border)]">
          <h2 className="text-sm font-semibold text-primary"><T s={"Expense Submissions"} /></h2>
        </div>
        {loading ? (
          <SkeletonRows />
        ) : expenses.length === 0 ? (
          <p className="px-5 py-10 text-sm text-secondary text-center"><T s={"No expenses for this period."} /></p>
        ) : filtered.length === 0 ? (
          <p className="px-5 py-10 text-sm text-secondary text-center"><T s={"No expenses match this filter."} /></p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)]">
                  <th className="text-left px-5 py-3 text-xs font-medium text-tertiary uppercase tracking-wide"><T s={"Employee"} /></th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide"><T s={"Description"} /></th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide"><T s={"Category"} /></th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide"><T s={"Date"} /></th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide"><T s={"Status"} /></th>
                  <th className="text-right px-5 py-3 text-xs font-medium text-tertiary uppercase tracking-wide"><T s={"Amount"} /></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filtered.map(e => (
                  <tr key={e.id} className="hover:bg-surface-elevated/40 transition-colors">
                    <td className="px-5 py-3 font-medium text-primary whitespace-nowrap">
                      {(e.submitted_by as unknown as { full_name: string } | null)?.full_name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-secondary max-w-[200px] truncate">{e.description}</td>
                    <td className="px-4 py-3 text-secondary whitespace-nowrap">
                      {(e.category as unknown as { name: string } | null)?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-secondary whitespace-nowrap">{e.expense_date}</td>
                    <td className="px-4 py-3">{statusBadge(e.approval_status)}</td>
                    <td className="text-right px-5 py-3 font-semibold text-primary tabular-nums">{fmt(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}

// ─── Mileage Tab ──────────────────────────────────────────────────────────────

function MileageReport({ period, customStart, customEnd }: { period: string; customStart?: string; customEnd?: string }) {
  const companyId = useCompanyId()
  const [trips, setTrips] = useState<MileageRow[]>([])
  const [loading, setLoading] = useState(true)
  const [employeeFilter, setEmployeeFilter] = useState('')

  const load = useCallback(async () => {
    if (period === 'custom' && (!customStart || !customEnd)) return
    setLoading(true)
    try {
    const supabase = createClient()
    const start = getPeriodStart(period, customStart)
    const end = getPeriodEnd(period, customEnd)

    const buildQuery = () => { let query = supabase
      .from('mileage_trips')
      .select('id, trip_date, origin, destination, distance_miles, reimbursement_amount, approval_status, purpose, employee:employee_profile_id(full_name)')
      .eq('company_id', companyId)
      .order('trip_date', { ascending: false })
      .order('id', { ascending: true })

    if (start) query = query.gte('trip_date', start.toISOString().slice(0, 10))
    if (end) query = query.lte('trip_date', end.toISOString().slice(0, 10))
    return query }

    const { data } = await fetchAllRows(buildQuery)
    setTrips((data ?? []) as unknown as MileageRow[])
    } finally {
      setLoading(false)
    }
  }, [period, customStart, customEnd, companyId])

  useEffect(() => { load() }, [load])

  const employeeNames = Array.from(
    new Set(trips.map(t => t.employee?.full_name).filter((n): n is string => !!n))
  ).sort()

  const filtered = employeeFilter ? trips.filter(t => t.employee?.full_name === employeeFilter) : trips

  const totalMiles = filtered.reduce((s, t) => s + (t.distance_miles ?? 0), 0)
  const totalReimbursement = filtered.reduce((s, t) => s + (t.reimbursement_amount ?? 0), 0)
  const approvedReimbursement = filtered.filter(t => t.approval_status === 'approved').reduce((s, t) => s + (t.reimbursement_amount ?? 0), 0)

  return (
    <>
      {!loading && trips.length > 0 && (
        <div className="flex gap-2 flex-wrap mb-4">
          <select
            value={employeeFilter}
            onChange={ev => setEmployeeFilter(ev.target.value)}
            className="h-10 rounded-input bg-surface-elevated border border-[var(--border)] px-3 text-sm text-primary focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand/60 transition-colors"
          >
            <option value=""><T s={"All employees"} /></option>
            {employeeNames.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
      )}

      {!loading && trips.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6">
          <Card>
            <p className="text-xs text-secondary uppercase tracking-wide mb-1"><T s={"Total Miles"} /></p>
            <p className="text-2xl font-bold text-primary">{totalMiles.toFixed(1)} mi</p>
          </Card>
          <Card>
            <p className="text-xs text-secondary uppercase tracking-wide mb-1"><T s={"Total Reimbursement"} /></p>
            <p className="text-2xl font-bold text-primary">{fmt(totalReimbursement)}</p>
          </Card>
          <Card>
            <p className="text-xs text-secondary uppercase tracking-wide mb-1"><T s={"Approved"} /></p>
            <p className="text-2xl font-bold text-green">{fmt(approvedReimbursement)}</p>
          </Card>
        </div>
      )}

      <Card padding="none">
        <div className="px-5 py-4 border-b border-[var(--border)]">
          <h2 className="text-sm font-semibold text-primary"><T s={"Mileage Trips"} /></h2>
        </div>
        {loading ? (
          <SkeletonRows />
        ) : trips.length === 0 ? (
          <p className="px-5 py-10 text-sm text-secondary text-center"><T s={"No mileage trips for this period."} /></p>
        ) : filtered.length === 0 ? (
          <p className="px-5 py-10 text-sm text-secondary text-center"><T s={"No trips match this filter."} /></p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)]">
                  <th className="text-left px-5 py-3 text-xs font-medium text-tertiary uppercase tracking-wide"><T s={"Employee"} /></th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide"><T s={"Date"} /></th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide"><T s={"Route"} /></th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide"><T s={"Status"} /></th>
                  <th className="text-right px-4 py-3 text-xs font-medium text-tertiary uppercase tracking-wide"><T s={"Miles"} /></th>
                  <th className="text-right px-5 py-3 text-xs font-medium text-tertiary uppercase tracking-wide"><T s={"Reimbursement"} /></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filtered.map(trip => (
                  <tr key={trip.id} className="hover:bg-surface-elevated/40 transition-colors">
                    <td className="px-5 py-3 font-medium text-primary whitespace-nowrap">
                      {(trip.employee as unknown as { full_name: string } | null)?.full_name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-secondary whitespace-nowrap">{trip.trip_date}</td>
                    <td className="px-4 py-3 text-secondary max-w-[200px]">
                      <p className="truncate text-xs">{trip.origin} → {trip.destination}</p>
                      {trip.purpose && <p className="text-xs text-tertiary truncate">{trip.purpose}</p>}
                    </td>
                    <td className="px-4 py-3">{statusBadge(trip.approval_status)}</td>
                    <td className="text-right px-4 py-3 text-secondary tabular-nums">{(trip.distance_miles ?? 0).toFixed(1)}</td>
                    <td className="text-right px-5 py-3 font-semibold text-primary tabular-nums">{fmt(trip.reimbursement_amount ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type ReportTab = 'payroll' | 'expenses' | 'mileage'

export default function ReportsPage() {
  const tx = useTx()
  const { t } = useTranslation()
  const companyId = useCompanyId()
  const PERIOD_OPTIONS = usePeriodOptions()
  const [exportOpen, setExportOpen] = useState(false)
  const [period, setPeriod] = usePersistentState<string>('reports.period', 'all', oneOf(['week', 'last_week', 'month', 'last_month', 'all', 'custom'] as const))
  const [tab, setTab] = usePersistentState<ReportTab>('reports.tab', 'payroll', oneOf(['payroll', 'expenses', 'mileage'] as const))
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [exportingXLSX, setExportingXLSX] = useState(false)
  // Same quick filter as Payroll: "Pay Period" / "Previous Period" use the
  // company's own pay cycle (lib/employee-period.ts) and are applied as a
  // custom date range, so every report, the PDF and the XLSX use those dates.
  const [preset, setPreset] = usePersistentState<'pay' | 'prev' | 'other'>('reports.preset', 'other', oneOf(['pay', 'prev', 'other'] as const))

  const applyPreset = useCallback(async (which: 'pay' | 'prev') => {
    if (!companyId) return
    const settings = await loadCompanyPeriodSettings(createClient(), companyId)
    const range = which === 'pay' ? getPayPeriodRange(settings) : getPreviousPayPeriodRange(settings)
    setCustomStart(toDateStr(range.start))
    setCustomEnd(toDateStr(range.end))
    setPeriod('custom')
    setPreset(which)
  }, [companyId, setPeriod, setPreset])

  // Re-apply a saved preset on load (dates move as pay periods roll over).
  useEffect(() => {
    if (preset === 'pay' || preset === 'prev') applyPreset(preset)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId])

  // Custom period → also send its dates (browser-local start/end of day as
  // ISO, the same range the screen uses); otherwise the receipt and the
  // export fell back to "all time".
  const rangeQuery = (() => {
    if (period !== 'custom' || !customStart || !customEnd) return ''
    const start = getPeriodStart('custom', customStart)
    const end = getPeriodEnd('custom', customEnd)
    if (!start || !end) return ''
    return `&start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}&from=${customStart}&to=${customEnd}`
  })()

  async function handleExportXLSX() {
    setExportingXLSX(true)
    try {
      const res = await fetch(`/api/reports/export?period=${period}${rangeQuery}`)
      if (!res.ok) throw new Error('Failed to fetch export data')
      const data: ExportData = await res.json()
      const { exportPayrollXLSX } = await import('@/lib/exports/exportPayrollXLSX')
      await exportPayrollXLSX(data)
    } catch (err) {
      console.error('XLSX export failed:', err)
      window.alert(tx("Could not export the spreadsheet. Please try again."))
    } finally {
      setExportingXLSX(false)
    }
  }

  const TABS: { key: ReportTab; label: string }[] = [
    { key: 'payroll', label: t('admin.reports.title') },
    { key: 'expenses', label: tx("Expenses") },
    { key: 'mileage', label: tx("Mileage") },
  ]

  return (
    <div className="p-4 md:p-8 max-w-[1400px]">
      <div className="mb-6 md:mb-8 flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-primary tracking-tight">{t('admin.reports.title')}</h1>
          <p className="text-sm text-secondary mt-1">{t('admin.reports.subtitle')}</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="inline-flex rounded-button border border-[var(--border)] overflow-hidden bg-surface">
            {([
              ['pay', t('admin.payroll.currentQuinzena')],
              ['prev', t('admin.payroll.lastQuinzena')],
              ['other', t('admin.reports.periodOther')],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => (key === 'other' ? setPreset('other') : applyPreset(key))}
                className={`px-3 py-2 text-xs font-medium transition-colors ${preset === key ? 'bg-brand text-white' : 'text-secondary hover:text-primary'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {preset === 'other' && (
          <div className="w-44">
            <Select
              options={PERIOD_OPTIONS}
              value={period}
              onChange={e => setPeriod(e.target.value)}
            />
          </div>
          )}
          {period === 'custom' && preset === 'other' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={e => setCustomStart(e.target.value)}
                className="px-2 py-1.5 text-xs border border-[var(--border)] rounded-button bg-surface text-primary"
              />
              <span className="text-xs text-secondary"><T s={"até"} /></span>
              <input
                type="date"
                value={customEnd}
                onChange={e => setCustomEnd(e.target.value)}
                className="px-2 py-1.5 text-xs border border-[var(--border)] rounded-button bg-surface text-primary"
              />
            </div>
          )}
          {/* One "Export" button; the options open in a sheet. */}
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-button bg-brand text-white text-xs font-semibold hover:opacity-90 active:scale-[0.98] transition"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4"><path d="M12 3v12M7 8l5-5 5 5" /><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></svg>
            {tx('Export')}
          </button>
          {exportOpen && (
            <div className="fixed inset-0 z-[110] flex items-end md:items-center justify-center bg-black/50 backdrop-blur-sm" onClick={() => setExportOpen(false)}>
              <div className="w-full max-w-md bg-surface rounded-t-3xl md:rounded-3xl p-4 pb-8 shadow-2xl" onClick={e => e.stopPropagation()} data-pdf-ignore>
                <div className="flex justify-center mb-2 md:hidden"><div className="w-10 h-1 rounded-full bg-[var(--border)]" /></div>
                <p className="text-[17px] font-semibold text-primary text-center mb-3">{tx('Export')}</p>
                <div className="rounded-2xl border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden">
                  <button type="button" disabled={exportingXLSX} onClick={async () => { await handleExportXLSX(); setExportOpen(false) }} className="w-full flex items-center gap-3 px-4 py-3 text-left active:bg-surface-elevated disabled:opacity-50">
                    <span className="w-9 h-9 rounded-xl bg-green/15 text-green flex items-center justify-center text-[11px] font-bold">XLS</span>
                    <span className="flex-1"><span className="block text-[15px] text-primary">{exportingXLSX ? tx("Exporting…") : tx('Spreadsheet (Excel)')}</span><span className="block text-xs text-secondary">{tx('Hours and pay for this period')}</span></span>
                  </button>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <span className="w-9 h-9 rounded-xl bg-brand/15 text-brand flex items-center justify-center text-[11px] font-bold">PDF</span>
                    <span className="flex-1"><span className="block text-[15px] text-primary">{tx('This report as PDF')}</span><span className="block text-xs text-secondary">{tx('Save, send or print')}</span></span>
                    <SharePdfButton
                      target="#report-content"
                      fileName={`report-${tab}-${period}.pdf`}
                      className="px-3 py-1.5 rounded-full bg-brand text-white text-xs font-semibold disabled:opacity-50"
                      labels={{
                        build: tx('Create'), building: '…', share: t('common.pdf.share'),
                        open: t('common.pdf.open'), error: t('common.pdf.error'),
                      }}
                    />
                  </div>
                  <Link href={`/admin/reports/payroll-receipt?period=${period}${rangeQuery}`} onClick={() => setExportOpen(false)} className="flex items-center gap-3 px-4 py-3 active:bg-surface-elevated">
                    <span className="w-9 h-9 rounded-xl bg-blue/15 text-blue flex items-center justify-center"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4"><path d="M6 3h9l3 3v15H6z" /><path d="M9 10h6M9 14h6M9 18h4" /></svg></span>
                    <span className="flex-1"><span className="block text-[15px] text-primary">{tx('Payment receipts (PDF)')}</span><span className="block text-xs text-secondary">{tx('One receipt per employee')}</span></span>
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-tertiary"><path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" /></svg>
                  </Link>
                  <Link href="/admin/reports/task-report" onClick={() => setExportOpen(false)} className="flex items-center gap-3 px-4 py-3 active:bg-surface-elevated">
                    <span className="w-9 h-9 rounded-xl bg-amber/15 text-amber flex items-center justify-center"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8 12 3 3 5-6" /></svg></span>
                    <span className="flex-1"><span className="block text-[15px] text-primary">{tx('Task report with photos (PDF)')}</span><span className="block text-xs text-secondary">{tx('Per project, for the client')}</span></span>
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-tertiary"><path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" /></svg>
                  </Link>
                  <PrintPageButton
                    label={t('admin.reports.print')}
                    className="hidden md:flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] text-primary active:bg-surface-elevated"
                  />
                </div>
                <button type="button" onClick={() => setExportOpen(false)} className="w-full h-11 mt-3 text-[15px] text-secondary">{tx('Cancel')}</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 mb-6 border-b border-[var(--border)]">
        {TABS.map(tb => (
          <button
            key={tb.key}
            onClick={() => setTab(tb.key)}
            className={[
              'px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px',
              tab === tb.key
                ? 'text-brand border-brand'
                : 'text-secondary border-transparent hover:text-primary',
            ].join(' ')}
          >
            {tb.label}
          </button>
        ))}
      </div>

      <div id="report-content" className="bg-background">
        {tab === 'payroll' && <PayrollReport period={period} customStart={customStart} customEnd={customEnd} />}
        {tab === 'expenses' && <ExpensesReport period={period} customStart={customStart} customEnd={customEnd} />}
        {tab === 'mileage' && <MileageReport period={period} customStart={customStart} customEnd={customEnd} />}
      </div>
    </div>
  )
}
