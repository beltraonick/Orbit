import 'server-only'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { isPlanKey, type BillingInterval, type PlanKey } from '@/lib/plans'
import { writeCompanyBilling } from '@/lib/company-billing-write'

// App Store subscriptions (In-App Purchase), through RevenueCat.
//
// The iOS app buys with the company id as the RevenueCat "app user id", so
// one subscription covers the whole company, whichever admin bought it.
// The server never trusts the app: after a purchase (and on every RevenueCat
// webhook) it asks RevenueCat's REST API what the company really has and
// copies that onto the company row — same idea as lib/billing-sync.ts for
// Stripe.
//
// Needs REVENUECAT_SECRET_KEY (RevenueCat → Project settings → API keys →
// secret key, starts with "sk_"). Product ids are fixed:
//   orbitops.<crew|pro|business>.<monthly|annual>

// REVENUECAT_API_BASE is only for local tests against a fake RevenueCat.
const RC_API = process.env.REVENUECAT_API_BASE || 'https://api.revenuecat.com/v1'

export function appleConfigured(): boolean {
  return !!process.env.REVENUECAT_SECRET_KEY
}

export function appleProductId(plan: PlanKey, interval: BillingInterval): string {
  return `orbitops.${plan}.${interval === 'year' ? 'annual' : 'monthly'}`
}

// Google Play products come as orbitops.<plan>:<monthly|annual> (subscription:base plan).
export function parseAppleProductId(id: string): { plan: PlanKey; interval: BillingInterval } | null {
  const m = /^orbitops\.(crew|pro|business)[.:](monthly|annual)$/.exec(id)
  if (!m || !isPlanKey(m[1])) return null
  return { plan: m[1], interval: m[2] === 'annual' ? 'year' : 'month' }
}

interface RcSubscription {
  expires_date: string | null
  purchase_date?: string | null
  unsubscribe_detected_at?: string | null
  billing_issues_detected_at?: string | null
  store?: string
  is_sandbox?: boolean
}

interface RcSubscriber {
  subscriber?: { subscriptions?: Record<string, RcSubscription> }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isCompanyId(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v)
}

async function fetchSubscriber(companyId: string): Promise<RcSubscriber> {
  const res = await fetch(`${RC_API}/subscribers/${encodeURIComponent(companyId)}`, {
    headers: { Authorization: `Bearer ${process.env.REVENUECAT_SECRET_KEY}`, 'Content-Type': 'application/json' },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`RevenueCat request failed (${res.status})`)
  return (await res.json()) as RcSubscriber
}

export type AppleSyncResult =
  | { status: 'active' | 'past_due' | 'canceled'; plan: PlanKey; interval: BillingInterval; expiresAt: string | null }
  | { status: 'none' }

/**
 * Reads the company's App Store subscription from RevenueCat and writes it on
 * the company row. A company paying through Stripe is never touched here.
 */
export async function syncCompanyFromRevenueCat(companyId: string): Promise<AppleSyncResult> {
  if (!isCompanyId(companyId)) return { status: 'none' }
  const data = await fetchSubscriber(companyId)
  const subs = Object.entries(data.subscriber?.subscriptions ?? {})
    .map(([productId, s]) => ({ productId, s, parsed: parseAppleProductId(productId) }))
    // App Store (iPhone app) or Google Play (Android app); both are stored
    // as billing_provider 'apple' = "bought in an app store".
    .filter(x => x.parsed && (x.s.store === 'app_store' || x.s.store === 'play_store'))
  if (subs.length === 0) return { status: 'none' }

  // The one that runs the longest is the one in force (an upgrade replaces
  // the old product right away; a downgrade starts at the next renewal).
  const now = Date.now()
  const latest = subs.sort((a, b) =>
    new Date(b.s.expires_date ?? 0).getTime() - new Date(a.s.expires_date ?? 0).getTime())[0]
  const parsed = latest.parsed!
  const expiresMs = latest.s.expires_date ? new Date(latest.s.expires_date).getTime() : null
  const active = expiresMs == null || expiresMs > now
  const status: 'active' | 'past_due' | 'canceled' =
    !active ? 'canceled' : latest.s.billing_issues_detected_at ? 'past_due' : 'active'

  const supabase = createServiceRoleClient()
  const { data: company } = await supabase
    .from('companies').select('stripe_subscription_id, subscription_status').eq('id', companyId).maybeSingle()
  const payingThroughStripe = !!company?.stripe_subscription_id && company.subscription_status !== 'canceled'
  if (payingThroughStripe) {
    // Both stores at once shouldn't happen (each side refuses while the
    // other is live). If it does, Stripe's record stays; the owner sorts it.
    console.warn('[apple-billing] company has both Stripe and App Store subscriptions', companyId)
    return { status, plan: parsed.plan, interval: parsed.interval, expiresAt: latest.s.expires_date }
  }

  const updates: Record<string, unknown> = {
    subscription_status: status,
    billing_provider: 'apple',
    apple_product_id: latest.productId,
    apple_expires_at: latest.s.expires_date,
    billing_interval: parsed.interval,
    current_period_end: latest.s.expires_date,
    extra_seats: 0,
  }
  if (status !== 'canceled') updates.months_overdue = 0
  const { data: plan } = await supabase.from('plans').select('id').eq('key', parsed.plan).maybeSingle()
  if (plan) updates.plan_id = plan.id

  const { error } = await writeCompanyBilling(supabase, companyId, updates)
  if (error) throw new Error(`Could not save the App Store subscription: ${error}`)
  return { status, plan: parsed.plan, interval: parsed.interval, expiresAt: latest.s.expires_date }
}
