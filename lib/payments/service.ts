import 'server-only'
import { randomBytes, createHash } from 'crypto'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { notifyProfiles } from '@/lib/push'
import {
  connectConfigured, createAccount, getAccount, createOnboardingLink, createCheckout, getPaymentIntent, createTransfer,
  type ConnectAccount,
} from './stripe-connect'
import { invoiceFeeCents, type PayMethod } from './config'

// Shared server logic for Finance. Every caller has already checked who the
// user is (or holds a public token); this file only touches the rows it is
// handed, always scoped by company.

export const db = () => createServiceRoleClient()

export function newToken(): string {
  return randomBytes(24).toString('base64url')
}

export const toCents = (usd: number) => Math.round(usd * 100)

export type OwnerType = 'company' | 'employee' | 'worker'

export interface PaymentAccountRow {
  id: string
  company_id: string
  owner_type: OwnerType
  owner_id: string
  owner_name: string | null
  stripe_account_id: string | null
  charges_enabled: boolean
  payouts_enabled: boolean
  details_submitted: boolean
  onboard_token: string | null
}

/** Ready to receive money: Stripe finished checking the account. */
export function accountReady(a: Pick<PaymentAccountRow, 'charges_enabled'> | null | undefined): boolean {
  return !!a?.charges_enabled
}

export async function findAccount(companyId: string, ownerType: OwnerType, ownerId: string): Promise<PaymentAccountRow | null> {
  const { data } = await db().from('payment_accounts').select('*')
    .eq('company_id', companyId).eq('owner_type', ownerType).eq('owner_id', ownerId).maybeSingle()
  return (data as PaymentAccountRow | null) ?? null
}

/** The company finished its Stripe setup, so its clients can pay online. */
export async function canPayOnline(companyId: string): Promise<boolean> {
  return connectConfigured() && accountReady(await findAccount(companyId, 'company', companyId))
}

export async function ensureAccountRow(companyId: string, ownerType: OwnerType, ownerId: string, ownerName: string | null): Promise<PaymentAccountRow> {
  const existing = await findAccount(companyId, ownerType, ownerId)
  if (existing) {
    if (!existing.onboard_token) {
      const token = newToken()
      await db().from('payment_accounts').update({ onboard_token: token }).eq('id', existing.id)
      existing.onboard_token = token
    }
    return existing
  }
  const { data, error } = await db().from('payment_accounts').insert({
    company_id: companyId, owner_type: ownerType, owner_id: ownerId, owner_name: ownerName, onboard_token: newToken(),
  }).select('*').single()
  if (error || !data) {
    // Created by a parallel request.
    const again = await findAccount(companyId, ownerType, ownerId)
    if (again) return again
    throw new Error(error?.message ?? 'Could not create the payment account.')
  }
  return data as PaymentAccountRow
}

function flags(acct: ConnectAccount) {
  return {
    charges_enabled: acct.capabilities?.transfers === 'active',
    payouts_enabled: !!acct.payouts_enabled,
    details_submitted: !!acct.details_submitted,
  }
}

/** Re-reads the account from Stripe and saves whether it can receive money. */
export async function refreshAccount(row: PaymentAccountRow): Promise<PaymentAccountRow> {
  if (!row.stripe_account_id) return row
  const acct = await getAccount(row.stripe_account_id)
  const f = flags(acct)
  await db().from('payment_accounts').update(f).eq('id', row.id)
  return { ...row, ...f }
}

export async function updateAccountFromStripe(acct: ConnectAccount) {
  await db().from('payment_accounts').update(flags(acct)).eq('stripe_account_id', acct.id)
}

/** Link to Stripe's screens where the bank and ID are filled in (creates the Stripe account the first time). */
export async function onboardingUrl(row: PaymentAccountRow, email: string | null, returnUrl: string, refreshUrl: string): Promise<string> {
  let accountId = row.stripe_account_id
  if (!accountId) {
    const acct = await createAccount({
      email,
      individual: row.owner_type !== 'company',
      metadata: { orbit_company_id: row.company_id, orbit_owner_type: row.owner_type, orbit_owner_id: row.owner_id },
    })
    accountId = acct.id
    await db().from('payment_accounts').update({ stripe_account_id: accountId, ...flags(acct) }).eq('id', row.id)
  }
  const link = await createOnboardingLink(accountId, refreshUrl, returnUrl)
  return link.url
}

export function contractHash(c: { title: string; body: string; total_cents: number; milestones: unknown }): string {
  return createHash('sha256').update(JSON.stringify([c.title, c.body, c.total_cents, c.milestones])).digest('hex')
}

export async function nextNumber(table: 'contracts' | 'invoices', companyId: string): Promise<number> {
  const { data } = await db().from(table).select('number').eq('company_id', companyId).order('number', { ascending: false }).limit(1)
  return ((data?.[0]?.number as number | undefined) ?? 0) + 1
}

/** Two invoices created at the same moment get the same number: the later one moves to the next free number. */
export async function settleInvoiceNumber(companyId: string, id: string, number: number): Promise<number> {
  let n = number
  for (let i = 0; i < 8; i++) {
    const { data } = await db().from('invoices').select('id').eq('company_id', companyId).eq('number', n)
      .order('created_at', { ascending: true }).order('id', { ascending: true }).limit(1)
    if (!data?.length || data[0].id === id) return n
    n = await nextNumber('invoices', companyId)
    await db().from('invoices').update({ number: n }).eq('id', id)
  }
  return n
}

/** Time zone of the company (Settings), for dates printed on the server. */
export async function companyTimeZone(companyId: string): Promise<string> {
  const { data } = await db().from('company_document_settings').select('timezone').eq('company_id', companyId).maybeSingle()
  const tz = (data?.timezone as string | undefined) || 'America/New_York'
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz } catch { return 'America/New_York' }
}

export async function companyAdmins(companyId: string) {
  const { data } = await db().from('profiles').select('id, language').eq('company_id', companyId).eq('role', 'admin')
  return (data ?? []) as { id: string; language: string | null }[]
}

export async function companyName(companyId: string): Promise<string> {
  const { data } = await db().from('companies').select('name').eq('id', companyId).maybeSingle()
  return (data?.name as string | undefined) ?? ''
}

const MSG = {
  signed: {
    en: (n: string, title: string) => ({ title: 'Contract signed', body: `${n} signed "${title}".` }),
    pt: (n: string, title: string) => ({ title: 'Contrato assinado', body: `${n} assinou "${title}".` }),
    es: (n: string, title: string) => ({ title: 'Contrato firmado', body: `${n} firmó "${title}".` }),
  },
  paid: {
    en: (amt: string, title: string) => ({ title: 'Payment received', body: `${amt} — ${title}` }),
    pt: (amt: string, title: string) => ({ title: 'Pagamento recebido', body: `${amt} — ${title}` }),
    es: (amt: string, title: string) => ({ title: 'Pago recibido', body: `${amt} — ${title}` }),
  },
}

const usd = (c: number) => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })

export async function notifyContractSigned(companyId: string, signer: string, title: string) {
  try {
    await notifyProfiles(await companyAdmins(companyId), lang => ({ ...MSG.signed[lang](signer, title), url: '/admin/finance?tab=contracts' }))
  } catch { /* a notification never blocks the signature */ }
}

async function notifyInvoicePaid(companyId: string, cents: number, title: string) {
  try {
    await notifyProfiles(await companyAdmins(companyId), lang => ({ ...MSG.paid[lang](usd(cents), title), url: '/admin/finance?tab=invoices' }))
  } catch { /* never blocks */ }
}

// ── Invoices ────────────────────────────────────────────────────────────────

export interface InvoiceRow {
  id: string
  company_id: string
  project_id: string | null
  contract_id: string | null
  change_order_id: string | null
  milestone_index: number | null
  number: number
  title: string
  notes: string | null
  amount_cents: number
  due_date: string | null
  client_name: string | null
  client_email: string | null
  status: 'draft' | 'sent' | 'processing' | 'paid' | 'void'
  public_token: string
  sent_at: string | null
  paid_at: string | null
  paid_method: 'card' | 'ach' | 'outside' | null
  outside_note: string | null
  last_error: string | null
  stripe_session_id: string | null
  fee_cents: number
  created_at: string
}

/** Opens Stripe's payment page for an invoice. The money goes to the company's account. */
export async function invoiceCheckoutUrl(inv: InvoiceRow, method: PayMethod, baseUrl: string): Promise<string> {
  if (inv.status !== 'sent') throw new Error('This invoice cannot be paid now.')
  const acct = await findAccount(inv.company_id, 'company', inv.company_id)
  if (!acct?.stripe_account_id || !accountReady(acct)) throw new Error('not_ready')
  const fee = invoiceFeeCents(Number(inv.amount_cents), method)
  const name = `${await companyName(inv.company_id)} · #${inv.number} ${inv.title}`
  const session = await createCheckout({
    name,
    amountCents: Number(inv.amount_cents),
    method,
    email: inv.client_email,
    successUrl: `${baseUrl}/pay/${inv.public_token}?done=1`,
    cancelUrl: `${baseUrl}/pay/${inv.public_token}`,
    metadata: { orbit_kind: 'invoice', orbit_invoice_id: inv.id, orbit_company_id: inv.company_id, orbit_method: method },
    destination: acct.stripe_account_id,
    feeCents: fee,
  })
  await db().from('invoices').update({ stripe_session_id: session.id, fee_cents: fee, last_error: null }).eq('id', inv.id)
  if (!session.url) throw new Error('Stripe did not return a payment page.')
  return session.url
}

export async function invoiceProcessing(invoiceId: string, paymentIntent: string | null, method: PayMethod) {
  await db().from('invoices').update({ status: 'processing', paid_method: method, stripe_payment_intent: paymentIntent })
    .eq('id', invoiceId).in('status', ['sent', 'processing'])
}

export async function invoicePaid(invoiceId: string, paymentIntent: string | null, method: PayMethod) {
  const { data } = await db().from('invoices').update({
    status: 'paid', paid_at: new Date().toISOString(), paid_method: method, stripe_payment_intent: paymentIntent, last_error: null,
  }).eq('id', invoiceId).in('status', ['sent', 'processing']).select('company_id, amount_cents, title').maybeSingle()
  if (data) await notifyInvoicePaid(data.company_id as string, Number(data.amount_cents), data.title as string)
}

export async function invoiceFailed(invoiceId: string, reason: string) {
  await db().from('invoices').update({ status: 'sent', paid_method: null, last_error: reason.slice(0, 300) })
    .eq('id', invoiceId).in('status', ['processing'])
}

/** After a contract is signed: one draft invoice per stage; the first one is sent right away. */
export async function createStageInvoices(contractId: string) {
  const { data: c } = await db().from('contracts').select('*').eq('id', contractId).maybeSingle()
  if (!c) return
  const { count } = await db().from('invoices').select('id', { count: 'exact', head: true }).eq('contract_id', contractId)
  if ((count ?? 0) > 0) return
  const stages = (c.milestones as { label: string; amount_cents: number }[]) ?? []
  let number = await nextNumber('invoices', c.company_id)
  const now = new Date().toISOString()
  const rows = stages.filter(s => Number(s.amount_cents) > 0).map((s, i) => ({
    company_id: c.company_id,
    project_id: c.project_id,
    contract_id: c.id,
    milestone_index: i,
    number: number++,
    title: `${c.title} — ${s.label}`,
    amount_cents: Number(s.amount_cents),
    client_name: c.client_name,
    client_email: c.client_email,
    status: i === 0 ? 'sent' : 'draft',
    sent_at: i === 0 ? now : null,
    public_token: newToken(),
    created_by: c.created_by,
  }))
  if (rows.length) await db().from('invoices').insert(rows)
}

// ── Crew payments ───────────────────────────────────────────────────────────

/** The company's bank payment cleared: send each person their share. */
export async function payoutFunded(batchId: string, paymentIntent: string | null) {
  let charge: string | null = null
  if (paymentIntent) {
    try { charge = (await getPaymentIntent(paymentIntent)).latest_charge } catch { /* transfers still go without it */ }
  }
  await db().from('payout_batches').update({
    status: 'paid', paid_at: new Date().toISOString(), stripe_payment_intent: paymentIntent, stripe_charge_id: charge, last_error: null,
  }).eq('id', batchId).in('status', ['funding', 'processing'])
  await sendBatchTransfers(batchId)
}

export async function sendBatchTransfers(batchId: string): Promise<{ sent: number; failed: number }> {
  const { data: batch } = await db().from('payout_batches').select('*').eq('id', batchId).maybeSingle()
  if (!batch || batch.status !== 'paid') return { sent: 0, failed: 0 }
  const { data: items } = await db().from('payout_items').select('*, account:payment_account_id(stripe_account_id, charges_enabled)')
    .eq('batch_id', batchId).in('status', ['pending', 'failed'])
  let sent = 0, failed = 0
  for (const it of items ?? []) {
    const acct = it.account as { stripe_account_id: string | null; charges_enabled: boolean } | null
    if (!acct?.stripe_account_id) {
      await db().from('payout_items').update({ status: 'failed', error: 'no_account' }).eq('id', it.id)
      failed++
      continue
    }
    try {
      const tr = await createTransfer({
        amountCents: Number(it.amount_cents),
        destination: acct.stripe_account_id,
        sourceTransaction: batch.stripe_charge_id as string | null,
        transferGroup: batchId,
        metadata: { orbit_batch_id: batchId, orbit_item_id: it.id as string },
        idempotencyKey: `orbit-payout-${it.id}`,
      })
      await db().from('payout_items').update({ status: 'paid', stripe_transfer_id: tr.id, error: null, paid_at: new Date().toISOString() }).eq('id', it.id)
      sent++
    } catch (err) {
      await db().from('payout_items').update({ status: 'failed', error: String((err as Error).message).slice(0, 300) }).eq('id', it.id)
      failed++
    }
  }
  return { sent, failed }
}

export async function payoutProcessing(batchId: string, paymentIntent: string | null) {
  await db().from('payout_batches').update({ status: 'processing', stripe_payment_intent: paymentIntent })
    .eq('id', batchId).eq('status', 'funding')
}

export async function payoutFailed(batchId: string, reason: string) {
  await db().from('payout_batches').update({ status: 'failed', last_error: reason.slice(0, 300) })
    .eq('id', batchId).in('status', ['funding', 'processing'])
}
