import 'server-only'
import { createHmac, timingSafeEqual } from 'crypto'

// Stripe Connect over its REST API (no SDK), for Finance only.
// Uses its own keys so it never turns on the old Stripe subscription code
// (lib/stripe.ts reads STRIPE_SECRET_KEY, which stays unset):
//   STRIPE_CONNECT_SECRET_KEY       sk_live_… / sk_test_…
//   STRIPE_CONNECT_WEBHOOK_SECRET   whsec_… of the endpoint /api/payments/webhook
//   STRIPE_CONNECT_API_BASE         only for local tests against a fake Stripe.

const API = process.env.STRIPE_CONNECT_API_BASE || 'https://api.stripe.com/v1'

export function connectConfigured(): boolean {
  return !!process.env.STRIPE_CONNECT_SECRET_KEY
}

export class ConnectError extends Error {
  constructor(message: string, public code?: string, public status?: number) {
    super(message)
    this.name = 'ConnectError'
  }
}

type Params = Record<string, unknown>

function encode(params: Params, prefix = ''): string[] {
  const out: string[] = []
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue
    const key = prefix ? `${prefix}[${k}]` : k
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item !== null && typeof item === 'object') out.push(...encode(item as Params, `${key}[${i}]`))
        else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`)
      })
    } else if (typeof v === 'object') {
      out.push(...encode(v as Params, key))
    } else {
      out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`)
    }
  }
  return out
}

async function call<T>(method: 'GET' | 'POST', path: string, params: Params = {}, idempotencyKey?: string): Promise<T> {
  const key = process.env.STRIPE_CONNECT_SECRET_KEY
  if (!key) throw new ConnectError('Stripe is not configured (STRIPE_CONNECT_SECRET_KEY).', 'not_configured')
  const body = encode(params).join('&')
  const url = method === 'GET' && body ? `${API}${path}?${body}` : `${API}${path}`
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/x-www-form-urlencoded',
    'Stripe-Version': '2024-06-20',
  }
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
  const res = await fetch(url, { method, headers, body: method === 'GET' ? undefined : body, cache: 'no-store' })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = (json as { error?: { message?: string; code?: string } }).error
    throw new ConnectError(err?.message ?? `Stripe request failed (${res.status})`, err?.code, res.status)
  }
  return json as T
}

export interface ConnectAccount {
  id: string
  charges_enabled: boolean
  payouts_enabled: boolean
  details_submitted: boolean
  capabilities?: Record<string, string>
}

/** A Stripe Express account. Companies and people only need to receive transfers. */
export function createAccount(opts: { email?: string | null; individual: boolean; metadata: Record<string, string> }) {
  return call<ConnectAccount>('POST', '/accounts', {
    type: 'express',
    country: 'US',
    email: opts.email || undefined,
    business_type: opts.individual ? 'individual' : undefined,
    capabilities: { transfers: { requested: true } },
    business_profile: opts.individual ? { product_description: 'Construction work paid through Orbit Constructions', mcc: '1520' } : undefined,
    metadata: opts.metadata,
  })
}

export function getAccount(id: string) {
  return call<ConnectAccount>('GET', `/accounts/${encodeURIComponent(id)}`)
}

/** One-time link to Stripe's own screens where the bank and ID are filled in. */
export function createOnboardingLink(account: string, refreshUrl: string, returnUrl: string) {
  return call<{ url: string }>('POST', '/account_links', {
    account,
    refresh_url: refreshUrl,
    return_url: returnUrl,
    type: 'account_onboarding',
  })
}

/** Link to the account's Stripe Express dashboard (balance, deposits to the bank). */
export function createDashboardLink(account: string) {
  return call<{ url: string }>('POST', `/accounts/${encodeURIComponent(account)}/login_links`)
}

export interface CheckoutSession {
  id: string
  url: string | null
  status: string
  payment_status: 'paid' | 'unpaid' | 'no_payment_required'
  payment_intent: string | null
  metadata: Record<string, string>
}

/** Stripe Checkout page for one payment. */
export function createCheckout(opts: {
  name: string
  amountCents: number
  method: 'card' | 'ach'
  successUrl: string
  cancelUrl: string
  email?: string | null
  metadata: Record<string, string>
  /** Money goes to this connected account, minus `feeCents` kept by Orbit. */
  destination?: string
  feeCents?: number
  transferGroup?: string
  idempotencyKey?: string
}) {
  return call<CheckoutSession>('POST', '/checkout/sessions', {
    mode: 'payment',
    payment_method_types: [opts.method === 'card' ? 'card' : 'us_bank_account'],
    line_items: [{
      quantity: 1,
      price_data: { currency: 'usd', unit_amount: opts.amountCents, product_data: { name: opts.name.slice(0, 250) } },
    }],
    customer_email: opts.email || undefined,
    success_url: opts.successUrl,
    cancel_url: opts.cancelUrl,
    metadata: opts.metadata,
    payment_intent_data: {
      metadata: opts.metadata,
      application_fee_amount: opts.destination ? opts.feeCents : undefined,
      transfer_data: opts.destination ? { destination: opts.destination } : undefined,
      transfer_group: opts.transferGroup,
    },
  }, opts.idempotencyKey)
}

export function getCheckout(id: string) {
  return call<CheckoutSession>('GET', `/checkout/sessions/${encodeURIComponent(id)}`)
}

export function getPaymentIntent(id: string) {
  return call<{ id: string; status: string; latest_charge: string | null }>('GET', `/payment_intents/${encodeURIComponent(id)}`)
}

/** Sends money from a paid crew payment to one person's account. */
export function createTransfer(opts: {
  amountCents: number
  destination: string
  sourceTransaction?: string | null
  transferGroup: string
  metadata: Record<string, string>
  idempotencyKey: string
}) {
  return call<{ id: string }>('POST', '/transfers', {
    amount: opts.amountCents,
    currency: 'usd',
    destination: opts.destination,
    source_transaction: opts.sourceTransaction || undefined,
    transfer_group: opts.transferGroup,
    metadata: opts.metadata,
  }, opts.idempotencyKey)
}

export function verifyConnectSignature(payload: string, header: string | null, toleranceSec = 300): boolean {
  const secret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET
  if (!secret || !header) return false
  const parts = header.split(',').map(p => p.trim())
  const t = parts.find(p => p.startsWith('t='))?.slice(2)
  const sigs = parts.filter(p => p.startsWith('v1=')).map(p => p.slice(3))
  if (!t || sigs.length === 0) return false
  if (Math.abs(Date.now() / 1000 - Number(t)) > toleranceSec) return false
  const expected = Buffer.from(createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex'))
  return sigs.some(s => {
    const got = Buffer.from(s)
    return got.length === expected.length && timingSafeEqual(got, expected)
  })
}
