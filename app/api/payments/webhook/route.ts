import { verifyConnectSignature, type ConnectAccount } from '@/lib/payments/stripe-connect'
import {
  db, invoicePaid, invoiceProcessing, invoiceFailed, payoutFunded, payoutProcessing, payoutFailed, updateAccountFromStripe,
} from '@/lib/payments/service'

// Stripe → Orbit, for Finance (client payments and crew payments).
// In Stripe: Developers → Webhooks → endpoint https://<app>/api/payments/webhook,
// "Listen to events on Connected accounts" ON, events:
//   checkout.session.completed, checkout.session.async_payment_succeeded,
//   checkout.session.async_payment_failed, account.updated
// Its signing secret goes in STRIPE_CONNECT_WEBHOOK_SECRET.
// Every handler can run twice without harm.
export const dynamic = 'force-dynamic'

interface Session {
  id: string
  object: string
  payment_status: string
  payment_intent: string | null
  metadata: Record<string, string> | null
}

interface StripeEvent {
  id: string
  type: string
  data: { object: Session & ConnectAccount }
}

async function handle(event: StripeEvent) {
  if (event.type === 'account.updated') {
    await updateAccountFromStripe(event.data.object)
    return
  }
  if (!event.type.startsWith('checkout.session.')) return
  const s = event.data.object
  const md = s.metadata ?? {}
  const pi = s.payment_intent ?? null

  if (md.orbit_kind === 'invoice' && md.orbit_invoice_id) {
    const method = md.orbit_method === 'card' ? 'card' : 'ach'
    if (event.type === 'checkout.session.completed') {
      if (s.payment_status === 'paid') await invoicePaid(md.orbit_invoice_id, pi, method)
      else await invoiceProcessing(md.orbit_invoice_id, pi, method)
    } else if (event.type === 'checkout.session.async_payment_succeeded') {
      await invoicePaid(md.orbit_invoice_id, pi, method)
    } else if (event.type === 'checkout.session.async_payment_failed') {
      await invoiceFailed(md.orbit_invoice_id, 'bank_payment_failed')
    }
    return
  }

  if (md.orbit_kind === 'payout_batch' && md.orbit_batch_id) {
    if (event.type === 'checkout.session.completed') {
      if (s.payment_status === 'paid') await payoutFunded(md.orbit_batch_id, pi)
      else await payoutProcessing(md.orbit_batch_id, pi)
    } else if (event.type === 'checkout.session.async_payment_succeeded') {
      await payoutFunded(md.orbit_batch_id, pi)
    } else if (event.type === 'checkout.session.async_payment_failed') {
      await payoutFailed(md.orbit_batch_id, 'bank_payment_failed')
    }
  }
}

export async function POST(req: Request) {
  const payload = await req.text()
  if (!verifyConnectSignature(payload, req.headers.get('stripe-signature'))) {
    return new Response('Invalid signature', { status: 400 })
  }
  let event: StripeEvent
  try {
    event = JSON.parse(payload)
  } catch {
    return new Response('Invalid payload', { status: 400 })
  }

  try {
    await handle(event)
    await db().from('payment_events').upsert({ id: event.id, type: event.type }, { onConflict: 'id', ignoreDuplicates: true })
  } catch (err) {
    console.error('[payments] webhook failed', event.type, err)
    return new Response('Failed', { status: 500 })
  }
  return Response.json({ received: true })
}
