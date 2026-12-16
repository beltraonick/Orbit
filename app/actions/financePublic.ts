'use server'

import { headers } from 'next/headers'
import { appBaseUrl } from '@/lib/app-url'
import { clientIp } from '@/lib/auth/rate-limit'
import { paymentsEnabledFor } from '@/lib/payments/config'
import { connectConfigured } from '@/lib/payments/stripe-connect'
import {
  db, contractHash, createStageInvoices, notifyContractSigned, invoiceCheckoutUrl, refreshAccount, onboardingUrl,
  type InvoiceRow, type PaymentAccountRow,
} from '@/lib/payments/service'
import type { FinKey } from '@/lib/i18n/dict/finance'

// Actions behind the links sent to clients and crew. No login: each one is
// allowed only by its long random token, and touches only that one row.

const validToken = (t: string) => typeof t === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(t)

export async function signContract(token: string, name: string, agreed: boolean): Promise<{ error: FinKey } | { ok: true; invoiceToken: string | null }> {
  if (!validToken(token)) return { error: 'notFound' }
  const signer = String(name ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
  if (signer.length < 3) return { error: 'nameRequired' }
  if (!agreed) return { error: 'mustAgree' }
  const d = db()
  const { data: c } = await d.from('contracts').select('*').eq('public_token', token).maybeSingle()
  if (!c || !paymentsEnabledFor(c.company_id as string)) return { error: 'notFound' }
  if (c.status !== 'sent') return { error: c.status === 'signed' ? 'alreadySigned' : 'contractNotSent' }
  let ua: string | null = null
  try { ua = headers().get('user-agent')?.slice(0, 300) ?? null } catch { /* none */ }
  const { data: updated } = await d.from('contracts').update({
    status: 'signed',
    client_signed_name: signer,
    client_signed_at: new Date().toISOString(),
    client_signed_ip: clientIp(),
    client_signed_ua: ua,
    content_hash: contractHash({ title: c.title, body: c.body, total_cents: Number(c.total_cents), milestones: c.milestones }),
  }).eq('id', c.id).eq('status', 'sent').select('id').maybeSingle()
  if (!updated) return { error: 'alreadySigned' }
  await createStageInvoices(c.id as string)
  await notifyContractSigned(c.company_id as string, signer, c.title as string)
  const { data: first } = await d.from('invoices').select('public_token').eq('contract_id', c.id).eq('status', 'sent')
    .order('milestone_index', { ascending: true }).limit(1).maybeSingle()
  return { ok: true, invoiceToken: (first?.public_token as string | undefined) ?? null }
}

export async function startInvoicePayment(token: string, method: 'ach' | 'card'): Promise<{ error: FinKey } | { url: string }> {
  if (!validToken(token)) return { error: 'notFound' }
  const { data: inv } = await db().from('invoices').select('*').eq('public_token', token).maybeSingle()
  if (!inv || !paymentsEnabledFor(inv.company_id as string)) return { error: 'notFound' }
  if (!connectConfigured()) return { error: 'onlineNotReady' }
  try {
    return { url: await invoiceCheckoutUrl(inv as InvoiceRow, method === 'card' ? 'card' : 'ach', appBaseUrl()) }
  } catch (err) {
    if ((err as Error).message === 'not_ready') return { error: 'onlineNotReady' }
    console.error('[finance] pay', err)
    return { error: 'errStripe' }
  }
}

export async function startGetPaid(token: string): Promise<{ error: FinKey } | { url: string }> {
  if (!validToken(token)) return { error: 'notFound' }
  const { data: row } = await db().from('payment_accounts').select('*').eq('onboard_token', token).maybeSingle()
  if (!row || row.owner_type === 'company' || !paymentsEnabledFor(row.company_id as string)) return { error: 'notFound' }
  if (!connectConfigured()) return { error: 'notConfigured' }
  let email: string | null = null
  if (row.owner_type === 'employee') {
    const { data: p } = await db().from('profiles').select('email').eq('id', row.owner_id).maybeSingle()
    email = (p?.email as string | undefined) ?? null
  }
  try {
    const base = appBaseUrl()
    return { url: await onboardingUrl(row as PaymentAccountRow, email, `${base}/get-paid/${token}?done=1`, `${base}/get-paid/${token}`) }
  } catch (err) {
    console.error('[finance] get-paid', err)
    return { error: 'errStripe' }
  }
}

export async function refreshGetPaid(token: string): Promise<'ready' | 'pending' | 'missing' | null> {
  if (!validToken(token)) return null
  const { data: row } = await db().from('payment_accounts').select('*').eq('onboard_token', token).maybeSingle()
  if (!row) return null
  let r = row as PaymentAccountRow
  if (r.stripe_account_id && connectConfigured()) {
    try { r = await refreshAccount(r) } catch { /* last known */ }
  }
  return r.charges_enabled ? 'ready' : r.stripe_account_id ? 'pending' : 'missing'
}
