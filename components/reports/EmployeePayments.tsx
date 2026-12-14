'use client'

// Reports → one person's payments, one line each, newest first: every work
// day, every manual payment (production, extra work, bonus, correction,
// deduction) and every reimbursement, with paid / not-paid-yet.
//
// Read-only. Uses the same sources and the same pay rules as the Reports
// table above it (calcEntryPay + findDailyPayCaps, frozen snapshot once a
// period was paid), so the total here matches that person's row there.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useCompanyId } from '@/lib/company-context'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { SkeletonRows } from '@/components/ui/Skeleton'
import { T, useTx } from '@/lib/i18n/literal'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { dateLocale } from '@/lib/date-locale'
import { calcEntryPay, findDailyPayCaps } from '@/lib/payroll-calc'

const fmt = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })

const CATEGORY: Record<string, string> = {
  extra_work: 'Extra Work',
  bonus: 'Bonus',
  correction: 'Correction',
  production: 'Production',
  deduction: 'Deduction',
}

type Kind = 'work' | 'manual' | 'reimb'

interface Item {
  key: string
  date: string // YYYY-MM-DD
  kind: Kind
  title: string
  detail: string
  amount: number
  paid: boolean
}

interface Props {
  /** Every record of this person: the login profile and/or the no-login worker with the same name. */
  personIds: string[]
  personName: string
  /** Inclusive range; null = no limit on that side. */
  start: Date | null
  end: Date | null
}

export function EmployeePayments({ personIds, personName, start, end }: Props) {
  const companyId = useCompanyId()
  const tx = useTx()
  const { t } = useTranslation()
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)

  const startKey = start ? start.toISOString().slice(0, 10) : null
  const endKey = end ? end.toISOString().slice(0, 10) : null
  const startIso = start ? start.toISOString() : null
  const endIso = end ? end.toISOString() : null

  const load = useCallback(async () => {
    const ids = personIds.filter(Boolean)
    if (!companyId || ids.length === 0) return
    const idList = ids.join(',')
    setLoading(true)
    try {
      const supabase = createClient()

      let entriesQ = supabase
        .from('time_entries')
        // No hours_worked here: production time_entries has no such column
        // (same select as the Reports table above).
        .select(`
          id, clock_in, clock_out, is_full_day,
          project:project_id(name),
          profile:employee_id(daily_rate, hourly_rate),
          worker:worker_id(daily_rate, hourly_rate)
        `)
        .eq('company_id', companyId)
        .or(`employee_id.in.(${idList}),worker_id.in.(${idList})`)
        .or('approval_status.is.null,approval_status.neq.rejected')
        .not('clock_out', 'is', null)
        .order('clock_in', { ascending: false })
        .limit(3000)
      if (startIso) entriesQ = entriesQ.gte('clock_in', startIso)
      if (endIso) entriesQ = entriesQ.lte('clock_in', endIso)

      let frozenQ = supabase
        .from('payroll_period_entries')
        .select('id, source_type, source_time_entry_id, entry_date, project_name, category, notes, daily_rate, hourly_rate, hours_worked, is_full_day, total_pay')
        .eq('company_id', companyId)
        .in('person_id', ids)
        .limit(5000)
      if (startKey) frozenQ = frozenQ.gte('entry_date', startKey)
      if (endKey) frozenQ = frozenQ.lte('entry_date', endKey)

      let manualQ = supabase
        .from('manual_compensations')
        .select('id, amount, compensation_date, category, description, project:project_id(name)')
        .eq('company_id', companyId)
        .in('person_id', ids)
        .is('payroll_period_id', null)
      if (startKey) manualQ = manualQ.gte('compensation_date', startKey)
      if (endKey) manualQ = manualQ.lte('compensation_date', endKey)

      let reimbQ = supabase
        .from('expenses')
        .select('id, amount, expense_date, description, project:project_id(name)')
        .eq('company_id', companyId)
        .in('submitted_by_profile_id', ids)
        .eq('expense_type', 'reimbursement')
        .eq('approval_status', 'approved')
        .is('payroll_period_id', null)
      if (startKey) reimbQ = reimbQ.gte('expense_date', startKey)
      if (endKey) reimbQ = reimbQ.lte('expense_date', endKey)

      const [{ data: ents }, { data: frozen }, { data: manual }, { data: reimb }] =
        await Promise.all([entriesQ, frozenQ, manualQ, reimbQ])

      type Rates = { daily_rate: number | null; hourly_rate: number | null } | null
      type Ent = {
        id: string; clock_in: string; clock_out: string | null; is_full_day: boolean | null
        project: { name: string } | null; profile: Rates; worker: Rates
      }
      type Frozen = {
        id: string; source_type: string | null; source_time_entry_id: string | null; entry_date: string
        project_name: string | null; category: string | null; notes: string | null
        daily_rate: number; hourly_rate: number; hours_worked: number | null; is_full_day: boolean | null; total_pay: number
      }
      const frozenRows = (frozen ?? []) as unknown as Frozen[]
      const frozenById = new Map(frozenRows.filter(f => f.source_time_entry_id).map(f => [f.source_time_entry_id as string, f]))

      // Work days — same calculation and same "one diária per day" cap as the table.
      const calcs = ((ents ?? []) as unknown as Ent[]).map(e => {
        const f = frozenById.get(e.id)
        const rates = e.profile ?? e.worker
        const calc = calcEntryPay({
          clock_in: e.clock_in,
          clock_out: e.clock_out,
          hours_worked: f ? f.hours_worked : null,
          is_full_day: f ? f.is_full_day : e.is_full_day,
          daily_rate: f ? f.daily_rate : (rates?.daily_rate ?? null),
          hourly_rate: f ? f.hourly_rate : (rates?.hourly_rate ?? null),
        })
        return { e, paid: !!f, date: e.clock_in.slice(0, 10), calc }
      })
      const capInputs = calcs.map(c => ({
        c, personKey: 'person', date: c.date, payMode: c.calc.payMode,
        totalPay: c.calc.totalPay, overtimePay: c.calc.overtimePay,
      }))
      const caps = findDailyPayCaps(capInputs)

      const byDay = new Map<string, { amount: number; days: number; hours: number; daily: boolean; projects: Set<string>; paid: boolean }>()
      for (const ci of capInputs) {
        const { c } = ci
        const d = byDay.get(c.date) ?? { amount: 0, days: 0, hours: 0, daily: c.calc.payMode === 'daily', projects: new Set<string>(), paid: true }
        if (!caps.has(ci)) {
          d.amount += c.calc.totalPay + c.calc.overtimePay
          if (c.calc.payMode === 'daily') d.days += c.calc.fullDay ? 1 : 0.5
        }
        d.hours += c.calc.hoursWorked ?? 0
        if (c.e.project?.name) d.projects.add(c.e.project.name)
        d.paid = d.paid && c.paid
        byDay.set(c.date, d)
      }

      const out: Item[] = []
      byDay.forEach((d, date) => {
        const title = d.daily
          ? (d.days >= 1 ? t('admin.time.fullDay') : t('admin.time.halfDay'))
          : `${d.hours.toFixed(1)}h`
        out.push({ key: `w-${date}`, date, kind: 'work', title, detail: Array.from(d.projects).join(', '), amount: d.amount, paid: d.paid })
      })

      type Manual = { id: string; amount: number; compensation_date: string; category: string; description: string | null; project: { name: string } | null }
      for (const m of (manual ?? []) as unknown as Manual[]) {
        out.push({
          key: `m-${m.id}`, date: m.compensation_date, kind: 'manual',
          title: tx(CATEGORY[m.category] ?? 'Manual Pay'),
          detail: [m.description, m.project?.name].filter(Boolean).join(' · '),
          amount: Number(m.amount) || 0, paid: false,
        })
      }
      for (const f of frozenRows) {
        if (f.source_type === 'manual_compensation') {
          out.push({
            key: `fm-${f.id}`, date: f.entry_date, kind: 'manual',
            title: tx(CATEGORY[f.category ?? ''] ?? 'Manual Pay'),
            detail: [f.notes, f.project_name].filter(Boolean).join(' · '),
            amount: Number(f.total_pay) || 0, paid: true,
          })
        } else if (f.source_type === 'expense_reimbursement') {
          out.push({
            key: `fr-${f.id}`, date: f.entry_date, kind: 'reimb',
            title: tx('Reimbursement'),
            detail: [f.notes, f.project_name].filter(Boolean).join(' · '),
            amount: Number(f.total_pay) || 0, paid: true,
          })
        }
      }
      type Reimb = { id: string; amount: number; expense_date: string; description: string | null; project: { name: string } | null }
      for (const r of (reimb ?? []) as unknown as Reimb[]) {
        out.push({
          key: `r-${r.id}`, date: r.expense_date, kind: 'reimb',
          title: tx('Reimbursement'),
          detail: [r.description, r.project?.name].filter(Boolean).join(' · '),
          amount: Number(r.amount) || 0, paid: false,
        })
      }

      out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.kind.localeCompare(b.kind)))
      setItems(out)
    } finally {
      setLoading(false)
    }
  }, [companyId, personIds, startIso, endIso, startKey, endKey, t, tx])

  useEffect(() => { load() }, [load])

  const sums = useMemo(() => {
    const s = { total: 0, paid: 0, open: 0, work: 0, manual: 0, reimb: 0, days: 0 }
    for (const i of items) {
      s.total += i.amount
      if (i.paid) s.paid += i.amount; else s.open += i.amount
      s[i.kind] += i.amount
      if (i.kind === 'work') s.days++
    }
    return s
  }, [items])

  // Group the list by month ("setembro de 2026").
  const months = useMemo(() => {
    const m: { label: string; total: number; items: Item[] }[] = []
    for (const i of items) {
      const raw = new Date(i.date + 'T12:00:00').toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' })
      const label = raw.charAt(0).toUpperCase() + raw.slice(1)
      const last = m[m.length - 1]
      if (last && last.label === label) { last.items.push(i); last.total += i.amount } else m.push({ label, total: i.amount, items: [i] })
    }
    return m
  }, [items])

  const dayLabel = (d: string) =>
    new Date(d + 'T12:00:00').toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' })

  return (
    <div className="flex flex-col gap-4">
      <Card className="bg-brand/5 border-brand/20">
        <p className="text-xs text-secondary uppercase tracking-wide"><T s={"All payments"} /></p>
        <p className="text-lg font-bold text-primary mt-0.5">{personName}</p>
        {loading ? (
          <div className="h-9 mt-3 rounded-input bg-surface-elevated animate-pulse" />
        ) : (
          <>
            <p className="text-3xl font-bold text-primary tabular-nums mt-3">{fmt(sums.total)}</p>
            <p className="text-xs text-secondary mt-0.5"><T s={"Total in this period"} /> · {items.length} <T s={"payments"} /></p>
            <div className="grid grid-cols-2 gap-2 mt-4">
              <div className="rounded-input bg-surface px-3 py-2 border border-[var(--border)]">
                <p className="text-[11px] text-secondary"><T s={"Paid"} /></p>
                <p className="text-sm font-semibold text-green tabular-nums">{fmt(sums.paid)}</p>
              </div>
              <div className="rounded-input bg-surface px-3 py-2 border border-[var(--border)]">
                <p className="text-[11px] text-secondary"><T s={"Not paid yet"} /></p>
                <p className="text-sm font-semibold text-amber tabular-nums">{fmt(sums.open)}</p>
              </div>
            </div>
            {(sums.work !== 0 || sums.manual !== 0 || sums.reimb !== 0) && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs text-secondary">
                {sums.work !== 0 && <span><T s={"Days worked"} /> ({sums.days}): <b className="text-primary tabular-nums">{fmt(sums.work)}</b></span>}
                {sums.manual !== 0 && <span><T s={"Manual payments"} />: <b className="text-primary tabular-nums">{fmt(sums.manual)}</b></span>}
                {sums.reimb !== 0 && <span><T s={"Reimbursements"} />: <b className="text-primary tabular-nums">{fmt(sums.reimb)}</b></span>}
              </div>
            )}
          </>
        )}
      </Card>

      {loading ? (
        <Card padding="none"><SkeletonRows /></Card>
      ) : items.length === 0 ? (
        <Card><p className="text-sm text-secondary text-center py-6"><T s={"No payments for this person in this period."} /></p></Card>
      ) : (
        months.map(month => (
          <Card key={month.label} padding="none">
            <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-primary">{month.label}</h3>
              <span className="text-sm font-semibold text-primary tabular-nums">{fmt(month.total)}</span>
            </div>
            <ul className="divide-y divide-[var(--border)]">
              {month.items.map(i => (
                <li key={i.key} className="px-4 py-3 flex items-start gap-3">
                  <span className="w-14 shrink-0 text-xs text-secondary pt-0.5 tabular-nums">{dayLabel(i.date)}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-primary">
                      {i.title}
                      {i.kind === 'manual' && <span className="ml-1.5 text-[11px] font-normal text-tertiary"><T s={"Manual"} /></span>}
                    </p>
                    {i.detail && <p className="text-xs text-secondary mt-0.5 break-words">{i.detail}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`text-sm font-semibold tabular-nums ${i.amount < 0 ? 'text-danger' : 'text-primary'}`}>{fmt(i.amount)}</p>
                    <div className="mt-1">
                      {i.paid
                        ? <Badge variant="green"><T s={"Paid"} /></Badge>
                        : <Badge variant="amber"><T s={"Not paid yet"} /></Badge>}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}
    </div>
  )
}
