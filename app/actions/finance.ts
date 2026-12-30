'use server'

import { getCurrentUser } from '@/lib/auth/session'
import { appBaseUrl } from '@/lib/app-url'
import { paymentsEnabledFor, payoutFeeCents, invoiceFeeCents } from '@/lib/payments/config'
import { connectConfigured, createDashboardLink, createCheckout } from '@/lib/payments/stripe-connect'
import {
  db, newToken, toCents, nextNumber, settleInvoiceNumber, companyName, ensureAccountRow, findAccount, refreshAccount, onboardingUrl, accountReady,
  sendBatchTransfers, type PaymentAccountRow, type InvoiceRow,
} from '@/lib/payments/service'
import type { FinKey } from '@/lib/i18n/dict/finance'

type Err = { error: FinKey }
const ERR = (k: FinKey): Err => ({ error: k })

function admin() {
  const u = getCurrentUser()
  if (!u || u.role !== 'admin' || !u.company_id || !paymentsEnabledFor(u.company_id)) return null
  return u as typeof u & { company_id: string }
}

function stripeErr(err: unknown): Err {
  const m = String((err as Error)?.message ?? '')
  if (m === 'not_ready') return ERR('errNotReady')
  console.error('[finance]', err)
  return ERR('errStripe')
}

// ── Overview ───────────────────────────────────────────────────────────────

export interface ProjectMoney {
  projectId: string
  name: string
  contractedCents: number
  receivedCents: number
  toReceiveCents: number
  laborCents: number
  expensesCents: number
  profitCents: number
}

export async function getFinanceOverview() {
  const u = admin()
  if (!u) return null
  const c = u.company_id
  const d = db()
  const [inv, con, bat, projs, labor, exps, acct] = await Promise.all([
    d.from('invoices').select('project_id, status, amount_cents, fee_cents, paid_at').eq('company_id', c),
    d.from('contracts').select('project_id, total_cents, status').eq('company_id', c).eq('status', 'signed'),
    d.from('payout_batches').select('total_cents, fee_cents, status').eq('company_id', c).eq('status', 'paid'),
    d.from('projects').select('id, name').eq('company_id', c),
    d.from('payroll_period_entries').select('project_name, total_pay, overtime_pay').eq('company_id', c).range(0, 49999),
    d.from('expenses').select('project_id, amount, approval_status').eq('company_id', c).eq('expense_type', 'company').range(0, 49999),
    findAccount(c, 'company', c),
  ])
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0)
  let toReceive = 0, received = 0, receivedMonth = 0, fees = 0, open = 0
  const per = new Map<string, ProjectMoney>()
  const projName = new Map((projs.data ?? []).map(p => [p.id as string, p.name as string]))
  const row = (pid: string) => {
    let r = per.get(pid)
    if (!r) {
      r = { projectId: pid, name: projName.get(pid) ?? '—', contractedCents: 0, receivedCents: 0, toReceiveCents: 0, laborCents: 0, expensesCents: 0, profitCents: 0 }
      per.set(pid, r)
    }
    return r
  }
  for (const i of inv.data ?? []) {
    const a = Number(i.amount_cents)
    if (i.status === 'sent' || i.status === 'processing') { toReceive += a; open++ }
    if (i.status === 'paid') {
      received += a
      fees += Number(i.fee_cents)
      if (i.paid_at && new Date(i.paid_at as string) >= monthStart) receivedMonth += a
    }
    if (i.project_id) {
      const r = row(i.project_id as string)
      if (i.status === 'paid') r.receivedCents += a
      if (i.status === 'sent' || i.status === 'processing') r.toReceiveCents += a
    }
  }
  for (const k of con.data ?? []) if (k.project_id) row(k.project_id as string).contractedCents += Number(k.total_cents)
  let paidCrew = 0
  for (const b of bat.data ?? []) { paidCrew += Number(b.total_cents); fees += Number(b.fee_cents) }

  // Costs only for jobs that already have money in Finance.
  const byName = new Map(Array.from(per.values()).map(r => [r.name, r]))
  for (const e of labor.data ?? []) {
    const r = e.project_name ? byName.get(e.project_name as string) : undefined
    if (r) r.laborCents += toCents(Number(e.total_pay) + Number(e.overtime_pay))
  }
  for (const e of exps.data ?? []) {
    if (e.approval_status === 'rejected' || !e.project_id) continue
    const r = per.get(e.project_id as string)
    if (r) r.expensesCents += toCents(Number(e.amount))
  }
  const projects = Array.from(per.values()).map(r => ({ ...r, profitCents: r.receivedCents - r.laborCents - r.expensesCents }))
    .sort((a, b) => b.contractedCents + b.receivedCents - (a.contractedCents + a.receivedCents))

  return {
    toReceiveCents: toReceive, receivedCents: received, receivedMonthCents: receivedMonth, paidCrewCents: paidCrew, feesCents: fees,
    openInvoices: open, projects, stripeReady: accountReady(acct), configured: connectConfigured(),
  }
}

// ── Contracts ──────────────────────────────────────────────────────────────

export interface StageInput { label: string; percent: number }

export async function listContracts() {
  const u = admin()
  if (!u) return null
  const d = db()
  const [con, projs] = await Promise.all([
    d.from('contracts').select('*, project:project_id(name)').eq('company_id', u.company_id).order('created_at', { ascending: false }),
    d.from('projects').select('id, name, client_name, client_email').eq('company_id', u.company_id).order('name'),
  ])
  return { contracts: con.data ?? [], projects: projs.data ?? [], base: appBaseUrl() }
}

function buildStages(totalCents: number, stages: StageInput[]) {
  const clean = stages.map(s => ({ label: String(s.label ?? '').trim().slice(0, 80), percent: Number(s.percent) }))
    .filter(s => s.label && s.percent > 0)
  const sum = clean.reduce((a, s) => a + s.percent, 0)
  if (clean.length === 0 || Math.abs(sum - 100) > 0.01) return null
  let used = 0
  return clean.map((s, i) => {
    const amount = i === clean.length - 1 ? totalCents - used : Math.round((totalCents * s.percent) / 100)
    used += amount
    return { label: s.label, percent: s.percent, amount_cents: amount }
  })
}

export async function saveContract(input: {
  id?: string | null
  projectId: string | null
  title: string
  body: string
  totalUsd: number
  clientName: string
  clientEmail: string
  stages: StageInput[]
  send: boolean
}): Promise<Err | { ok: true; id: string; token: string }> {
  const u = admin()
  if (!u) return ERR('errGeneric')
  const title = input.title.trim().slice(0, 200)
  if (!title) return ERR('errTitle')
  const total = toCents(Number(input.totalUsd))
  if (!(total > 0)) return ERR('errAmount')
  const milestones = buildStages(total, input.stages)
  if (!milestones) return ERR('stagesMustSum')
  let projectId: string | null = input.projectId || null
  if (projectId) {
    const { data: p } = await db().from('projects').select('id').eq('id', projectId).eq('company_id', u.company_id).maybeSingle()
    if (!p) projectId = null
  }
  const fields = {
    project_id: projectId,
    title,
    body: input.body.slice(0, 20000),
    total_cents: total,
    milestones,
    client_name: input.clientName.trim().slice(0, 200) || null,
    client_email: input.clientEmail.trim().toLowerCase().slice(0, 200) || null,
    ...(input.send ? { status: 'sent', sent_at: new Date().toISOString(), company_signer_name: u.full_name, company_signed_at: new Date().toISOString() } : {}),
  }
  if (input.id) {
    const { data, error } = await db().from('contracts').update(fields).eq('id', input.id).eq('company_id', u.company_id).eq('status', 'draft')
      .select('id, public_token').maybeSingle()
    if (error || !data) return ERR('errGeneric')
    return { ok: true, id: data.id as string, token: data.public_token as string }
  }
  const { data, error } = await db().from('contracts').insert({
    ...fields,
    company_id: u.company_id,
    number: await nextNumber('contracts', u.company_id),
    public_token: newToken(),
    created_by: u.id,
  }).select('id, public_token').single()
  if (error || !data) return ERR('errGeneric')
  return { ok: true, id: data.id as string, token: data.public_token as string }
}

export async function voidContract(id: string) {
  const u = admin()
  if (!u) return ERR('errGeneric')
  await db().from('contracts').update({ status: 'void' }).eq('id', id).eq('company_id', u.company_id).in('status', ['draft', 'sent'])
  return { ok: true as const }
}

export async function deleteContractDraft(id: string) {
  const u = admin()
  if (!u) return ERR('errGeneric')
  await db().from('contracts').delete().eq('id', id).eq('company_id', u.company_id).eq('status', 'draft')
  return { ok: true as const }
}

// ── Invoices ───────────────────────────────────────────────────────────────

export async function listInvoices() {
  const u = admin()
  if (!u) return null
  const d = db()
  const [inv, projs, cos, contracts] = await Promise.all([
    d.from('invoices').select('*, project:project_id(name)').eq('company_id', u.company_id).order('created_at', { ascending: false }),
    d.from('projects').select('id, name, client_name, client_email').eq('company_id', u.company_id).order('name'),
    d.from('change_orders').select('id, project_id, title, amount').eq('company_id', u.company_id).eq('status', 'approved'),
    d.from('contracts').select('id, milestones').eq('company_id', u.company_id),
  ])
  const invoiced = new Set((inv.data ?? []).filter(i => i.change_order_id && i.status !== 'void').map(i => i.change_order_id as string))
  const stagesOf = new Map((contracts.data ?? []).map(c => [c.id as string, ((c.milestones as unknown[]) ?? []).length]))
  return {
    companyName: await companyName(u.company_id),
    invoices: (inv.data ?? []).map(i => ({ ...i, stage_count: i.contract_id ? stagesOf.get(i.contract_id as string) ?? 0 : 0 })),
    projects: projs.data ?? [],
    changeOrders: (cos.data ?? []).filter(c => !invoiced.has(c.id as string)),
    base: appBaseUrl(),
  }
}

export async function previewInvoiceFee(amountUsd: number) {
  const cents = toCents(Number(amountUsd) || 0)
  if (cents <= 0) return { ach: 0, card: 0 }
  return { ach: invoiceFeeCents(cents, 'ach'), card: invoiceFeeCents(cents, 'card') }
}

export async function saveInvoice(input: {
  /** A draft being edited. Sent invoices never change. */
  id?: string | null
  projectId: string | null
  changeOrderId: string | null
  title: string
  amountUsd: number
  dueDate: string | null
  notes: string
  clientName: string
  clientEmail: string
  send: boolean
}): Promise<Err | { ok: true; id: string; token: string; number: number }> {
  const u = admin()
  if (!u) return ERR('errGeneric')
  const title = input.title.trim().slice(0, 200)
  if (!title) return ERR('errTitle')
  const amount = toCents(Number(input.amountUsd))
  if (!(amount > 0)) return ERR('errAmount')
  let projectId: string | null = input.projectId || null
  if (projectId) {
    const { data: p } = await db().from('projects').select('id').eq('id', projectId).eq('company_id', u.company_id).maybeSingle()
    if (!p) projectId = null
  }
  let changeOrderId: string | null = input.changeOrderId || null
  if (changeOrderId) {
    const { data: co } = await db().from('change_orders').select('id').eq('id', changeOrderId).eq('company_id', u.company_id).eq('status', 'approved').maybeSingle()
    if (!co) changeOrderId = null
  }
  if (changeOrderId) {
    // Another tab or phone may have billed this change order already.
    let q = db().from('invoices').select('id').eq('company_id', u.company_id).eq('change_order_id', changeOrderId).neq('status', 'void')
    if (input.id) q = q.neq('id', input.id)
    const { data: billed } = await q.limit(1)
    if (billed?.length) return ERR('errAlreadyBilled')
  }
  const now = new Date().toISOString()
  const fields = {
    project_id: projectId,
    change_order_id: changeOrderId,
    title,
    notes: input.notes.trim().slice(0, 4000) || null,
    amount_cents: amount,
    due_date: /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate ?? '') ? input.dueDate : null,
    client_name: input.clientName.trim().slice(0, 200) || null,
    client_email: input.clientEmail.trim().toLowerCase().slice(0, 200) || null,
    ...(input.send ? { status: 'sent', sent_at: now } : {}),
  }
  if (input.id) {
    const { data: cur } = await db().from('invoices').select('contract_id, amount_cents').eq('id', input.id).eq('company_id', u.company_id).eq('status', 'draft').maybeSingle()
    if (!cur) return ERR('errGeneric')
    // A contract stage keeps the amount the client signed.
    if (cur.contract_id) fields.amount_cents = Number(cur.amount_cents)
    const { data, error } = await db().from('invoices').update(fields).eq('id', input.id).eq('company_id', u.company_id).eq('status', 'draft')
      .select('id, public_token, number').maybeSingle()
    if (error || !data) return ERR('errGeneric')
    return { ok: true, id: data.id as string, token: data.public_token as string, number: Number(data.number) }
  }
  const { data, error } = await db().from('invoices').insert({
    ...fields,
    company_id: u.company_id,
    number: await nextNumber('invoices', u.company_id),
    public_token: newToken(),
    created_by: u.id,
  }).select('id, public_token, number').single()
  if (error || !data) return ERR('errGeneric')
  const number = await settleInvoiceNumber(u.company_id, data.id as string, Number(data.number))
  return { ok: true, id: data.id as string, token: data.public_token as string, number }
}

export async function sendInvoice(id: string) {
  const u = admin()
  if (!u) return ERR('errGeneric')
  await db().from('invoices').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', id).eq('company_id', u.company_id).eq('status', 'draft')
  return { ok: true as const }
}

export async function voidInvoice(id: string) {
  const u = admin()
  if (!u) return ERR('errGeneric')
  await db().from('invoices').update({ status: 'void' }).eq('id', id).eq('company_id', u.company_id).in('status', ['draft', 'sent'])
  return { ok: true as const }
}

export async function markInvoicePaidOutside(id: string, note: string) {
  const u = admin()
  if (!u) return ERR('errGeneric')
  await db().from('invoices').update({
    status: 'paid', paid_at: new Date().toISOString(), paid_method: 'outside', outside_note: note.trim().slice(0, 300) || null, fee_cents: 0,
  }).eq('id', id).eq('company_id', u.company_id).in('status', ['draft', 'sent'])
  return { ok: true as const }
}

// ── Set up (company Stripe account) ─────────────────────────────────────────

export async function getSetup() {
  const u = admin()
  if (!u) return null
  let acct: PaymentAccountRow | null = await findAccount(u.company_id, 'company', u.company_id)
  if (acct?.stripe_account_id && connectConfigured()) {
    try { acct = await refreshAccount(acct) } catch { /* show the last known state */ }
  }
  return {
    configured: connectConfigured(),
    started: !!acct?.stripe_account_id,
    ready: accountReady(acct),
  }
}

export async function startCompanyOnboarding(): Promise<Err | { url: string }> {
  const u = admin()
  if (!u) return ERR('errGeneric')
  if (!connectConfigured()) return ERR('notConfigured')
  try {
    const { data: co } = await db().from('companies').select('name').eq('id', u.company_id).maybeSingle()
    const row = await ensureAccountRow(u.company_id, 'company', u.company_id, (co?.name as string) ?? null)
    const base = appBaseUrl()
    return { url: await onboardingUrl(row, u.email, `${base}/admin/finance?tab=setup&stripe=return`, `${base}/admin/finance?tab=setup&stripe=refresh`) }
  } catch (err) {
    return stripeErr(err)
  }
}

export async function companyDashboardUrl(): Promise<Err | { url: string }> {
  const u = admin()
  if (!u) return ERR('errGeneric')
  const acct = await findAccount(u.company_id, 'company', u.company_id)
  if (!acct?.stripe_account_id) return ERR('errNotReady')
  try {
    return { url: (await createDashboardLink(acct.stripe_account_id)).url }
  } catch (err) {
    return stripeErr(err)
  }
}

// ── Pay the crew ───────────────────────────────────────────────────────────

export async function listPayPeriods() {
  const u = admin()
  if (!u) return null
  const d = db()
  const [periods, batches] = await Promise.all([
    d.from('payroll_periods').select('id, period_start, period_end, grand_total').eq('company_id', u.company_id).order('period_start', { ascending: false }).limit(52),
    d.from('payout_batches').select('*, items:payout_items(id, person_name, amount_cents, status, error)').eq('company_id', u.company_id)
      .neq('status', 'canceled').order('created_at', { ascending: false }).limit(50),
  ])
  return { periods: periods.data ?? [], batches: batches.data ?? [], configured: connectConfigured() }
}

export interface PayoutPerson {
  key: string
  personType: 'employee' | 'worker'
  personId: string
  name: string
  amountCents: number
  bank: 'ready' | 'pending' | 'missing'
  state: 'open' | 'paid' | 'in_progress'
}

async function periodPeople(companyId: string, periodId: string): Promise<PayoutPerson[] | null> {
  const d = db()
  const { data: period } = await d.from('payroll_periods').select('id').eq('id', periodId).eq('company_id', companyId).maybeSingle()
  if (!period) return null
  const [{ data: entries }, { data: accts }, { data: taken }] = await Promise.all([
    d.from('payroll_period_entries').select('person_type, person_id, person_name, total_pay, overtime_pay').eq('payroll_period_id', periodId).eq('company_id', companyId).range(0, 49999),
    d.from('payment_accounts').select('owner_type, owner_id, stripe_account_id, charges_enabled').eq('company_id', companyId).in('owner_type', ['employee', 'worker']),
    d.from('payout_items').select('person_type, person_id, status, batch:batch_id!inner(status, payroll_period_id)').eq('company_id', companyId).eq('batch.payroll_period_id', periodId),
  ])
  const sums = new Map<string, PayoutPerson>()
  for (const e of entries ?? []) {
    const key = `${e.person_type}:${e.person_id}`
    let p = sums.get(key)
    if (!p) {
      p = { key, personType: e.person_type as 'employee' | 'worker', personId: e.person_id as string, name: e.person_name as string, amountCents: 0, bank: 'missing', state: 'open' }
      sums.set(key, p)
    }
    p.amountCents += toCents(Number(e.total_pay) + Number(e.overtime_pay))
  }
  const acctOf = new Map((accts ?? []).map(a => [`${a.owner_type}:${a.owner_id}`, a]))
  const takenOf = new Map<string, string>()
  for (const t of taken ?? []) {
    const b = t.batch as unknown as { status: string } | null
    if (!b || b.status === 'canceled' || b.status === 'failed') continue
    const k = `${t.person_type}:${t.person_id}`
    takenOf.set(k, t.status === 'paid' ? 'paid' : 'in_progress')
  }
  return Array.from(sums.values()).filter(p => p.amountCents > 0).map(p => {
    const a = acctOf.get(p.key)
    return {
      ...p,
      bank: a?.charges_enabled ? 'ready' : a?.stripe_account_id ? 'pending' : 'missing',
      state: (takenOf.get(p.key) as PayoutPerson['state'] | undefined) ?? 'open',
    } as PayoutPerson
  }).sort((a, b) => a.name.localeCompare(b.name))
}

export async function previewPayout(periodId: string) {
  const u = admin()
  if (!u) return null
  const people = await periodPeople(u.company_id, periodId)
  if (!people) return null
  return { people, perPersonFee: payoutFeeCents(0, 1) }
}

export async function payoutFee(totalCents: number, people: number) {
  return payoutFeeCents(Math.max(0, Math.round(totalCents)), Math.max(0, Math.round(people)))
}

export async function createPayout(periodId: string, keys: string[]): Promise<Err | { url: string }> {
  const u = admin()
  if (!u) return ERR('errGeneric')
  if (!connectConfigured()) return ERR('notConfigured')
  const people = await periodPeople(u.company_id, periodId)
  if (!people) return ERR('errGeneric')
  const want = new Set(keys)
  const chosen = people.filter(p => want.has(p.key) && p.bank === 'ready' && p.state === 'open')
  if (chosen.length === 0) return ERR('nothingToPay')
  const d = db()
  const { data: period } = await d.from('payroll_periods').select('period_start, period_end').eq('id', periodId).single()
  const total = chosen.reduce((s, p) => s + p.amountCents, 0)
  const fee = payoutFeeCents(total, chosen.length)
  const { data: batch, error } = await d.from('payout_batches').insert({
    company_id: u.company_id, payroll_period_id: periodId, period_start: period?.period_start, period_end: period?.period_end,
    status: 'funding', total_cents: total, fee_cents: fee, created_by: u.id,
  }).select('id').single()
  if (error || !batch) return ERR('errGeneric')
  const accounts = await Promise.all(chosen.map(p => findAccount(u.company_id, p.personType, p.personId)))
  await d.from('payout_items').insert(chosen.map((p, i) => ({
    batch_id: batch.id, company_id: u.company_id, person_type: p.personType, person_id: p.personId, person_name: p.name,
    amount_cents: p.amountCents, payment_account_id: accounts.at(i)?.id ?? null,
  })))
  try {
    const base = appBaseUrl()
    const session = await createCheckout({
      name: `Orbit · crew pay ${period?.period_start ?? ''} – ${period?.period_end ?? ''} (${chosen.length})`,
      amountCents: total + fee,
      method: 'ach',
      email: u.email,
      successUrl: `${base}/admin/finance?tab=pay&paid=1`,
      cancelUrl: `${base}/admin/finance?tab=pay`,
      metadata: { orbit_kind: 'payout_batch', orbit_batch_id: batch.id as string, orbit_company_id: u.company_id },
      transferGroup: batch.id as string,
      idempotencyKey: `orbit-batch-${batch.id}`,
    })
    await d.from('payout_batches').update({ stripe_session_id: session.id }).eq('id', batch.id)
    if (!session.url) return ERR('errStripe')
    return { url: session.url }
  } catch (err) {
    await d.from('payout_batches').update({ status: 'canceled', last_error: String((err as Error).message).slice(0, 300) }).eq('id', batch.id)
    return stripeErr(err)
  }
}

export async function continuePayoutUrl(batchId: string): Promise<Err | { url: string }> {
  const u = admin()
  if (!u) return ERR('errGeneric')
  const { data: b } = await db().from('payout_batches').select('stripe_session_id, status').eq('id', batchId).eq('company_id', u.company_id).maybeSingle()
  if (!b?.stripe_session_id || b.status !== 'funding') return ERR('errGeneric')
  try {
    const { getCheckout } = await import('@/lib/payments/stripe-connect')
    const s = await getCheckout(b.stripe_session_id as string)
    if (!s.url) return ERR('errStripe')
    return { url: s.url }
  } catch (err) {
    return stripeErr(err)
  }
}

export async function cancelPayout(batchId: string) {
  const u = admin()
  if (!u) return ERR('errGeneric')
  await db().from('payout_batches').update({ status: 'canceled' }).eq('id', batchId).eq('company_id', u.company_id).eq('status', 'funding')
  return { ok: true as const }
}

export async function retryPayout(batchId: string) {
  const u = admin()
  if (!u) return ERR('errGeneric')
  const { data: b } = await db().from('payout_batches').select('id').eq('id', batchId).eq('company_id', u.company_id).maybeSingle()
  if (!b) return ERR('errGeneric')
  try {
    return { ok: true as const, ...(await sendBatchTransfers(batchId)) }
  } catch (err) {
    return stripeErr(err)
  }
}

/** Link a person opens to add their bank (works without a login). */
export async function personBankLink(personType: 'employee' | 'worker', personId: string, name: string): Promise<Err | { url: string }> {
  const u = admin()
  if (!u) return ERR('errGeneric')
  const table = personType === 'employee' ? 'profiles' : 'workers'
  const { data: p } = await db().from(table).select('id').eq('id', personId).eq('company_id', u.company_id).maybeSingle()
  if (!p) return ERR('errGeneric')
  const row = await ensureAccountRow(u.company_id, personType, personId, name)
  return { url: `${appBaseUrl()}/get-paid/${row.onboard_token}` }
}

// ── Employee: receive through Orbit ─────────────────────────────────────────

async function myProfileId(): Promise<{ id: string; companyId: string; name: string; email: string } | null> {
  const u = getCurrentUser()
  if (!u || u.role !== 'employee' || !u.company_id || !paymentsEnabledFor(u.company_id)) return null
  return { id: u.id, companyId: u.company_id, name: u.full_name, email: u.email }
}

export async function getMyPayouts() {
  const me = await myProfileId()
  if (!me) return null
  let acct = await findAccount(me.companyId, 'employee', me.id)
  if (acct?.stripe_account_id && !acct.charges_enabled && connectConfigured()) {
    try { acct = await refreshAccount(acct) } catch { /* last known */ }
  }
  const { data: items } = await db().from('payout_items').select('id, amount_cents, status, paid_at, created_at, batch:batch_id(period_start, period_end)')
    .eq('company_id', me.companyId).eq('person_type', 'employee').eq('person_id', me.id).eq('status', 'paid')
    .order('paid_at', { ascending: false }).limit(24)
  return {
    configured: connectConfigured(),
    bank: (acct?.charges_enabled ? 'ready' : acct?.stripe_account_id ? 'pending' : 'missing') as 'ready' | 'pending' | 'missing',
    items: items ?? [],
  }
}

export async function startMyOnboarding(): Promise<Err | { url: string }> {
  const me = await myProfileId()
  if (!me) return ERR('errGeneric')
  if (!connectConfigured()) return ERR('notConfigured')
  try {
    const row = await ensureAccountRow(me.companyId, 'employee', me.id, me.name)
    const base = appBaseUrl()
    return { url: await onboardingUrl(row, me.email, `${base}/pagamento?stripe=return`, `${base}/pagamento?stripe=refresh`) }
  } catch (err) {
    return stripeErr(err)
  }
}

// ── Client portal ──────────────────────────────────────────────────────────

export async function getClientFinance() {
  const u = getCurrentUser()
  if (!u || u.role !== 'client' || !u.company_id || !paymentsEnabledFor(u.company_id)) return null
  const email = u.email.trim().toLowerCase()
  const d = db()
  const [con, inv] = await Promise.all([
    d.from('contracts').select('id, number, title, total_cents, status, public_token, sent_at, client_signed_at, client_signed_name, project:project_id(name)')
      .eq('company_id', u.company_id).eq('client_email', email).in('status', ['sent', 'signed']).order('created_at', { ascending: false }),
    d.from('invoices').select('id, number, title, amount_cents, status, public_token, due_date, paid_at, project:project_id(name)')
      .eq('company_id', u.company_id).eq('client_email', email).in('status', ['sent', 'processing', 'paid']).order('created_at', { ascending: false }),
  ])
  return { contracts: con.data ?? [], invoices: (inv.data ?? []) as unknown as (Pick<InvoiceRow, 'id' | 'number' | 'title' | 'amount_cents' | 'status' | 'public_token' | 'due_date' | 'paid_at'> & { project: { name: string } | null })[] }
}
