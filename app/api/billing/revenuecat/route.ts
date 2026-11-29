import { timingSafeEqual } from 'crypto'
import { isCompanyId, syncCompanyFromRevenueCat } from '@/lib/apple-billing'

// RevenueCat → OrbitOps, for App Store subscriptions. Configure in RevenueCat:
// Project → Integrations → Webhooks → URL https://<app>/api/billing/revenuecat
// and an "Authorization header value"; the same value goes in
// REVENUECAT_WEBHOOK_AUTH. The event body is only used to know WHICH
// company changed — the subscription itself is re-read from RevenueCat, so
// out-of-order or repeated deliveries still end in the current state.
export const dynamic = 'force-dynamic'

function authorized(header: string | null): boolean {
  const expected = process.env.REVENUECAT_WEBHOOK_AUTH
  if (!expected || !header) return false
  const a = Buffer.from(header.replace(/^Bearer\s+/i, ''))
  const b = Buffer.from(expected.replace(/^Bearer\s+/i, ''))
  return a.length === b.length && timingSafeEqual(a, b)
}

interface RcEvent {
  event?: {
    type?: string
    app_user_id?: string
    original_app_user_id?: string
    aliases?: string[]
    transferred_from?: string[]
    transferred_to?: string[]
  }
}

export async function POST(req: Request) {
  if (!authorized(req.headers.get('authorization'))) {
    return new Response('Unauthorized', { status: 401 })
  }

  let body: RcEvent
  try {
    body = await req.json()
  } catch {
    return new Response('Invalid payload', { status: 400 })
  }

  const e = body.event ?? {}
  const ids = new Set(
    [e.app_user_id, e.original_app_user_id, ...(e.aliases ?? []), ...(e.transferred_from ?? []), ...(e.transferred_to ?? [])]
      .filter(isCompanyId),
  )
  if (ids.size === 0) return Response.json({ received: true })

  try {
    for (const id of Array.from(ids)) await syncCompanyFromRevenueCat(id)
  } catch (err) {
    console.error('[apple-billing] webhook sync failed', e.type, err)
    // 500 makes RevenueCat retry later.
    return new Response('Sync failed', { status: 500 })
  }
  return Response.json({ received: true })
}
